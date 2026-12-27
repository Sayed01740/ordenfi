import { describe, expect, it } from "vitest";
import { checkActionDraft, createDraftLink, parseDraftHash, type ActionDraft } from "./action-draft";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const batch: ActionDraft = {
  type: "batch",
  chain: "Arc_Mainnet",
  label: "বেতন · January",
  rows: [
    { address: A, amountUsdc: "10.50", label: "Ana" },
    { address: B, amountUsdc: "3", label: "" },
  ],
};
const encode = (value: unknown) => `#draft=${btoa(JSON.stringify(value))}`;

describe("action drafts", () => {
  it.each<ActionDraft>([
    { type: "swap", chain: "Arc_Mainnet", amount: "1.5", tokenIn: "USDC", tokenOut: "EURC" },
    { type: "send", chain: "Arc_Testnet", amount: "2", recipient: A },
    batch,
    { type: "escrow", chain: "Arc_Mainnet", agent: A, amount: "5", token: "EURC", durationHours: 48, details: "Logo + files" },
    { type: "payroll_list", chain: "Arc_Mainnet", name: "January বেতন" },
    { type: "invoice", chain: "Arc_Mainnet", number: "", from: "", billTo: "Client", description: "Logo", amount: "2.5", due: "2027-01-10" },
  ])("round-trips a $type draft through a link", (draft) => {
    const url = new URL(createDraftLink("https://ordenfi.xyz", draft));
    expect(url.pathname).toBe("/app");
    expect(url.search).toBe("");
    expect(parseDraftHash(url.hash)).toEqual(draft);
  });

  it("ignores other hashes and rejects damaged links", () => {
    expect(parseDraftHash("#tools")).toBeNull();
    expect(parseDraftHash("")).toBeNull();
    expect(() => parseDraftHash("#draft=%%%")).toThrow("damaged");
    expect(() => parseDraftHash(`#draft=${"A".repeat(9000)}`)).toThrow("damaged");
  });

  it("rejects bad values even when they come from a well-formed link", () => {
    const send = { type: "send", chain: "Arc_Mainnet", amount: "1", recipient: A };
    expect(() => parseDraftHash(encode({ ...send, recipient: "0x123" }))).toThrow("not a valid wallet address");
    expect(() => parseDraftHash(encode({ ...send, amount: "-1" }))).toThrow("positive USDC amount");
    expect(() => parseDraftHash(encode({ ...send, amount: "1e9" }))).toThrow("positive USDC amount");
    expect(() => parseDraftHash(encode({ ...send, chain: "Base" }))).toThrow("unsupported network");
    expect(() => parseDraftHash(encode({ type: "approve" }))).toThrow("unsupported network");
    expect(() => parseDraftHash(encode(null))).toThrow("empty");
  });

  it("never lets an invoice link choose who gets paid", () => {
    const invoice = { type: "invoice", chain: "Arc_Mainnet", amount: "1", to: A };
    expect(parseDraftHash(encode(invoice))).not.toHaveProperty("to");
    expect(() => parseDraftHash(encode({ ...invoice, chain: "Arc_Testnet" }))).toThrow("Arc Mainnet only");
    expect(() => parseDraftHash(encode({ ...invoice, amount: "0" }))).toThrow();
    expect(() => parseDraftHash(encode({ ...invoice, due: "2027-02-31" }))).toThrow("due date");
    expect(() => parseDraftHash(encode({ type: "payroll_list", chain: "Arc_Mainnet", name: " " }))).toThrow("name of a saved");
  });

  it("rejects an address with a wrong checksum", () => {
    const recipient = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c2";
    expect(() => checkActionDraft({ type: "send", chain: "Arc_Mainnet", amount: "1", recipient })).toThrow("not a valid wallet address");
  });

  it("rejects payroll with duplicates and lists too long for a link", () => {
    expect(() => checkActionDraft({ ...batch, rows: [...batch.rows, batch.rows[0]] })).toThrow("more than once");
    const rows = Array.from({ length: 150 }, (_, i) => ({ address: `0x${(i + 1).toString(16).padStart(40, "0")}`, amountUsdc: "1", label: "" }));
    expect(() => createDraftLink("https://ordenfi.xyz", { ...batch, rows })).toThrow("too long for a link");
    expect(createDraftLink("https://ordenfi.xyz", { ...batch, rows: rows.slice(0, 40) })).toContain("#draft=");
  });
});
