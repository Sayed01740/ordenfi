import { getGasFigures, type GasFigures } from "@/lib/live-gas";
import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";

export type LiveNetwork = {
  block: number;
  /** Fees that people paid for real Ordenfi transactions. */
  gas: GasFigures;
  /** Null when the totals could not be read. `counting` means some history is missing, so they may be low. */
  volume: { total: number; swap: number; send: number; bridge: number; actions: number; counting: boolean } | null;
};

const ARC_MAINNET_RPC = "https://rpc.mainnet.arc.io";
const TTL_MS = 10_000;
let latest: { at: number; value: Promise<LiveNetwork> } | null = null;

async function readHead() {
  const calls = ["eth_chainId", "eth_blockNumber"].map((method, id) => ({ jsonrpc: "2.0", id, method, params: [] }));
  const res = await fetch(ARC_MAINNET_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(calls),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const rows = (await res.json()) as { id: number; result?: string }[];
  const [chain, block] = calls.map(({ id }) => Number(rows.find((row) => row.id === id)?.result));
  if (chain !== 5042 || !(block > 0)) throw new Error("Arc did not answer");
  return { block };
}

async function read(): Promise<LiveNetwork> {
  const [head, totals] = await Promise.all([readHead(), getArcMainnetProtocolVolume({ fast: true }).catch(() => null)]);
  return {
    ...head,
    gas: getGasFigures(),
    volume: totals && { total: totals.totalUsdc, swap: totals.swapUsdc, send: totals.sendUsdc, bridge: totals.bridgeUsdc, actions: totals.totalEvents, counting: Boolean(totals.catchingUp || totals.partial || totals.degraded || totals.source === "baseline") },
  };
}

/** One read every ten seconds is shared by every visitor on this instance. */
export function getLiveNetwork(): Promise<LiveNetwork> {
  if (latest && Date.now() - latest.at < TTL_MS) return latest.value;
  const value = read();
  const entry = { at: Date.now(), value };
  latest = entry;
  value.catch(() => { if (latest === entry) latest = null; });
  return value;
}
