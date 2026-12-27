import { formatUnits, isAddress } from "viem";
import { ARC_MAINNET_TOKENS, ARC_TESTNET_TOKENS, ARC_USDC_ADDRESS } from "@/lib/dapp/tokens";
import { isValidTxHash } from "@/lib/tx-verify";

export type ArcNetwork = "Arc_Mainnet" | "Arc_Testnet";
export type TokenMove = { token: string; decimals: number; from: string; to: string; amount: bigint };
/** What Arc recorded for one transaction. Addresses are lower case. */
export type ChainReceipt = { hash: string; success: boolean; sender: string; time: string; fee: bigint; moves: TokenMove[] };
export type Payment = { payer: string; token: string; decimals: number; total: bigint; recipients: { address: string; amount: bigint }[] };

type RawLog = { address: string; topics: string[]; data: string; blockTimestamp?: string };
export type RawReceipt = { transactionHash: string; status: string; from: string; gasUsed: string; effectiveGasPrice: string; blockNumber: string; logs: RawLog[] };
type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Arc logs every USDC movement here with 18 decimals, and mirrors ERC-20 ones at the USDC contract. */
const NATIVE_USDC_LOG = "0xfffffffffffffffffffffffffffffffffffffffe";
const ZERO = `0x${"0".repeat(40)}`;
const NOT_FOUND_RETRIES = 2;
/** The public Arc RPC limits bursts, so wait longer each time. */
const RETRY_MS = [600, 1_500, 3_000, 6_000];

const topicAddress = (topic: string) => `0x${topic.slice(-40)}`.toLowerCase();

async function readMoves(logs: RawLog[], network: ArcNetwork, rpc: Rpc): Promise<TokenMove[]> {
  const known = new Map(Object.values(network === "Arc_Mainnet" ? ARC_MAINNET_TOKENS : ARC_TESTNET_TOKENS).map((t) => [t.address.toLowerCase(), t]));
  // NFTs share this event but have a fourth topic.
  const transfers = logs.filter((log) => log.topics[0]?.toLowerCase() === TRANSFER && log.topics.length === 3);
  const hasNative = transfers.some((log) => log.address.toLowerCase() === NATIVE_USDC_LOG);
  const decimals = new Map<string, number>();
  const moves: TokenMove[] = [];
  for (const log of transfers) {
    const address = log.address.toLowerCase();
    if (hasNative && address === ARC_USDC_ADDRESS) continue;
    const token = known.get(address);
    if (address !== NATIVE_USDC_LOG && !token && !decimals.has(address)) {
      decimals.set(address, Number(BigInt((await rpc("eth_call", [{ to: address, data: "0x313ce567" }, "latest"])) as string)));
    }
    moves.push({
      // Any contract can call itself USDC, so an unknown token is named by its address.
      token: address === NATIVE_USDC_LOG ? "USDC" : token?.symbol ?? address,
      decimals: address === NATIVE_USDC_LOG ? 18 : token?.decimals ?? decimals.get(address)!,
      from: topicAddress(log.topics[1]),
      to: topicAddress(log.topics[2]),
      amount: BigInt(log.data),
    });
  }
  return moves;
}

export async function parseReceipt(raw: RawReceipt, network: ArcNetwork, rpc: Rpc): Promise<ChainReceipt> {
  let timestamp = raw.logs.find((log) => log.blockTimestamp)?.blockTimestamp;
  if (!timestamp) timestamp = ((await rpc("eth_getBlockByNumber", [raw.blockNumber, false])) as { timestamp: string }).timestamp;
  return {
    hash: raw.transactionHash.toLowerCase(),
    success: raw.status === "0x1",
    sender: raw.from.toLowerCase(),
    time: new Date(Number(BigInt(timestamp)) * 1000).toISOString(),
    fee: BigInt(raw.gasUsed) * BigInt(raw.effectiveGasPrice),
    moves: await readMoves(raw.logs, network, rpc),
  };
}

const cache = new Map<string, ChainReceipt>();

/** Null when Arc does not know the transaction. Throws when Arc could not be read, so a failure never looks like "no payment". */
export async function fetchChainReceipt(hash: string, network: ArcNetwork): Promise<ChainReceipt | null> {
  const key = `${network}:${hash.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const rpc: Rpc = async (method, params) => {
    const res = await fetch(`/api/rpc?chain=${network.toLowerCase()}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json()) as { result?: unknown; error?: unknown };
    if (!res.ok || data.error) throw new Error("rpc");
    return data.result ?? null;
  };
  for (let attempt = 0; ; attempt++) {
    try {
      const raw = (await rpc("eth_getTransactionReceipt", [hash])) as RawReceipt | null;
      if (raw) {
        const receipt = await parseReceipt(raw, network, rpc);
        cache.set(key, receipt);
        return receipt;
      }
      // Some nodes answer "not found" for real transactions, so ask again.
      if (attempt >= NOT_FOUND_RETRIES) return null;
    } catch {
      if (attempt >= RETRY_MS.length) throw new Error("Could not read Arc. Try again shortly.");
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS[attempt]));
  }
}

/** Net change per address for each token. Routers that only pass money on net to zero and drop out. */
export function netChanges(receipt: ChainReceipt) {
  const tokens = new Map<string, { decimals: number; net: Map<string, bigint> }>();
  for (const move of receipt.success ? receipt.moves : []) {
    const entry = tokens.get(move.token) ?? { decimals: move.decimals, net: new Map<string, bigint>() };
    entry.net.set(move.from, (entry.net.get(move.from) ?? 0n) - move.amount);
    entry.net.set(move.to, (entry.net.get(move.to) ?? 0n) + move.amount);
    tokens.set(move.token, entry);
  }
  for (const [token, entry] of tokens) {
    for (const [address, amount] of entry.net) if (amount === 0n) entry.net.delete(address);
    if (!entry.net.size) tokens.delete(token);
  }
  return tokens;
}

/** The payment in a transaction: one payer, one token, at least one recipient. Null for swaps, bridges and anything else. */
export function readPayment(receipt: ChainReceipt): Payment | null {
  const tokens = [...netChanges(receipt)];
  if (tokens.length !== 1) return null;
  const [token, { decimals, net }] = tokens[0];
  const payers = [...net].filter(([, amount]) => amount < 0n);
  const recipients = [...net].filter(([, amount]) => amount > 0n).map(([address, amount]) => ({ address, amount }));
  if (payers.length !== 1 || net.has(ZERO)) return null;
  return { payer: payers[0][0], token, decimals, total: -payers[0][1], recipients };
}

export const formatFee = (fee: bigint) => formatUnits(fee, 18);

export type ReceiptLink = { hash: string; network: ArcNetwork; to?: string };

export function receiptPath({ hash, network, to }: ReceiptLink): string {
  return `/receipt#tx=${hash}${to ? `&to=${to}` : ""}${network === "Arc_Testnet" ? "&net=testnet" : ""}`;
}

export function parseReceiptHash(hash: string): ReceiptLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const tx = params.get("tx") ?? "";
  const to = params.get("to")?.toLowerCase();
  if (!isValidTxHash(tx) || (to && !isAddress(to))) return null;
  return { hash: tx, network: params.get("net") === "testnet" ? "Arc_Testnet" : "Arc_Mainnet", ...(to ? { to } : {}) };
}
