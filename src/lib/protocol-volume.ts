import { createPublicClient, decodeEventLog, formatUnits, http, keccak256, toHex, type Address, type Hex } from "viem";
import { arcMainnetChain } from "@/lib/arc-chain";
import {
  ORDENFI_ROUTER_ABI,
  getOrdenFiRouterAddress,
  getOrdenFiRouterV2Address,
  getOrdenFiRouterV3Address,
} from "@/lib/dapp/router";
import { getPrisma, isDbConfigured } from "@/lib/db";
import { isD1TxStoreConfigured, listTransactionsFromD1 } from "@/lib/d1-tx-store";
import { computeTxUsdVolume } from "@/lib/analytics-volume";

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
  catchingUp?: boolean;
  source: "explorer" | "rpc-incremental" | "baseline";
  updatedAt: string;
}

export interface DecodedOrdenFiAction {
  actionType: string;
  tokenIn: string;
  amountIn: bigint;
  tokenOut?: string;
  grossOut?: bigint;
  tag: string;
  blockNumber?: number;
  txHash?: string;
  logIndex?: number;
}

/**
 * Verified Arc Mainnet OrdenFiRouter checkpoint at block 37,323,447.
 * Used as the initial floor; live progress is persisted in PostgreSQL
 * (ProtocolVolumeCheckpoint) so Vercel cold starts never reset behind.
 */
export const ARC_MAINNET_ROUTER_BASELINE = {
  blockNumber: 37_323_447,
  totalUsdc: 528.271693,
  sendUsdc: 219.734729,
  bridgeUsdc: 150.396964,
  swapUsdc: 158.14,
  agentUsdc: 0,
  totalEvents: 79,
  usdcEvents: 49,
} as const;

const CACHE_TTL_MS = 15_000;
const RPC_CHUNK_SIZE = 10_000;
const RPC_CONCURRENCY = 4;
const MAX_RPC_CHUNKS_PER_CALL = 200;
const MAX_SCAN_MS = 2_500;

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

export function invalidateProtocolVolumeCache(): void {
  cachedSummary = null;
  fastCachedSummary = null;
  try {
    // Dynamically import so unit tests outside Next.js request context never fail.
    void import("next/cache")
      .then(({ revalidateTag }) => {
        revalidateTag("protocol-volume");
      })
      .catch(() => undefined);
  } catch {
    // Ignore outside Next.js runtime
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
let fastCachedSummary: { expiresAt: number; data: ProtocolVolumeSummary } | null = null;
let inFlightFullRefresh: Promise<ProtocolVolumeSummary | null> | null = null;
let incrementalCheckpoint: VolumeCheckpoint = { ...ARC_MAINNET_ROUTER_BASELINE };
let checkpointTableReady: Promise<void> | null = null;
let eventTableReady: Promise<void> | null = null;
let backgroundRefreshInFlight: Promise<void> | null = null;
let nullSwapHealed = false;

function checkpointKey(routerAddress: Address): string {
  return `${routerAddress.toLowerCase()}:5042`;
}

async function ensureEventTable(): Promise<void> {
  if (!isDbConfigured()) return;
  if (!eventTableReady) {
    eventTableReady = (async () => {
      const prisma = getPrisma();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ProtocolEvent" (
          "id" TEXT NOT NULL PRIMARY KEY,
          "routerAddress" TEXT NOT NULL,
          "chainId" INTEGER NOT NULL,
          "blockNumber" INTEGER NOT NULL,
          "txHash" TEXT NOT NULL,
          "logIndex" INTEGER NOT NULL,
          "actionType" TEXT NOT NULL,
          "tokenIn" TEXT NOT NULL,
          "amountUsdc" DOUBLE PRECISION,
          "category" TEXT NOT NULL,
          "tag" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "ProtocolEvent_txHash_logIndex_key"
        ON "ProtocolEvent" ("txHash", "logIndex")
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ProtocolEvent_routerAddress_chainId_blockNumber_idx"
        ON "ProtocolEvent" ("routerAddress", "chainId", "blockNumber")
      `);
    })().catch(() => {
      eventTableReady = null;
    });
  }
  await eventTableReady;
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

async function persistProtocolEvents(routerAddress: Address, events: DecodedOrdenFiAction[]): Promise<number> {
  if (!isDbConfigured() || events.length === 0) return 0;
  try {
    await ensureEventTable();
    const prisma = getPrisma();
    const routerLower = routerAddress.toLowerCase();
    let inserted = 0;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev.txHash || typeof ev.logIndex !== "number" || typeof ev.blockNumber !== "number") continue;
      if (ev.blockNumber <= ARC_MAINNET_ROUTER_BASELINE.blockNumber) continue;

      const usdc = resolveEventUsdcAmount(ev);
      const amountUsdc = usdc !== null && Number.isFinite(usdc) ? roundUsdc(usdc) : null;
      const category = classifyActionCategory(ev.actionType, ev.tag);
      const txLower = ev.txHash.toLowerCase();
      const id = `${txLower}:${ev.logIndex}`;

      const rows = await prisma.$executeRawUnsafe(
        `INSERT INTO "ProtocolEvent" (
          "id", "routerAddress", "chainId", "blockNumber", "txHash", "logIndex", "actionType", "tokenIn", "amountUsdc", "category", "tag"
        ) VALUES ($1, $2, 5042, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT ("txHash", "logIndex") DO UPDATE
          SET "amountUsdc" = EXCLUDED."amountUsdc"
          WHERE "ProtocolEvent"."amountUsdc" IS NULL AND EXCLUDED."amountUsdc" IS NOT NULL`,
        id,
        routerLower,
        ev.blockNumber,
        txLower,
        ev.logIndex,
        ev.actionType.toLowerCase(),
        ev.tokenIn.toLowerCase(),
        amountUsdc,
        category,
        ev.tag.slice(0, 200),
      );
      inserted += Number(rows) || 0;
    }
    return inserted;
  } catch {
    return 0;
  }
}

async function healNullSwapEvents(): Promise<void> {
  if (nullSwapHealed || !isDbConfigured()) return;
  nullSwapHealed = true;
  try {
    await ensureEventTable();
    const prisma = getPrisma();
    const nullRows = await prisma.$queryRawUnsafe<Array<{ txHash: string }>>(
      `SELECT DISTINCT "txHash" FROM "ProtocolEvent" WHERE "chainId" = 5042 AND "category" = 'swap' AND "amountUsdc" IS NULL LIMIT 25`,
    );
    if (!nullRows || nullRows.length === 0) return;

    const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
    const client = createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl) });
    for (const row of nullRows) {
      if (!/^0x[a-fA-F0-9]{64}$/.test(row.txHash)) continue;
      const receipt = await client.getTransactionReceipt({ hash: row.txHash as Hex }).catch(() => null);
      if (!receipt) continue;
      for (const log of receipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: [SWAP_EXECUTED_V2_EVENT],
            topics: log.topics as [Hex, ...Hex[]],
            data: log.data,
          });
          if (decoded.eventName !== "SwapExecutedV2") continue;
          const args = decoded.args as { tokenOut: Address; grossOut: bigint };
          const outUsdc = parseUsdcAmountForToken(args.tokenOut, args.grossOut);
          if (outUsdc !== null && Number.isFinite(outUsdc) && outUsdc > 0) {
            await prisma.$executeRawUnsafe(
              `UPDATE "ProtocolEvent" SET "amountUsdc" = $1 WHERE "txHash" = $2 AND "category" = 'swap' AND "amountUsdc" IS NULL`,
              roundUsdc(outUsdc),
              row.txHash.toLowerCase(),
            );
            break;
          }
        } catch {
          // Ignore non-SwapExecutedV2 logs
        }
      }
    }
  } catch {
    nullSwapHealed = false;
  }
}

async function computeCheckpointFromEvents(routerAddress: Address): Promise<VolumeCheckpoint | null> {
  if (!isDbConfigured()) return null;
  try {
    await ensureEventTable();
    await healNullSwapEvents();
    const prisma = getPrisma();
    const routerLower = routerAddress.toLowerCase();
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        category: string;
        totalCount: bigint | number;
        usdcCount: bigint | number;
        usdcSum: number | null;
        maxBlock: number | null;
      }>
    >(
      `SELECT
        "category",
        COUNT(*)::bigint AS "totalCount",
        COUNT("amountUsdc")::bigint AS "usdcCount",
        COALESCE(SUM("amountUsdc"), 0)::double precision AS "usdcSum",
        MAX("blockNumber") AS "maxBlock"
       FROM "ProtocolEvent"
       WHERE "routerAddress" = $1 AND "chainId" = 5042 AND "blockNumber" > $2
       GROUP BY "category"`,
      routerLower,
      ARC_MAINNET_ROUTER_BASELINE.blockNumber,
    );

    if (!rows || rows.length === 0) return null;

    let sendUsdc: number = ARC_MAINNET_ROUTER_BASELINE.sendUsdc;
    let bridgeUsdc: number = ARC_MAINNET_ROUTER_BASELINE.bridgeUsdc;
    let swapUsdc: number = ARC_MAINNET_ROUTER_BASELINE.swapUsdc;
    let agentUsdc: number = ARC_MAINNET_ROUTER_BASELINE.agentUsdc;
    let totalUsdc: number = ARC_MAINNET_ROUTER_BASELINE.totalUsdc;
    let totalEvents: number = ARC_MAINNET_ROUTER_BASELINE.totalEvents;
    let usdcEvents: number = ARC_MAINNET_ROUTER_BASELINE.usdcEvents;
    let maxBlock: number = ARC_MAINNET_ROUTER_BASELINE.blockNumber;

    for (const r of rows) {
      const sum = Number(r.usdcSum || 0);
      totalEvents += Number(r.totalCount || 0);
      usdcEvents += Number(r.usdcCount || 0);
      totalUsdc += sum;
      if (r.maxBlock && Number(r.maxBlock) > maxBlock) {
        maxBlock = Number(r.maxBlock);
      }
      if (r.category === "agent") agentUsdc += sum;
      else if (r.category === "bridge") bridgeUsdc += sum;
      else if (r.category === "swap") swapUsdc += sum;
      else if (r.category === "send") sendUsdc += sum;
    }

    return {
      blockNumber: maxBlock,
      totalUsdc: roundUsdc(totalUsdc),
      sendUsdc: roundUsdc(sendUsdc),
      bridgeUsdc: roundUsdc(bridgeUsdc),
      swapUsdc: roundUsdc(swapUsdc),
      agentUsdc: roundUsdc(agentUsdc),
      totalEvents,
      usdcEvents,
    };
  } catch {
    return null;
  }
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
    // Table may not exist yet on first run; create lazily without blocking hot path
    void ensureCheckpointTable();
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
      WHERE "ProtocolVolumeCheckpoint"."blockNumber" < EXCLUDED."blockNumber"
        AND "ProtocolVolumeCheckpoint"."totalUsdc" <= EXCLUDED."totalUsdc"`,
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

function resolveEventUsdcAmount(ev: DecodedOrdenFiAction): number | null {
  const inUsdc = parseUsdcAmountForToken(ev.tokenIn, ev.amountIn);
  if (inUsdc !== null && Number.isFinite(inUsdc)) return inUsdc;
  if (ev.tokenOut && typeof ev.grossOut === "bigint") {
    const outUsdc = parseUsdcAmountForToken(ev.tokenOut, ev.grossOut);
    if (outUsdc !== null && Number.isFinite(outUsdc)) return outUsdc;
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
    const usdc = resolveEventUsdcAmount(ev);
    if (usdc === null || !Number.isFinite(usdc)) continue;

    usdcEvents += 1;
    totalUsdc += usdc;

    const category = classifyActionCategory(ev.actionType, ev.tag);
    if (category === "agent") {
      agentUsdc += usdc;
    } else if (category === "bridge") {
      bridgeUsdc += usdc;
    } else if (category === "swap") {
      swapUsdc += usdc;
    } else if (category === "send") {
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
  tx_hash?: string;
  transaction_hash?: string;
  index?: number;
  log_index?: number;
  topics?: string[];
  data?: string;
}

async function fetchLogsForSingleAddress(
  targetAddress: Address,
  afterBlock: number,
): Promise<{ events: DecodedOrdenFiAction[]; latestBlock: number; reachedCheckpoint: boolean } | null> {
  const events: DecodedOrdenFiAction[] = [];
  let latestBlock = afterBlock;
  let reachedCheckpoint = false;
  let nextQuery = "";

  for (let page = 0; page < 4; page++) {
    const url = `https://explorer.arc.io/api/v2/addresses/${targetAddress}/logs${nextQuery}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(2000),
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
      const blockNum = typeof item.block_number === "number" ? item.block_number : undefined;
      if (blockNum !== undefined && blockNum > latestBlock) {
        latestBlock = blockNum;
      }
      if (blockNum !== undefined && blockNum <= afterBlock) {
        reachedCheckpoint = true;
        continue;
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
            blockNumber: blockNum,
            txHash: item.tx_hash || item.transaction_hash,
            logIndex: typeof item.index === "number" ? item.index : item.log_index,
          });
        }
      } catch {
        try {
          const decodedV2 = decodeEventLog({
            abi: [SWAP_EXECUTED_V2_EVENT],
            topics: item.topics as [Hex, ...Hex[]],
            data: item.data as Hex,
          });
          if (decodedV2.eventName === "SwapExecutedV2") {
            const args = decodedV2.args as { tokenOut: Address; grossOut: bigint };
            const tx = (item.tx_hash || item.transaction_hash || "").toLowerCase();
            if (tx) {
              for (const ev of events) {
                if (ev.txHash?.toLowerCase() === tx) {
                  ev.tokenOut = args.tokenOut;
                  ev.grossOut = args.grossOut;
                }
              }
            }
          }
        } catch {
          // Non-OrdenFi event
        }
      }
    }

    if (reachedCheckpoint || !json.next_page_params) {
      reachedCheckpoint = true;
      break;
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(json.next_page_params)) {
      qs.set(k, String(v));
    }
    nextQuery = `?${qs.toString()}`;
  }

  return { events, latestBlock, reachedCheckpoint };
}

async function fetchLogsFromExplorer(
  routerAddress: Address,
  afterBlock: number,
): Promise<{ events: DecodedOrdenFiAction[]; latestBlock: number; reachedCheckpoint: boolean } | null> {
  const addresses = getTrackedRouterAddresses(routerAddress);
  const results = await Promise.all(
    addresses.map((addr) => fetchLogsForSingleAddress(addr, afterBlock)),
  );
  if (results.some((r) => r === null)) return null;

  const seen = new Set<string>();
  const events: DecodedOrdenFiAction[] = [];
  let latestBlock = afterBlock;
  let reachedCheckpoint = true;

  for (const res of results) {
    if (!res) continue;
    if (res.latestBlock > latestBlock) latestBlock = res.latestBlock;
    if (!res.reachedCheckpoint) reachedCheckpoint = false;
    for (const ev of res.events) {
      const key = `${(ev.txHash || "").toLowerCase()}:${ev.logIndex ?? ""}`;
      if (ev.txHash && typeof ev.logIndex === "number") {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      events.push(ev);
    }
  }

  return { events, latestBlock, reachedCheckpoint };
}

async function fetchChunkWithRetry(
  client: ReturnType<typeof createPublicClient>,
  routerAddresses: Address | Address[],
  from: number,
  to: number,
) {
  try {
    return await client.getLogs({
      address: routerAddresses,
      event: ORDENFI_ACTION_EVENT,
      fromBlock: BigInt(from),
      toBlock: BigInt(to),
    });
  } catch {
    await new Promise((r) => setTimeout(r, 450));
    return await client.getLogs({
      address: routerAddresses,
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
    const trackedAddresses = getTrackedRouterAddresses(routerAddress);
    const batch = ranges.slice(i, i + RPC_CONCURRENCY);
    try {
      const batchLogs = await Promise.all(
        batch.map(([from, to]) => fetchChunkWithRetry(client, trackedAddresses, from, to)),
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
              txHash: log.transactionHash,
              logIndex: Number(log.logIndex),
            });
          }
        }
      }
      // Enrich non-USDC-input V2/V3 swaps (e.g. EURC -> USDC, Stock -> USDC) using SwapExecutedV2.grossOut
      const v2v3Addresses = [getOrdenFiRouterV2Address(true), getOrdenFiRouterV3Address(true)].filter(
        (a): a is Address => Boolean(a),
      );
      if (v2v3Addresses.length > 0 && events.length > 0) {
        const swapOutByTx = new Map<string, { tokenOut: string; grossOut: bigint }>();
        const swapLogs = await Promise.all(
          batch.map(([from, to]) =>
            client
              .getLogs({
                address: v2v3Addresses,
                event: SWAP_EXECUTED_V2_EVENT,
                fromBlock: BigInt(from),
                toBlock: BigInt(to),
              })
              .catch(() => []),
          ),
        );
        for (const slGroup of swapLogs) {
          for (const sl of slGroup) {
            const tx = sl.transactionHash?.toLowerCase();
            if (tx && sl.args.tokenOut && typeof sl.args.grossOut === "bigint") {
              swapOutByTx.set(tx, { tokenOut: sl.args.tokenOut, grossOut: sl.args.grossOut });
            }
          }
        }
        for (const ev of events) {
          const match = ev.txHash ? swapOutByTx.get(ev.txHash.toLowerCase()) : undefined;
          if (match) {
            ev.tokenOut = match.tokenOut;
            ev.grossOut = match.grossOut;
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

  await persistProtocolEvents(routerAddress, events);
  const exactFromDb = await computeCheckpointFromEvents(routerAddress);
  const useDbTotals = Boolean(exactFromDb && exactFromDb.totalUsdc >= baseCheckpoint.totalUsdc);
  const nextTotals = useDbTotals && exactFromDb
    ? {
        totalUsdc: exactFromDb.totalUsdc,
        sendUsdc: exactFromDb.sendUsdc,
        bridgeUsdc: exactFromDb.bridgeUsdc,
        swapUsdc: exactFromDb.swapUsdc,
        agentUsdc: exactFromDb.agentUsdc,
        totalEvents: exactFromDb.totalEvents,
        usdcEvents: exactFromDb.usdcEvents,
      }
    : aggregateOrdenFiActions(events, baseCheckpoint);
  const nextCheckpoint: VolumeCheckpoint = {
    blockNumber: Math.max(scannedUpTo, exactFromDb?.blockNumber ?? 0),
    ...nextTotals,
  };
  if (nextCheckpoint.blockNumber > incrementalCheckpoint.blockNumber) {
    incrementalCheckpoint = nextCheckpoint;
  }
  if (nextCheckpoint.blockNumber > baseCheckpoint.blockNumber || exactFromDb) {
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

function triggerBackgroundRefresh(): void {
  if (backgroundRefreshInFlight) return;
  backgroundRefreshInFlight = getArcMainnetProtocolVolume({ forceRefresh: true })
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      backgroundRefreshInFlight = null;
    });
}

const LIVE_TX_CUTOFF = new Date("2026-12-18T00:00:00.000Z");

/**
 * Merge confirmed live mainnet transactions (Uniswap V3, LI.FI, CCTP v2, Sui,
 * Auto-Pilot) that bypass OrdenFiRouter so real-time protocol volume reflects
 * 100% of live OrdenFi activity without double-counting ProtocolEvent rows.
 */
async function mergeRecordedLiveTxVolume(summary: ProtocolVolumeSummary): Promise<ProtocolVolumeSummary> {
  const hasPg = isDbConfigured();
  const hasSecondaryStore = isD1TxStoreConfigured();
  if (!hasPg && !hasSecondaryStore) return summary;

  try {
    type LiveTxRow = {
      type: string;
      status?: string;
      amount: string;
      token: string;
      tokenOut?: string | null;
      fromChain?: string | null;
      toChain?: string | null;
      message?: string | null;
      stepsJson?: string | null;
      txHash?: string | null;
      executionMode?: string;
      createdAt?: Date | string;
    };

    const collected: LiveTxRow[] = [];

    if (hasPg) {
      const prisma = getPrisma();
      const pgTxs = await prisma.transaction.findMany({
        where: {
          executionMode: "live",
          status: { in: ["success", "completed", "confirmed"] },
          createdAt: { gte: LIVE_TX_CUTOFF },
          txHash: { not: null },
        },
        select: {
          type: true,
          status: true,
          amount: true,
          token: true,
          tokenOut: true,
          fromChain: true,
          toChain: true,
          message: true,
          stepsJson: true,
          txHash: true,
          executionMode: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      });
      collected.push(...pgTxs);
    }

    if (hasSecondaryStore) {
      const storeTxs = await listTransactionsFromD1({ limit: 5000 });
      for (const t of storeTxs) {
        const st = String(t.status || "").toLowerCase();
        if (t.executionMode !== "live") continue;
        if (st !== "success" && st !== "completed" && st !== "confirmed") continue;
        if (!t.txHash) continue;
        const createdMs = new Date(t.createdAt).getTime();
        if (!Number.isFinite(createdMs) || createdMs < LIVE_TX_CUTOFF.getTime()) continue;
        collected.push({
          type: t.type,
          status: t.status,
          amount: t.amount,
          token: t.token,
          tokenOut: t.tokenOut,
          fromChain: t.fromChain,
          toChain: t.toChain,
          message: t.message,
          stepsJson: t.steps ? JSON.stringify(t.steps) : null,
          txHash: t.txHash,
          executionMode: t.executionMode,
          createdAt: t.createdAt,
        });
      }
    }

    if (!collected.length) return summary;

    let knownHashes = new Set<string>();
    if (hasPg) {
      try {
        const prisma = getPrisma();
        const rows = await prisma.$queryRawUnsafe<Array<{ txHash: string }>>(
          `SELECT LOWER("txHash") AS "txHash" FROM "ProtocolEvent" WHERE "chainId" = 5042`,
        );
        knownHashes = new Set(rows.map((r) => r.txHash));
      } catch {
        // ProtocolEvent may not exist yet; proceed with txHash dedup only
      }
    }

    const seenHashes = new Set<string>();
    let sendAdd = 0;
    let bridgeAdd = 0;
    let swapAdd = 0;
    let agentAdd = 0;
    let eventsAdd = 0;
    let usdcEventsAdd = 0;

    for (const tx of collected) {
      const from = String(tx.fromChain || "");
      const to = String(tx.toChain || "");
      if (/testnet|sepolia|amoy|fuji|devnet/i.test(from) || /testnet|sepolia|amoy|fuji|devnet/i.test(to)) {
        continue;
      }
      const involvesArc =
        from === "Arc" ||
        from === "Arc_Mainnet" ||
        to === "Arc" ||
        to === "Arc_Mainnet";
      if (!involvesArc) {
        continue;
      }
      const hash = String(tx.txHash || "").trim().toLowerCase();
      if (!/^0x[a-f0-9]{64}$/.test(hash)) continue;
      if (knownHashes.has(hash) || seenHashes.has(hash)) continue;
      seenHashes.add(hash);

      const usdc = computeTxUsdVolume({
        amount: tx.amount,
        token: tx.token,
        tokenOut: tx.tokenOut ?? undefined,
        message: tx.message ?? undefined,
      });
      eventsAdd += 1;
      if (!(usdc > 0)) continue;
      usdcEventsAdd += 1;

      const isAgent =
        String(tx.message || "").toLowerCase().includes("auto-pilot") ||
        String(tx.stepsJson || "").toLowerCase().includes("auto-pilot") ||
        tx.type === "unified_spend";
      if (isAgent) agentAdd += usdc;
      else if (tx.type === "bridge") bridgeAdd += usdc;
      else if (tx.type === "swap") swapAdd += usdc;
      else sendAdd += usdc;
    }

    if (eventsAdd === 0) return summary;

    return {
      ...summary,
      totalUsdc: roundUsdc(summary.totalUsdc + sendAdd + bridgeAdd + swapAdd + agentAdd),
      sendUsdc: roundUsdc(summary.sendUsdc + sendAdd),
      bridgeUsdc: roundUsdc(summary.bridgeUsdc + bridgeAdd),
      swapUsdc: roundUsdc(summary.swapUsdc + swapAdd),
      agentUsdc: roundUsdc(summary.agentUsdc + agentAdd),
      totalEvents: summary.totalEvents + eventsAdd,
      usdcEvents: summary.usdcEvents + usdcEventsAdd,
    };
  } catch {
    return summary;
  }
}

export async function notifyLiveTransactionRecorded(
  txHash?: string | null,
): Promise<ProtocolVolumeSummary | null> {
  invalidateProtocolVolumeCache();
  if (txHash) {
    const ingested = await ingestArcTxHash(txHash);
    if (ingested) return ingested;
  }
  const fresh = await getArcMainnetProtocolVolume({ fast: true });
  if (fresh) emitProtocolVolumeUpdate(fresh);
  return fresh;
}

/**
 * Instant write-through: decode OrdenFiAction logs directly from a newly
 * confirmed Arc Mainnet transaction receipt, persist idempotently, and push
 * an immediate update to any connected SSE subscribers.
 */
export async function ingestArcTxHash(txHash: string): Promise<ProtocolVolumeSummary | null> {
  const routerAddress = getOrdenFiRouterAddress(true);
  if (!routerAddress || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) return null;

  try {
    const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
    const client = createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl) });
    const receipt = await client.getTransactionReceipt({ hash: txHash as Hex });
    const routerLower = routerAddress.toLowerCase();
    const routerV2Lower = getOrdenFiRouterV2Address(true)?.toLowerCase();
    const routerV3Lower = getOrdenFiRouterV3Address(true)?.toLowerCase();
    const events: DecodedOrdenFiAction[] = [];
    let swapOut: { tokenOut: string; grossOut: bigint } | null = null;

    for (const log of receipt.logs) {
      const logAddr = log.address.toLowerCase();
      if (logAddr !== routerLower && logAddr !== routerV2Lower && logAddr !== routerV3Lower) continue;
      try {
        const decoded = decodeEventLog({
          abi: ORDENFI_ROUTER_ABI,
          topics: log.topics as [Hex, ...Hex[]],
          data: log.data,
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
            blockNumber: Number(receipt.blockNumber),
            txHash: receipt.transactionHash,
            logIndex: Number(log.logIndex),
          });
        }
      } catch {
        // Check SwapExecutedV2 below
      }
      if (!swapOut) {
        try {
          const decodedV2 = decodeEventLog({
            abi: [SWAP_EXECUTED_V2_EVENT],
            topics: log.topics as [Hex, ...Hex[]],
            data: log.data,
          });
          if (decodedV2.eventName === "SwapExecutedV2") {
            const args = decodedV2.args as { tokenOut: Address; grossOut: bigint };
            swapOut = { tokenOut: args.tokenOut, grossOut: args.grossOut };
          }
        } catch {
          // Ignore unrelated log
        }
      }
    }

    if (swapOut) {
      for (const ev of events) {
        ev.tokenOut = swapOut.tokenOut;
        ev.grossOut = swapOut.grossOut;
      }
    }

    if (events.length === 0) return null;

    const inserted = await persistProtocolEvents(routerAddress, events);
    const exactFromDb = await computeCheckpointFromEvents(routerAddress);
    const baseCheckpoint = await loadBestCheckpoint(routerAddress);
    const blockNumber = Math.max(
      baseCheckpoint.blockNumber,
      exactFromDb?.blockNumber ?? 0,
      Number(receipt.blockNumber),
    );
    const totals = exactFromDb
      ? {
          totalUsdc: exactFromDb.totalUsdc,
          sendUsdc: exactFromDb.sendUsdc,
          bridgeUsdc: exactFromDb.bridgeUsdc,
          swapUsdc: exactFromDb.swapUsdc,
          agentUsdc: exactFromDb.agentUsdc,
          totalEvents: exactFromDb.totalEvents,
          usdcEvents: exactFromDb.usdcEvents,
        }
      : inserted > 0 || !isDbConfigured()
        ? aggregateOrdenFiActions(events, baseCheckpoint)
        : baseCheckpoint;

    const nextCheckpoint: VolumeCheckpoint = { blockNumber, ...totals };
    if (blockNumber > incrementalCheckpoint.blockNumber) {
      incrementalCheckpoint = nextCheckpoint;
    }
    await savePersistedCheckpoint(routerAddress, nextCheckpoint);

    const summary = await mergeRecordedLiveTxVolume({
      routerAddress,
      chainId: 5042,
      ...totals,
      lastScannedBlock: blockNumber,
      latestChainBlock: blockNumber,
      catchingUp: false,
      source: "rpc-incremental",
      updatedAt: new Date().toISOString(),
    });
    cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data: summary };
    fastCachedSummary = { expiresAt: Date.now() + 10_000, data: summary };
    emitProtocolVolumeUpdate(summary);
    return summary;
  } catch {
    return null;
  }
}

export async function getArcMainnetProtocolVolume(opts?: {
  fast?: boolean;
  forceRefresh?: boolean;
}): Promise<ProtocolVolumeSummary | null> {
  const routerAddress = getOrdenFiRouterAddress(true);
  if (!routerAddress) return null;

  if (!opts?.forceRefresh && cachedSummary && Date.now() < cachedSummary.expiresAt) {
    return cachedSummary.data;
  }

  const baseCheckpoint = await loadBestCheckpoint(routerAddress);

  if (opts?.fast) {
    const fastSummary = await mergeRecordedLiveTxVolume({
      routerAddress,
      chainId: 5042,
      totalUsdc: baseCheckpoint.totalUsdc,
      sendUsdc: baseCheckpoint.sendUsdc,
      bridgeUsdc: baseCheckpoint.bridgeUsdc,
      swapUsdc: baseCheckpoint.swapUsdc,
      agentUsdc: baseCheckpoint.agentUsdc,
      totalEvents: baseCheckpoint.totalEvents,
      usdcEvents: baseCheckpoint.usdcEvents,
      lastScannedBlock: baseCheckpoint.blockNumber,
      catchingUp: false,
      source: "baseline",
      updatedAt: new Date().toISOString(),
    });
    fastCachedSummary = { expiresAt: Date.now() + 10_000, data: fastSummary };
    triggerBackgroundRefresh();
    return fastSummary;
  }

  if (inFlightFullRefresh) {
    return inFlightFullRefresh;
  }

  inFlightFullRefresh = (async () => {
    try {
      const explorerResult = await fetchLogsFromExplorer(routerAddress, baseCheckpoint.blockNumber);
      if (explorerResult && explorerResult.reachedCheckpoint) {
        if (explorerResult.events.length > 0) {
          await persistProtocolEvents(routerAddress, explorerResult.events);
        }
        const exactFromDb = await computeCheckpointFromEvents(routerAddress);
        const totals = exactFromDb
          ? {
              totalUsdc: exactFromDb.totalUsdc,
              sendUsdc: exactFromDb.sendUsdc,
              bridgeUsdc: exactFromDb.bridgeUsdc,
              swapUsdc: exactFromDb.swapUsdc,
              agentUsdc: exactFromDb.agentUsdc,
              totalEvents: exactFromDb.totalEvents,
              usdcEvents: exactFromDb.usdcEvents,
            }
          : aggregateOrdenFiActions(explorerResult.events, baseCheckpoint);
        const latestBlock = Math.max(
          baseCheckpoint.blockNumber,
          explorerResult.latestBlock,
          exactFromDb?.blockNumber ?? 0,
        );
        const data = await mergeRecordedLiveTxVolume({
          routerAddress,
          chainId: 5042,
          ...totals,
          lastScannedBlock: latestBlock,
          latestChainBlock: latestBlock,
          catchingUp: false,
          source: "explorer",
          updatedAt: new Date().toISOString(),
        });
        if (latestBlock >= ARC_MAINNET_ROUTER_BASELINE.blockNumber) {
          const cp: VolumeCheckpoint = { blockNumber: latestBlock, ...totals };
          if (latestBlock > incrementalCheckpoint.blockNumber) {
            incrementalCheckpoint = cp;
          }
          await savePersistedCheckpoint(routerAddress, cp);
        }
        cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
        fastCachedSummary = { expiresAt: Date.now() + 10_000, data };
        emitProtocolVolumeUpdate(data);
        return data;
      }
    } catch {
      // Fall back to incremental RPC scan
    }

    try {
      const raw = await fetchIncrementalRpcLogs(routerAddress);
      const data = await mergeRecordedLiveTxVolume(raw);
      if (!data.catchingUp) {
        cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, data };
        fastCachedSummary = { expiresAt: Date.now() + 10_000, data };
      } else {
        cachedSummary = null;
      }
      emitProtocolVolumeUpdate(data);
      return data;
    } catch {
      const fallback: ProtocolVolumeSummary = {
        routerAddress,
        chainId: 5042,
        ...baseCheckpoint,
        lastScannedBlock: baseCheckpoint.blockNumber,
        source: "baseline",
        updatedAt: new Date().toISOString(),
      };
      return fallback;
    }
  })().finally(() => {
    inFlightFullRefresh = null;
  });

  return inFlightFullRefresh;
}
