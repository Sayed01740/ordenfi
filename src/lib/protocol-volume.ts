import { createPublicClient, decodeEventLog, formatUnits, http, keccak256, toHex, type Address, type Hex } from "viem";
import { arcMainnetChain } from "@/lib/arc-chain";
import { ORDENFI_ROUTER_ABI, getOrdenFiRouterAddress } from "@/lib/dapp/router";
import { getPrisma, isDbConfigured } from "@/lib/db";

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
  latestChainBlock?: number;
  catchingUp?: boolean;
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
 * Verified Arc Mainnet OrdenFiRouter checkpoint at block 36,123,424.
 * Used as the initial floor; live progress is persisted in PostgreSQL
 * (ProtocolVolumeCheckpoint) so Vercel cold starts never reset behind.
 */
export const ARC_MAINNET_ROUTER_BASELINE = {
  blockNumber: 36_123_424,
  totalUsdc: 457.334486,
  sendUsdc: 187.851,
  bridgeUsdc: 150.343486,
  swapUsdc: 119.14,
  agentUsdc: 0,
  totalEvents: 56,
  usdcEvents: 35,
} as const;

const CACHE_TTL_MS = 30_000;
const RPC_CHUNK_SIZE = 10_000;
const RPC_CONCURRENCY = 2;
const MAX_RPC_CHUNKS_PER_CALL = 200;
const MAX_SCAN_MS = 6_500;

interface VolumeCheckpoint {
  blockNumber: number;
  totalUsdc: number;
  sendUsdc: number;
  bridgeUsdc: number;
  swapUsdc: number;
  agentUsdc: number;
  totalEvents: number;
  usdcEvents: number;
}

let cachedSummary: { expiresAt: number; data: ProtocolVolumeSummary } | null = null;
let incrementalCheckpoint: VolumeCheckpoint = { ...ARC_MAINNET_ROUTER_BASELINE };
let checkpointTableReady: Promise<void> | null = null;

function checkpointKey(routerAddress: Address): string {
  return `${routerAddress.toLowerCase()}:5042`;
}

async function ensureCheckpointTable(): Promise<void> {
  if (!isDbConfigured()) return;
  if (!checkpointTableReady) {
    checkpointTableReady = (async () => {
      const prisma = getPrisma();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProtocolVolumeCheckpoint" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "blockNumber" INTEGER NOT NULL,
          "totalUsdc" DOUBLE PRECISION NOT NULL,
          "sendUsdc" DOUBLE PRECISION NOT NULL,
          "bridgeUsdc" DOUBLE PRECISION NOT NULL,
          "swapUsdc" DOUBLE PRECISION NOT NULL,
          "agentUsdc" DOUBLE PRECISION NOT NULL,
          "totalEvents" INTEGER NOT NULL,
          "usdcEvents" INTEGER NOT NULL,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
    })().catch(() => {
      checkpointTableReady = null;
    });
  }
  await checkpointTableReady;
}

async function loadBestCheckpoint(routerAddress: Address): Promise<VolumeCheckpoint> {
  let best: VolumeCheckpoint =
    incrementalCheckpoint.blockNumber >= ARC_MAINNET_ROUTER_BASELINE.blockNumber
      ? incrementalCheckpoint
      : { ...ARC_MAINNET_ROUTER_BASELINE };

  if (!isDbConfigured()) return best;

  try {
    await ensureCheckpointTable();
    const prisma = getPrisma();
    const rows = await prisma.$queryRawUnsafe<VolumeCheckpoint[]>(
      `SELECT "blockNumber", "totalUsdc", "sendUsdc", "bridgeUsdc", "swapUsdc", "agentUsdc", "totalEvents", "usdcEvents"
       FROM "ProtocolVolumeCheckpoint"
       WHERE "id" = $1
       LIMIT 1`,
      checkpointKey(routerAddress),
    );
    const dbRow = rows?.[0];
    if (dbRow && Number(dbRow.blockNumber) > best.blockNumber) {
      best = {
        blockNumber: Number(dbRow.blockNumber),
        totalUsdc: Number(dbRow.totalUsdc),
        sendUsdc: Number(dbRow.sendUsdc),
        bridgeUsdc: Number(dbRow.bridgeUsdc),
        swapUsdc: Number(dbRow.swapUsdc),
        agentUsdc: Number(dbRow.agentUsdc),
        totalEvents: Number(dbRow.totalEvents),
        usdcEvents: Number(dbRow.usdcEvents),
      };
      incrementalCheckpoint = best;
    }
  } catch {
    // Non-fatal: fall back to in-memory / baseline checkpoint
  }

  return best;
}

async function savePersistedCheckpoint(routerAddress: Address, cp: VolumeCheckpoint): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    await ensureCheckpointTable();
    const prisma = getPrisma();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ProtocolVolumeCheckpoint" (
        "id", "blockNumber", "totalUsdc", "sendUsdc", "bridgeUsdc", "swapUsdc", "agentUsdc", "totalEvents", "usdcEvents", "updatedAt"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO UPDATE SET
        "blockNumber" = EXCLUDED."blockNumber",
        "totalUsdc" = EXCLUDED."totalUsdc",
        "sendUsdc" = EXCLUDED."sendUsdc",
        "bridgeUsdc" = EXCLUDED."bridgeUsdc",
        "swapUsdc" = EXCLUDED."swapUsdc",
        "agentUsdc" = EXCLUDED."agentUsdc",
        "totalEvents" = EXCLUDED."totalEvents",
        "usdcEvents" = EXCLUDED."usdcEvents",
        "updatedAt" = CURRENT_TIMESTAMP
      WHERE "ProtocolVolumeCheckpoint"."blockNumber" < EXCLUDED."blockNumber"`,
      checkpointKey(routerAddress),
      cp.blockNumber,
      cp.totalUsdc,
      cp.sendUsdc,
      cp.bridgeUsdc,
      cp.swapUsdc,
      cp.agentUsdc,
      cp.totalEvents,
      cp.usdcEvents,
    );
  } catch {
    // Non-fatal: in-memory checkpoint still updated
  }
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

async function fetchChunkWithRetry(
  client: ReturnType<typeof createPublicClient>,
  routerAddress: Address,
  from: number,
  to: number,
) {
  try {
    return await client.getLogs({
      address: routerAddress,
      event: ORDENFI_ACTION_EVENT,
      fromBlock: BigInt(from),
      toBlock: BigInt(to),
    });
  } catch {
    await new Promise((r) => setTimeout(r, 450));
    return await client.getLogs({
      address: routerAddress,
      event: ORDENFI_ACTION_EVENT,
      fromBlock: BigInt(from),
      toBlock: BigInt(to),
    });
  }
}

async function fetchIncrementalRpcLogs(routerAddress: Address): Promise<ProtocolVolumeSummary> {
  const baseCheckpoint = await loadBestCheckpoint(routerAddress);
  const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
  const client = createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl) });
  const latestBlockBig = await client.getBlockNumber();
  const latestBlock = Number(latestBlockBig);

  const startBlock = baseCheckpoint.blockNumber + 1;
  if (latestBlock < startBlock) {
    return {
      routerAddress,
      chainId: 5042,
      ...baseCheckpoint,
      lastScannedBlock: baseCheckpoint.blockNumber,
      latestChainBlock: latestBlock,
      catchingUp: false,
      source: "rpc-incremental",
      updatedAt: new Date().toISOString(),
    };
  }

  const ranges: Array<[number, number]> = [];
  for (let from = startBlock; from <= latestBlock && ranges.length < MAX_RPC_CHUNKS_PER_CALL; from += RPC_CHUNK_SIZE) {
    ranges.push([from, Math.min(from + RPC_CHUNK_SIZE - 1, latestBlock)]);
  }

  const events: DecodedOrdenFiAction[] = [];
  let scannedUpTo = baseCheckpoint.blockNumber;
  const startedAt = Date.now();

  for (let i = 0; i < ranges.length; i += RPC_CONCURRENCY) {
    if (i > 0 && Date.now() - startedAt >= MAX_SCAN_MS) {
      break;
    }
    const batch = ranges.slice(i, i + RPC_CONCURRENCY);
    try {
      const batchLogs = await Promise.all(
        batch.map(([from, to]) => fetchChunkWithRetry(client, routerAddress, from, to)),
      );
      for (const rawLogs of batchLogs) {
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
      }
      scannedUpTo = batch[batch.length - 1][1];
    } catch {
      // Stop cleanly at last confirmed contiguous block instead of losing scanned progress
      break;
    }
    if (i + RPC_CONCURRENCY < ranges.length) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  const nextTotals = aggregateOrdenFiActions(events, baseCheckpoint);
  const nextCheckpoint: VolumeCheckpoint = {
    blockNumber: scannedUpTo,
    ...nextTotals,
  };
  if (scannedUpTo > incrementalCheckpoint.blockNumber) {
    incrementalCheckpoint = nextCheckpoint;
  }
  if (scannedUpTo > baseCheckpoint.blockNumber) {
    await savePersistedCheckpoint(routerAddress, nextCheckpoint);
  }

  const catchingUp = scannedUpTo < latestBlock;
  return {
    routerAddress,
    chainId: 5042,
    ...nextTotals,
    lastScannedBlock: scannedUpTo,
    latestChainBlock: latestBlock,
    catchingUp,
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
      const latestBlock = explorerResult.latestBlock || ARC_MAINNET_ROUTER_BASELINE.blockNumber;
      const data: ProtocolVolumeSummary = {
        routerAddress,
        chainId: 5042,
        ...totals,
        lastScannedBlock: latestBlock,
        latestChainBlock: latestBlock,
        catchingUp: false,
        source: "explorer",
        updatedAt: new Date().toISOString(),
      };
      if (latestBlock >= ARC_MAINNET_ROUTER_BASELINE.blockNumber) {
        await savePersistedCheckpoint(routerAddress, { blockNumber: latestBlock, ...totals });
      }
      cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
      return data;
    }
  } catch {
    // Fall back to incremental RPC scan
  }

  try {
    const data = await fetchIncrementalRpcLogs(routerAddress);
    if (!data.catchingUp) {
      cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
    } else {
      cachedSummary = null;
    }
    return data;
  } catch {
    const best = await loadBestCheckpoint(routerAddress);
    const fallback: ProtocolVolumeSummary = {
      routerAddress,
      chainId: 5042,
      ...best,
      lastScannedBlock: best.blockNumber,
      source: "baseline",
      updatedAt: new Date().toISOString(),
    };
    return fallback;
  }
}
