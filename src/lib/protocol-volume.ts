import { createPublicClient, decodeEventLog, formatUnits, http, keccak256, toHex, type Address, type Hex } from "viem";
import { arcMainnetChain } from "@/lib/arc-chain";
import { ORDENFI_ROUTER_ABI, getOrdenFiRouterAddress } from "@/lib/dapp/router";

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
  source: "explorer" | "rpc-incremental" | "baseline";
  updatedAt: string;
}

export interface DecodedOrdenFiAction {
  actionType: string;
  tokenIn: string;
  amountIn: bigint;
  tag: string;
  blockNumber?: number;
}

/**
 * Verified Arc Mainnet OrdenFiRouter checkpoint at block 35,810,557.
 * Used as the starting anchor when Blockscout API is unreachable and full
 * genesis log scanning would exceed the public RPC rate limit.
 */
export const ARC_MAINNET_ROUTER_BASELINE = {
  blockNumber: 35_810_557,
  totalUsdc: 442.334486,
  sendUsdc: 187.851,
  bridgeUsdc: 150.343486,
  swapUsdc: 104.14,
  agentUsdc: 0,
  totalEvents: 48,
  usdcEvents: 32,
} as const;

const CACHE_TTL_MS = 300_000;
const RPC_CHUNK_SIZE = 10_000;
const MAX_RPC_CHUNKS_PER_CALL = 100;
const MAX_SCAN_MS = 6_500;

let cachedSummary: { expiresAt: number; data: ProtocolVolumeSummary } | null = null;
let incrementalCheckpoint: {
  blockNumber: number;
  totalUsdc: number;
  sendUsdc: number;
  bridgeUsdc: number;
  swapUsdc: number;
  agentUsdc: number;
  totalEvents: number;
  usdcEvents: number;
} = { ...ARC_MAINNET_ROUTER_BASELINE };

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

export function aggregateOrdenFiActions(
  events: DecodedOrdenFiAction[],
  seed?: {
    totalUsdc: number;
    sendUsdc: number;
    bridgeUsdc: number;
    swapUsdc: number;
    agentUsdc: number;
    totalEvents: number;
    usdcEvents: number;
  },
): Omit<ProtocolVolumeSummary, "routerAddress" | "chainId" | "lastScannedBlock" | "source" | "updatedAt"> {
  let totalUsdc = seed?.totalUsdc ?? 0;
  let sendUsdc = seed?.sendUsdc ?? 0;
  let bridgeUsdc = seed?.bridgeUsdc ?? 0;
  let swapUsdc = seed?.swapUsdc ?? 0;
  let agentUsdc = seed?.agentUsdc ?? 0;
  let totalEvents = seed?.totalEvents ?? 0;
  let usdcEvents = seed?.usdcEvents ?? 0;

  for (const ev of events) {
    totalEvents += 1;
    const usdc = parseUsdcAmountForToken(ev.tokenIn, ev.amountIn);
    if (usdc === null || !Number.isFinite(usdc)) continue;

    usdcEvents += 1;
    totalUsdc += usdc;

    const action = ev.actionType.toLowerCase();
    const tag = ev.tag.toLowerCase();
    if (tag.includes("agent")) {
      agentUsdc += usdc;
    } else if (action === ACTION_BRIDGE_CCTP || tag.includes("bridge")) {
      bridgeUsdc += usdc;
    } else if (action === ACTION_SWAP || tag.includes("swap")) {
      swapUsdc += usdc;
    } else if (action === ACTION_SEND_NATIVE || action === ACTION_SEND_ERC20 || tag.includes("send")) {
      sendUsdc += usdc;
    }
  }

  return {
    totalUsdc: roundUsdc(totalUsdc),
    sendUsdc: roundUsdc(sendUsdc),
    bridgeUsdc: roundUsdc(bridgeUsdc),
    swapUsdc: roundUsdc(swapUsdc),
    agentUsdc: roundUsdc(agentUsdc),
    totalEvents,
    usdcEvents,
  };
}

interface ExplorerLogItem {
  block_number?: number;
  topics?: string[];
  data?: string;
}

async function fetchLogsFromExplorer(routerAddress: Address): Promise<{ events: DecodedOrdenFiAction[]; latestBlock: number } | null> {
  const events: DecodedOrdenFiAction[] = [];
  let latestBlock = 0;
  let nextQuery = "";

  for (let page = 0; page < 10; page++) {
    const url = `https://explorer.arc.io/api/v2/addresses/${routerAddress}/logs${nextQuery}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;

    const json = (await res.json()) as {
      items?: ExplorerLogItem[];
      next_page_params?: Record<string, string | number> | null;
    };
    const items = json.items || [];
    for (const item of items) {
      if (typeof item.block_number === "number" && item.block_number > latestBlock) {
        latestBlock = item.block_number;
      }
      if (!item.topics || item.topics.length === 0 || !item.data) continue;
      try {
        const decoded = decodeEventLog({
          abi: ORDENFI_ROUTER_ABI,
          topics: item.topics as [Hex, ...Hex[]],
          data: item.data as Hex,
        });
        if (decoded.eventName === "OrdenFiAction") {
          const args = decoded.args as {
            actionType: Hex;
            tokenIn: Address;
            amountIn: bigint;
            tag: string;
          };
          events.push({
            actionType: args.actionType,
            tokenIn: args.tokenIn,
            amountIn: args.amountIn,
            tag: args.tag,
            blockNumber: item.block_number,
          });
        }
      } catch {
        // Non-OrdenFiAction event (e.g. OwnershipTransferred, TargetAllowlistUpdated)
      }
    }

    if (!json.next_page_params) break;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(json.next_page_params)) {
      qs.set(k, String(v));
    }
    nextQuery = `?${qs.toString()}`;
  }

  return { events, latestBlock };
}

async function fetchIncrementalRpcLogs(routerAddress: Address): Promise<ProtocolVolumeSummary> {
  const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
  const client = createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl) });
  const latestBlockBig = await client.getBlockNumber();
  const latestBlock = Number(latestBlockBig);

  const startBlock = incrementalCheckpoint.blockNumber + 1;
  if (latestBlock < startBlock) {
    return {
      routerAddress,
      chainId: 5042,
      ...incrementalCheckpoint,
      lastScannedBlock: incrementalCheckpoint.blockNumber,
      source: "rpc-incremental",
      updatedAt: new Date().toISOString(),
    };
  }

  const events: DecodedOrdenFiAction[] = [];
  let scannedUpTo = incrementalCheckpoint.blockNumber;
  let chunks = 0;
  const startedAt = Date.now();

  for (let from = startBlock; from <= latestBlock && chunks < MAX_RPC_CHUNKS_PER_CALL; from += RPC_CHUNK_SIZE) {
    if (chunks > 0 && Date.now() - startedAt >= MAX_SCAN_MS) {
      break;
    }
    const to = Math.min(from + RPC_CHUNK_SIZE - 1, latestBlock);
    chunks += 1;
    let rawLogs;
    try {
      rawLogs = await client.getLogs({
        address: routerAddress,
        event: ORDENFI_ACTION_EVENT,
        fromBlock: BigInt(from),
        toBlock: BigInt(to),
      });
    } catch {
      try {
        await new Promise((r) => setTimeout(r, 450));
        rawLogs = await client.getLogs({
          address: routerAddress,
          event: ORDENFI_ACTION_EVENT,
          fromBlock: BigInt(from),
          toBlock: BigInt(to),
        });
      } catch {
        // Stop cleanly at last confirmed block instead of losing scanned progress
        break;
      }
    }
    for (const log of rawLogs) {
      const { actionType, tokenIn, amountIn, tag } = log.args;
      if (actionType && tokenIn && typeof amountIn === "bigint") {
        events.push({
          actionType,
          tokenIn,
          amountIn,
          tag: tag ?? "",
          blockNumber: Number(log.blockNumber),
        });
      }
    }
    scannedUpTo = to;
    if (from + RPC_CHUNK_SIZE <= latestBlock && chunks < MAX_RPC_CHUNKS_PER_CALL) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const nextTotals = aggregateOrdenFiActions(events, incrementalCheckpoint);
  incrementalCheckpoint = {
    blockNumber: scannedUpTo,
    ...nextTotals,
  };

  return {
    routerAddress,
    chainId: 5042,
    ...nextTotals,
    lastScannedBlock: scannedUpTo,
    source: "rpc-incremental",
    updatedAt: new Date().toISOString(),
  };
}

export async function getArcMainnetProtocolVolume(): Promise<ProtocolVolumeSummary | null> {
  const routerAddress = getOrdenFiRouterAddress(true);
  if (!routerAddress) return null;

  if (cachedSummary && Date.now() < cachedSummary.expiresAt) {
    return cachedSummary.data;
  }

  try {
    const explorerResult = await fetchLogsFromExplorer(routerAddress);
    if (explorerResult && explorerResult.events.length > 0) {
      const totals = aggregateOrdenFiActions(explorerResult.events);
      const data: ProtocolVolumeSummary = {
        routerAddress,
        chainId: 5042,
        ...totals,
        lastScannedBlock: explorerResult.latestBlock || ARC_MAINNET_ROUTER_BASELINE.blockNumber,
        source: "explorer",
        updatedAt: new Date().toISOString(),
      };
      cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
      return data;
    }
  } catch {
    // Fall back to incremental RPC scan
  }

  try {
    const data = await fetchIncrementalRpcLogs(routerAddress);
    cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
    return data;
  } catch {
    const fallback: ProtocolVolumeSummary = {
      routerAddress,
      chainId: 5042,
      totalUsdc: incrementalCheckpoint.totalUsdc,
      sendUsdc: incrementalCheckpoint.sendUsdc,
      bridgeUsdc: incrementalCheckpoint.bridgeUsdc,
      swapUsdc: incrementalCheckpoint.swapUsdc,
      agentUsdc: incrementalCheckpoint.agentUsdc,
      totalEvents: incrementalCheckpoint.totalEvents,
      usdcEvents: incrementalCheckpoint.usdcEvents,
      lastScannedBlock: incrementalCheckpoint.blockNumber,
      source: "baseline",
      updatedAt: new Date().toISOString(),
    };
    return fallback;
  }
}
