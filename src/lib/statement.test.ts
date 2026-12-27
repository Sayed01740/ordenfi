import { describe, expect, it, vi } from "vitest";
import { parseReceipt, parseReceiptHash, readPayment, receiptPath, type ChainReceipt, type RawReceipt, type TokenMove } from "./payment-receipt";
import { buildStatement, sourcesNear, statementCsv, statementMonths, statementRows, statementSources, type StatementSource } from "./statement";
import type { TransactionRecord } from "@/types";

const addr = (n: number) => `0x${String(n).repeat(40)}`;
const [ME, BOB, CAT, ROUTER] = [addr(1), addr(2), addr(3), addr(4)];
const ZERO = addr(0);
const hash = (n: number) => `0x${String(n).repeat(64)}`;
const usdc = (from: string, to: string, n: number): TokenMove => ({ token: "USDC", decimals: 18, from, to, amount: BigInt(n) * 10n ** 18n });
const eurc = (from: string, to: string, n: number): TokenMove => ({ token: "EURC", decimals: 6, from, to, amount: BigInt(n) * 10n ** 6n });
const receipt = (moves: TokenMove[], over: Partial<ChainReceipt> = {}): ChainReceipt => ({ hash: hash(1), success: true, sender: ME, time: "2026-12-15T10:00:00.000Z", fee: 10n ** 15n, moves, ...over });
const source: StatementSource = { hash: hash(1), type: "send", note: "Rent", at: "2026-12-15T10:00:00.000Z" };
const topic = (a: string) => `0x${"0".repeat(24)}${a.slice(2)}`;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const log = (address: string, from: string, to: string, amount: bigint) => ({ address, topics: [TRANSFER, topic(from), topic(to)], data: `0x${amount.toString(16)}`, blockTimestamp: "0x6b314e7b" });

describe("payment receipt", () => {
  it("counts a USDC movement once although Arc logs it twice", async () => {
    const raw: RawReceipt = {
      transactionHash: hash(1), status: "0x1", from: ME, gasUsed: "0xf5f2", effectiveGasPrice: "0x6fc23ac00", blockNumber: "0x1",
      logs: [log("0x3600000000000000000000000000000000000000", ME, BOB, 2_500_000n), log("0xfffffffffffffffffffffffffffffffffffffffe", ME, BOB, 25n * 10n ** 17n)],
    };
    const parsed = await parseReceipt(raw, "Arc_Mainnet", vi.fn());
    expect(parsed.moves).toHaveLength(1);
    expect(parsed).toMatchObject({ time: new Date(0x6b314e7b * 1000).toISOString(), fee: 0xf5f2n * 0x6fc23ac00n });
    expect(readPayment(parsed)).toMatchObject({ payer: ME, total: 25n * 10n ** 17n, recipients: [{ address: BOB }] });
  });

  it("names an unknown token by its address, whatever it calls itself", async () => {
    const raw: RawReceipt = { transactionHash: hash(1), status: "0x1", from: ME, gasUsed: "0x1", effectiveGasPrice: "0x1", blockNumber: "0x1", logs: [log(CAT, ME, BOB, 5n)] };
    const rpc = vi.fn(async () => "0x8");
    expect((await parseReceipt(raw, "Arc_Mainnet", rpc)).moves[0]).toMatchObject({ token: CAT, decimals: 8 });
  });

  it("sees through the router and refuses swaps, bridges and failures", () => {
    expect(readPayment(receipt([usdc(ME, ROUTER, 5), usdc(ROUTER, BOB, 2), usdc(ROUTER, CAT, 3)]))).toMatchObject({ payer: ME, total: 5n * 10n ** 18n, recipients: [{ address: BOB }, { address: CAT }] });
    expect(readPayment(receipt([usdc(ME, ROUTER, 5), eurc(ROUTER, ME, 4)]))).toBeNull();
    expect(readPayment(receipt([usdc(ME, ZERO, 5)]))).toBeNull();
    expect(readPayment(receipt([usdc(ME, BOB, 5)], { success: false }))).toBeNull();
    expect(readPayment(receipt([usdc(ME, ME, 5)]))).toBeNull();
  });

  it("round-trips links and rejects bad ones", () => {
    const link = { hash: hash(1), network: "Arc_Testnet" as const, to: BOB };
    expect(parseReceiptHash(receiptPath(link).split("/receipt")[1])).toEqual(link);
    expect(parseReceiptHash("#tx=0x12")).toBeNull();
    expect(parseReceiptHash(`#tx=${hash(1)}&to=bob`)).toBeNull();
  });
});

describe("statement", () => {
  const names = new Map([[BOB, "=Bob"]]);

  it("gives one row per recipient plus the fee, summing to the wallet's change", () => {
    const rows = statementRows(ME, receipt([usdc(ME, ROUTER, 5), usdc(ROUTER, BOB, 2), usdc(ROUTER, CAT, 3)]), source, names);
    expect(rows.map((r) => [r.type, r.amount, r.name, r.address])).toEqual([["Payment", "-2", "=Bob", BOB], ["Payment", "-3", "", CAT], ["Network fee", "-0.001", "", ""]]);
  });

  it("shows money in without a fee, both sides of a swap, and only the fee of a failure", () => {
    expect(statementRows(ME, receipt([usdc(BOB, ME, 7)], { sender: BOB }), source, names)).toMatchObject([{ type: "Received", amount: "7", address: BOB }]);
    expect(statementRows(ME, receipt([usdc(ME, ROUTER, 5), eurc(ROUTER, ME, 4)]), { ...source, type: "swap" }, names).map((r) => [r.type, r.token, r.amount])).toEqual([["Swap", "USDC", "-5"], ["Swap", "EURC", "4"], ["Network fee", "USDC", "-0.001"]]);
    expect(statementRows(ME, receipt([], { success: false }), source, names)).toMatchObject([{ type: "Network fee", note: "Failed transaction" }]);
    expect(statementRows(CAT, receipt([usdc(ME, BOB, 5)]), source, names)).toEqual([]);
  });

  it("writes amounts as numbers and defuses formulas in text", () => {
    const csv = statementCsv(statementRows(ME, receipt([usdc(ME, BOB, 2)]), source, names), "https://ordenfi.xyz");
    const [header, first] = csv.split("\r\n");
    expect(header).toContain('"Amount"');
    expect(first).toContain(`"2026-12-15 10:00:00","Payment","USDC",-2,"'=Bob","${BOB}","Rent"`);
    expect(first).toContain(`https://ordenfi.xyz/receipt#tx=${hash(1)}&to=${BOB}`);
  });

  it("takes each Arc Mainnet transaction once, using the burn for bridges out", () => {
    const tx = (over: Partial<TransactionRecord>): TransactionRecord => ({ id: "a", type: "send", status: "success", amount: "1", token: "USDC", steps: [], createdAt: "2026-12-15T10:00:00Z", fromChain: "Arc_Mainnet", toChain: "Arc_Mainnet", txHash: hash(1), ...over });
    const sources = statementSources([
      tx({}), tx({ id: "b" }), tx({ txHash: hash(2), fromChain: "Arc_Testnet", toChain: "Arc_Testnet" }), tx({ txHash: hash(3), executionMode: "demo" }), tx({ txHash: undefined }),
      tx({ type: "bridge", toChain: "Base", txHash: hash(4), bridgeResult: { burnTxHash: hash(5) } }), tx({ type: "bridge", fromChain: "Base", txHash: hash(6) }),
    ], []);
    expect(sources.map((s) => s.hash)).toEqual([hash(1), hash(5), hash(6)]);
    expect(statementMonths([{ ...source, at: "2026-10-01T00:00:00Z" }], new Date("2026-12-28T00:00:00Z"))).toEqual(["2026-12", "2026-10"]);
    expect(sourcesNear([{ ...source, at: "2026-11-30T23:59:00Z" }, { ...source, at: "2026-11-28T00:00:00Z" }], "2026-12")).toHaveLength(1);
  });

  it("adds approval steps for their fee without reporting unknown ones", async () => {
    const tx = { id: "a", type: "swap", status: "success", amount: "1", token: "EURC", tokenOut: "USDC", createdAt: source.at, fromChain: "Arc_Mainnet", txHash: hash(1), steps: [{ name: "Approve", state: "success", txHash: hash(2) }, { name: "Swap", state: "success", txHash: hash(1) }] } as TransactionRecord;
    const sources = statementSources([tx], []);
    expect(sources.map((s) => [s.hash, Boolean(s.step)])).toEqual([[hash(1), false], [hash(2), true]]);
    const paid = await buildStatement({ wallet: ME, month: "2026-12", sources, names, read: async (h) => receipt([], { hash: h }) });
    expect(paid.rows.map((r) => r.type)).toEqual(["Network fee", "Network fee"]);
    expect((await buildStatement({ wallet: ME, month: "2026-12", sources, names, read: async (h) => (h === hash(2) ? null : receipt([])) })).missing).toBe(0);
  });

  it("files by block time, reports unknown transactions and never hides a read failure", async () => {
    const sources = [source, { ...source, hash: hash(2), at: "2026-11-30T23:59:59Z" }, { ...source, hash: hash(3) }];
    const read = async (h: string) => (h === hash(3) ? null : receipt([usdc(ME, BOB, 1)], { hash: h, time: h === hash(2) ? "2026-12-01T00:00:01.000Z" : source.at }));
    const result = await buildStatement({ wallet: ME, month: "2026-12", sources, names, read });
    expect(result.missing).toBe(1);
    expect(result.rows.filter((r) => r.type === "Payment")).toHaveLength(2);
    expect((await buildStatement({ wallet: ME, month: "2026-11", sources, names, read })).rows).toEqual([]);
    await expect(buildStatement({ wallet: ME, month: "2026-12", sources, names, read: async () => { throw new Error("down"); } })).rejects.toThrow("down");
  });
});
