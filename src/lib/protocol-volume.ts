import { formatUnits, keccak256, toHex, type Address } from "viem";
import {
  getOrdenFiRouterAddress,
  getOrdenFiRouterV2Address,
  getOrdenFiRouterV3Address,
} from "@/lib/dapp/router";
import { createArcReadClient, durableChainFact, withArcRpc } from "@/lib/arc-rpc-server";
import { getRecordedVolume, invalidateRecordedVolume, isRecordedVolumeConfigured } from "@/lib/recorded-volume";
import { ARC_MAINNET_ROUTER_BASELINE, BASELINE_ROUTER_TX_HASHES } from "@/lib/protocol-volume-baseline";

export { ARC_MAINNET_ROUTER_BASELINE };

const ORDENFI_ACTION_EVENT = {
  type: "event",
  name: "OrdenFiAction",
  anonymous: false,
  inputs: [
    { name: "user", type: "address", indexed: true },
    { name: "actionType", type: "bytes32", indexed: true },
    { name: "tokenIn", type: "address", indexed: true },
    { name: "recipient", type: "address", indexed: false },
    { name: "amountIn", type: "uint256", indexed: false },
    { name: "tag", type: "string", indexed: false },
  ],
} as const;

const SWAP_EXECUTED_V2_EVENT = {
  type: "event",
  name: "SwapExecutedV2",
  anonymous: false,
  inputs: [
    { name: "payer", type: "address", indexed: true },
    { name: "recipient", type: "address", indexed: true },
    { name: "tokenOut", type: "address", indexed: true },
    { name: "tokenIn", type: "address", indexed: false },
    { name: "amountIn", type: "uint256", indexed: false },
    { name: "grossOut", type: "uint256", indexed: false },
    { name: "netOut", type: "uint256", indexed: false },
    { name: "protocolFee", type: "uint256", indexed: false },
    { name: "partnerRecipient", type: "address", indexed: false },
    { name: "partnerFee", type: "uint256", indexed: false },
    { name: "routeHash", type: "bytes32", indexed: false },
  ],
} as const;

const NATIVE_USDC_ADDRESS = "0x0000000000000000000000000000000000000000";
const ERC20_USDC_ADDRESS = "0x3600000000000000000000000000000000000000";

const ACTION_SEND_NATIVE = keccak256(toHex("SEND_NATIVE")).toLowerCase();
const ACTION_SEND_ERC20 = keccak256(toHex("SEND_ERC20")).toLowerCase();
const ACTION_BRIDGE_CCTP = keccak256(toHex("BRIDGE_CCTP")).toLowerCase();
const ACTION_SWAP = keccak256(toHex("SWAP")).toLowerCase();

export interface ProtocolVolumeSummary {
  routerAddress: string;
  chainId: 5042;
  totalUsdc: number;
  sendUsdc: number;
  bridgeUsdc: number;
  swapUsdc: number;
  agentUsdc: number;
  totalEvents: number;
  usdcEvents: number;
  lastScannedBlock: number;
  latestChainBlock?: number;
  /** The indexer has not reached the chain head yet; totals will still rise. */
  catchingUp?: boolean;
  /** The chain could not be read; these are the last confirmed totals. */
  degraded?: boolean;
  /** Off-router activity could not be fully checked, so totals may be low. */
  partial?: boolean;
  /** Volume read from OrdenFi router events on Arc. */
  routerUsdc?: number;
  /** Confirmed app transactions that did not go through an OrdenFi router. */
  recordedUsdc?: number;
  source: "rpc-incremental" | "baseline";
  updatedAt: string;
}

export interface DecodedOrdenFiAction {
  actionType: string;
  tokenIn: string;
  amountIn: bigint;
  tokenOut?: string;
  grossOut?: bigint;
  tag: string;
  txHash?: string;
}

/** One scan per window is shared by every viewer on this instance. */
const CACHE_TTL_MS = 4_000;
/** Widest log range the public Arc RPC accepts. */
const CHUNK_SIZE = 10_000;
/** RPC nodes can trail each other, so only store ranges this far behind the head. */
const SETTLED_DEPTH = 200;
const CHUNKS_PER_STEP = 16;
const MAX_SCAN_MS = 2_500;
const COLD_READ_WAIT_MS = 1_500;

type VolumeListener = (summary: ProtocolVolumeSummary) => void;
const volumeListeners = new Set<VolumeListener>();

export function subscribeProtocolVolumeUpdates(listener: VolumeListener): () => void {
  volumeListeners.add(listener);
  return () => {
    volumeListeners.delete(listener);
  };
}

function emitProtocolVolumeUpdate(summary: ProtocolVolumeSummary): void {
  for (const listener of volumeListeners) {
    try {
      listener(summary);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function getTrackedRouterAddresses(primaryRouter: Address): Address[] {
  const out: Address[] = [primaryRouter];
  const seen = new Set<string>([primaryRouter.toLowerCase()]);
  for (const extra of [getOrdenFiRouterV2Address(true), getOrdenFiRouterV3Address(true)]) {
    if (extra && !seen.has(extra.toLowerCase())) {
      seen.add(extra.toLowerCase());
      out.push(extra);
    }
  }
  return out;
}

function classifyActionCategory(actionType: string, tag: string): "agent" | "bridge" | "swap" | "send" | "other" {
  const action = actionType.toLowerCase();
  const lowerTag = tag.toLowerCase();
  if (lowerTag.includes("agent")) return "agent";
  if (action === ACTION_BRIDGE_CCTP || lowerTag.includes("bridge")) return "bridge";
  if (action === ACTION_SWAP || lowerTag.includes("swap")) return "swap";
  if (action === ACTION_SEND_NATIVE || action === ACTION_SEND_ERC20 || lowerTag.includes("send")) return "send";
  return "other";
}

function roundUsdc(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

function parseUsdcAmountForToken(tokenIn: string, amountIn: bigint): number | null {
  const lower = tokenIn.toLowerCase();
  if (lower === NATIVE_USDC_ADDRESS) {
    return Number(formatUnits(amountIn, 18));
  }
  if (lower === ERC20_USDC_ADDRESS) {
    return Number(formatUnits(amountIn, 6));
  }
  return null;
}

function resolveEventUsdcAmount(ev: DecodedOrdenFiAction): number | null {
  const inUsdc = parseUsdcAmountForToken(ev.tokenIn, ev.amountIn);
  if (inUsdc !== null && Number.isFinite(inUsdc)) return inUsdc;
  if (ev.tokenOut && typeof ev.grossOut === "bigint") {
    const outUsdc = parseUsdcAmountForToken(ev.tokenOut, ev.grossOut);
    if (outUsdc !== null && Number.isFinite(outUsdc)) return outUsdc;
  }
  return null;
}

type Category = ReturnType<typeof classifyActionCategory>;

/** A router event reduced to what the totals need; plain JSON so it can be cached. */
interface CountedEvent {
  category: Category;
  usdc: number | null;
  txHash: string;
}

function toCountedEvent(ev: DecodedOrdenFiAction): CountedEvent {
  const usdc = resolveEventUsdcAmount(ev);
  return {
    category: classifyActionCategory(ev.actionType, ev.tag),
    usdc: usdc === null ? null : roundUsdc(usdc),
    txHash: (ev.txHash || "").toLowerCase(),
  };
}

type VolumeTotals = Pick<
  ProtocolVolumeSummary,
  "totalUsdc" | "sendUsdc" | "bridgeUsdc" | "swapUsdc" | "agentUsdc" | "totalEvents" | "usdcEvents"
>;

function sumEvents(events: CountedEvent[], seed?: VolumeTotals): VolumeTotals {
  const by = {
    send: seed?.sendUsdc ?? 0,
    bridge: seed?.bridgeUsdc ?? 0,
    swap: seed?.swapUsdc ?? 0,
    agent: seed?.agentUsdc ?? 0,
    other: 0,
  };
  let totalUsdc = seed?.totalUsdc ?? 0;
  let usdcEvents = seed?.usdcEvents ?? 0;
  for (const ev of events) {
    if (ev.usdc === null) continue;
    usdcEvents += 1;
    totalUsdc += ev.usdc;
    by[ev.category] += ev.usdc;
  }
  return {
    totalUsdc: roundUsdc(totalUsdc),
    sendUsdc: roundUsdc(by.send),
    bridgeUsdc: roundUsdc(by.bridge),
    swapUsdc: roundUsdc(by.swap),
    agentUsdc: roundUsdc(by.agent),
    totalEvents: (seed?.totalEvents ?? 0) + events.length,
    usdcEvents,
  };
}

export function aggregateOrdenFiActions(events: DecodedOrdenFiAction[], seed?: VolumeTotals): VolumeTotals {
  return sumEvents(events.map(toCountedEvent), seed);
}

/**
 * Reads actions and swap outputs in one request, so a swap is never counted
 * without the output amount needed to value it.
 */
async function readRouterEvents(addresses: Address[], from: number, to: number): Promise<CountedEvent[]> {
  const logs = await withArcRpc(() =>
    createArcReadClient().getLogs({
      address: addresses,
      events: [ORDENFI_ACTION_EVENT, SWAP_EXECUTED_V2_EVENT],
      fromBlock: BigInt(from),
      toBlock: BigInt(to),
      strict: true,
    }),
  );
  const actions: DecodedOrdenFiAction[] = [];
  const swapOutByTx = new Map<string, { tokenOut: string; grossOut: bigint }>();
  for (const log of logs) {
    if (log.eventName === "SwapExecutedV2") {
      const { tokenOut, grossOut } = log.args;
      swapOutByTx.set(log.transactionHash, { tokenOut, grossOut });
    } else {
      const { actionType, tokenIn, amountIn, tag } = log.args;
      actions.push({ actionType, tokenIn, amountIn, tag, txHash: log.transactionHash });
    }
  }
  return actions.map((ev) => toCountedEvent({ ...ev, ...swapOutByTx.get(ev.txHash!) }));
}

/** Router transactions read after the baseline, oldest first. */
export function getRouterTransactions(): readonly { category: string; txHash: string }[] {
  return settledEvents;
}

/** Settled history after the baseline, in order and without gaps. */
let settledThrough: number = ARC_MAINNET_ROUTER_BASELINE.blockNumber;
let settledEvents: CountedEvent[] = [];
let cachedSummary: { expiresAt: number; data: ProtocolVolumeSummary } | null = null;
let lastSummary: ProtocolVolumeSummary | null = null;
let inFlightScan: Promise<ProtocolVolumeSummary> | null = null;

export function invalidateProtocolVolumeCache(): void {
  cachedSummary = null;
  invalidateRecordedVolume();
}

/**
 * Extend settled history one fixed block range at a time. Each range is read
 * from the chain once and then shared through the durable cache, so a new
 * server instance does not repeat the scan. A failed range stops the walk and
 * is retried next time.
 */
async function extendSettledHistory(addresses: Address[], head: number): Promise<{ failed: boolean }> {
  const limit = head - SETTLED_DEPTH;
  const scope = addresses.map((a) => a.toLowerCase()).join(",");
  const startedAt = Date.now();
  while (settledThrough + CHUNK_SIZE <= limit) {
    if (Date.now() - startedAt >= MAX_SCAN_MS) break;
    const starts: number[] = [];
    for (let from = settledThrough + 1; from + CHUNK_SIZE - 1 <= limit && starts.length < CHUNKS_PER_STEP; from += CHUNK_SIZE) {
      starts.push(from);
    }
    const results = await Promise.allSettled(
      starts.map((from) => {
        const to = from + CHUNK_SIZE - 1;
        return durableChainFact(`router-events:${scope}:${from}-${to}`, () => readRouterEvents(addresses, from, to));
      }),
    );
    for (const result of results) {
      if (result.status === "rejected") return { failed: true };
      settledEvents = [...settledEvents, ...result.value];
      settledThrough += CHUNK_SIZE;
    }
  }
  return { failed: false };
}

async function buildSummary(
  routerAddress: Address,
  events: CountedEvent[],
  extra: Pick<ProtocolVolumeSummary, "source" | "lastScannedBlock"> & Partial<ProtocolVolumeSummary>,
): Promise<ProtocolVolumeSummary> {
  const router = sumEvents(events, ARC_MAINNET_ROUTER_BASELINE);
  const summary: ProtocolVolumeSummary = {
    routerAddress,
    chainId: 5042,
    ...router,
    routerUsdc: router.totalUsdc,
    recordedUsdc: 0,
    updatedAt: new Date().toISOString(),
    ...extra,
  };
  if (!isRecordedVolumeConfigured()) return summary;

  const add = await getRecordedVolume(new Set([...BASELINE_ROUTER_TX_HASHES, ...events.map((ev) => ev.txHash)]));
  const recordedUsdc = add.sendUsdc + add.bridgeUsdc + add.swapUsdc + add.agentUsdc;
  return {
    ...summary,
    recordedUsdc: roundUsdc(recordedUsdc),
    totalUsdc: roundUsdc(router.totalUsdc + recordedUsdc),
    sendUsdc: roundUsdc(router.sendUsdc + add.sendUsdc),
    bridgeUsdc: roundUsdc(router.bridgeUsdc + add.bridgeUsdc),
    swapUsdc: roundUsdc(router.swapUsdc + add.swapUsdc),
    agentUsdc: roundUsdc(router.agentUsdc + add.agentUsdc),
    totalEvents: router.totalEvents + add.totalEvents,
    usdcEvents: router.usdcEvents + add.usdcEvents,
    ...(add.partial ? { partial: true } : {}),
  };
}

async function scan(routerAddress: Address): Promise<ProtocolVolumeSummary> {
  const addresses = getTrackedRouterAddresses(routerAddress);
  let head: number;
  let recent: CountedEvent[] = [];
  let lastScannedBlock: number;
  let failed: boolean;
  try {
    head = Number(await withArcRpc(() => createArcReadClient().getBlockNumber({ cacheTime: 0 })));
    ({ failed } = await extendSettledHistory(addresses, head));
    lastScannedBlock = settledThrough;
    if (!failed && head - settledThrough <= CHUNK_SIZE + SETTLED_DEPTH) {
      // The unsettled tail is re-read every time, so late logs are picked up.
      const middle = Math.min(settledThrough + CHUNK_SIZE, head);
      const parts = await Promise.all([
        head > settledThrough ? readRouterEvents(addresses, settledThrough + 1, middle) : [],
        head > middle ? readRouterEvents(addresses, middle + 1, head) : [],
      ]);
      recent = parts.flat();
      lastScannedBlock = Math.max(head, settledThrough);
    }
  } catch (err) {
    console.warn("[protocol-volume] chain read failed", err);
    if (lastSummary) return { ...lastSummary, degraded: true };
    return buildSummary(routerAddress, settledEvents, {
      source: "baseline",
      lastScannedBlock: settledThrough,
      degraded: true,
    });
  }
  return buildSummary(routerAddress, [...settledEvents, ...recent], {
    source: "rpc-incremental",
    lastScannedBlock,
    latestChainBlock: head,
    catchingUp: lastScannedBlock < head,
    degraded: failed,
  });
}

/**
 * Called after a confirmed transaction is stored: read to the chain head so
 * the new activity is counted now, and push it to connected viewers.
 */
export async function notifyLiveTransactionRecorded(): Promise<ProtocolVolumeSummary | null> {
  // A scan that is already running may have started before this transaction.
  if (inFlightScan) await inFlightScan.catch(() => undefined);
  invalidateProtocolVolumeCache();
  return getArcMainnetProtocolVolume();
}

/**
 * Current protocol volume. `fast` never waits long: it returns the latest known
 * totals and lets the scan finish in the background.
 */
export async function getArcMainnetProtocolVolume(opts?: {
  fast?: boolean;
  forceRefresh?: boolean;
}): Promise<ProtocolVolumeSummary | null> {
  const routerAddress = getOrdenFiRouterAddress(true);
  if (!routerAddress) return null;
  if (!opts?.forceRefresh && cachedSummary && Date.now() < cachedSummary.expiresAt) return cachedSummary.data;

  inFlightScan ??= scan(routerAddress)
    .then((data) => {
      // While behind or degraded, let the next request retry straight away.
      const settled = !data.catchingUp && !data.degraded && !data.partial;
      cachedSummary = settled ? { expiresAt: Date.now() + CACHE_TTL_MS, data } : null;
      if (!data.degraded) lastSummary = data;
      emitProtocolVolumeUpdate(data);
      return data;
    })
    .finally(() => {
      inFlightScan = null;
    });
  if (!opts?.fast) return inFlightScan;

  if (lastSummary) {
    inFlightScan.catch(() => undefined);
    return lastSummary;
  }
  const quick = await Promise.race([
    inFlightScan.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), COLD_READ_WAIT_MS)),
  ]);
  if (quick) return quick;
  const totals = sumEvents(settledEvents, ARC_MAINNET_ROUTER_BASELINE);
  return {
    routerAddress,
    chainId: 5042,
    ...totals,
    routerUsdc: totals.totalUsdc,
    recordedUsdc: 0,
    lastScannedBlock: settledThrough,
    partial: isRecordedVolumeConfigured() || undefined,
    source: "baseline",
    updatedAt: new Date().toISOString(),
  };
}

/** Bring settled history up to the chain head; used by the daily job. */
export async function syncProtocolVolume(maxMs: number): Promise<ProtocolVolumeSummary | null> {
  const deadline = Date.now() + maxMs;
  let summary = await getArcMainnetProtocolVolume({ forceRefresh: true });
  while (summary && (summary.catchingUp || summary.degraded) && Date.now() < deadline) {
    if (summary.degraded) await new Promise((r) => setTimeout(r, 1_500));
    summary = await getArcMainnetProtocolVolume({ forceRefresh: true });
  }
  return summary;
}
