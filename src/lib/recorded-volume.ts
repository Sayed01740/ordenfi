import { erc20Abi, formatUnits, parseEventLogs, TransactionReceiptNotFoundError, type Hex } from "viem";
import { createArcReadClient, durableChainFact, withArcRpc } from "@/lib/arc-rpc-server";
import { computeTxUsdVolume, isSuccessTx, isTestnetTx } from "@/lib/analytics-volume";
import { getPrisma, isDbConfigured } from "@/lib/db";
import { isD1TxStoreConfigured, listTransactionsFromD1 } from "@/lib/d1-tx-store";

/** App transactions from before this date were never part of the protocol total. */
const LIVE_TX_CUTOFF = new Date("2026-12-18T00:00:00.000Z");
const RECORDED_TX_TTL_MS = 8_000;
const NOT_FOUND_TTL_MS = 60_000;
/** Some RPC nodes answer "not found" for real transactions, so one miss proves nothing. */
const MISSES_TO_REJECT = 5;

/** Every USDC movement on Arc, native or ERC-20, is logged by one of these. */
const USDC_LOG_DECIMALS: Record<string, number> = {
  "0xfffffffffffffffffffffffffffffffffffffffe": 18,
  "0x3600000000000000000000000000000000000000": 6,
};

export interface RecordedLiveTx {
  type: string;
  amount: string;
  token: string;
  tokenOut?: string | null;
  fromChain?: string | null;
  toChain?: string | null;
  message?: string | null;
  stepsJson?: string | null;
  txHash?: string | null;
  walletAddress?: string | null;
}

/** What the chain says about a transaction the app reported. */
export interface TxUsdcProof {
  /** Sender plus everyone who sent or received USDC in the transaction. */
  parties: string[];
  /** Most USDC that any single party sent or received. */
  usdc: number;
}

type LoadedRows = { rows: RecordedLiveTx[]; partial: boolean };
let rowsCache: (LoadedRows & { expiresAt: number }) | null = null;
const lastGoodRows = new Map<string, RecordedLiveTx[]>();
const proofs = new Map<string, TxUsdcProof>();
const misses = new Map<string, { count: number; retryAt: number }>();

export function invalidateRecordedVolume(): void {
  rowsCache = null;
}

export function isRecordedVolumeConfigured(): boolean {
  return isDbConfigured() || isD1TxStoreConfigured();
}

export function summarizeUsdcReceipt(receipt: {
  from: string;
  logs: Parameters<typeof parseEventLogs>[0]["logs"];
}): TxUsdcProof {
  const flows = new Map<string, number>();
  const parties = new Set([receipt.from.toLowerCase()]);
  const add = (key: string, value: number) => flows.set(key, (flows.get(key) ?? 0) + value);

  for (const log of parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs })) {
    const emitter = log.address.toLowerCase();
    const decimals = USDC_LOG_DECIMALS[emitter];
    if (decimals === undefined) continue;
    const value = Number(formatUnits(log.args.value, decimals));
    const from = log.args.from.toLowerCase();
    const to = log.args.to.toLowerCase();
    parties.add(from).add(to);
    // Emitters mirror each other, so keep their sums apart.
    add(`${emitter}:out:${from}`, value);
    add(`${emitter}:in:${to}`, value);
  }
  return { parties: [...parties], usdc: Math.max(0, ...flows.values()) };
}

/**
 * Null when Arc has no such transaction. Transactions reported as sent from Arc
 * were verified when stored, so for those a miss throws until it has repeated
 * enough to be believed.
 */
async function loadProof(hash: string, sentFromArc: boolean): Promise<TxUsdcProof | null> {
  const known = proofs.get(hash);
  if (known) return known;
  const missed = misses.get(hash);
  if (missed && missed.retryAt > Date.now()) return null;
  try {
    const proof = await durableChainFact(`usdc-proof:${hash}`, async () => {
      const receipt = await withArcRpc(() => createArcReadClient().getTransactionReceipt({ hash: hash as Hex }));
      return receipt.status === "success" ? summarizeUsdcReceipt(receipt) : { parties: [], usdc: 0 };
    });
    proofs.set(hash, proof);
    misses.delete(hash);
    return proof;
  } catch (err) {
    if (!(err instanceof TransactionReceiptNotFoundError)) throw err;
    const count = (missed?.count ?? 0) + 1;
    const believed = !sentFromArc || count >= MISSES_TO_REJECT;
    misses.set(hash, { count, retryAt: believed ? Date.now() + NOT_FOUND_TTL_MS : 0 });
    if (!believed) throw err;
    return null;
  }
}

function isArcMainnetName(chain?: string | null): boolean {
  return chain === "Arc" || chain === "Arc_Mainnet";
}

/** Rows that could add volume: on Arc mainnet, not already counted, one per hash. */
export function selectUncountedRows(rows: RecordedLiveTx[], countedHashes: ReadonlySet<string>) {
  const out = new Map<string, RecordedLiveTx[]>();
  for (const tx of rows) {
    if (isTestnetTx(tx as Parameters<typeof isTestnetTx>[0])) continue;
    if (!isArcMainnetName(tx.fromChain) && !isArcMainnetName(tx.toChain)) continue;
    // A Gateway deposit stays on its own network; it counts when it is spent.
    if (tx.type === "bridge" && tx.fromChain === tx.toChain) continue;
    const hash = String(tx.txHash || "").trim().toLowerCase();
    if (!/^0x[a-f0-9]{64}$/.test(hash) || countedHashes.has(hash)) continue;
    out.set(hash, [...(out.get(hash) ?? []), tx]);
  }
  return out;
}

/**
 * Add up reported transactions, never more than the chain shows. A report counts
 * only when its wallet took part in the transaction, so a stranger's hash or an
 * inflated amount adds nothing.
 */
export function aggregateRecordedTransactions(
  uncounted: Map<string, RecordedLiveTx[]>,
  proofByHash: ReadonlyMap<string, TxUsdcProof>,
) {
  const out = { sendUsdc: 0, bridgeUsdc: 0, swapUsdc: 0, agentUsdc: 0, totalEvents: 0, usdcEvents: 0 };
  for (const [hash, reports] of uncounted) {
    const proof = proofByHash.get(hash);
    const tx = proof && reports.find((r) => proof.parties.includes(String(r.walletAddress || "").toLowerCase()));
    if (!proof || !tx) continue;
    out.totalEvents += 1;

    const claimed = computeTxUsdVolume({
      amount: tx.amount,
      token: tx.token as never,
      tokenOut: (tx.tokenOut ?? undefined) as never,
      message: tx.message ?? undefined,
    });
    const usdc = Math.min(claimed, proof.usdc);
    if (!(usdc > 0)) continue;
    out.usdcEvents += 1;

    const isAgent =
      `${tx.message || ""} ${tx.stepsJson || ""}`.toLowerCase().includes("auto-pilot") ||
      tx.type === "unified_spend";
    if (isAgent) out.agentUsdc += usdc;
    else if (tx.type === "bridge") out.bridgeUsdc += usdc;
    else if (tx.type === "swap") out.swapUsdc += usdc;
    else out.sendUsdc += usdc;
  }
  return out;
}

async function loadDatabaseRows(): Promise<RecordedLiveTx[]> {
  return getPrisma().transaction.findMany({
    where: {
      executionMode: "live",
      status: { in: ["success", "completed", "confirmed"] },
      createdAt: { gte: LIVE_TX_CUTOFF },
      txHash: { not: null },
    },
    select: {
      type: true,
      amount: true,
      token: true,
      tokenOut: true,
      fromChain: true,
      toChain: true,
      message: true,
      stepsJson: true,
      txHash: true,
      walletAddress: true,
    },
  });
}

async function loadD1Rows(): Promise<RecordedLiveTx[]> {
  const stored = await listTransactionsFromD1({ limit: 1000, since: LIVE_TX_CUTOFF, throwOnError: true });
  return stored
    .filter((t) => t.executionMode === "live" && isSuccessTx(t))
    .map((t) => ({ ...t, stepsJson: JSON.stringify(t.steps || []) }));
}

/** One store failing never hides the other: its last good rows are used, or the result is marked partial. */
async function loadRows(): Promise<LoadedRows> {
  if (rowsCache && Date.now() < rowsCache.expiresAt) return rowsCache;
  let partial = false;
  const load = async (store: string, read: () => Promise<RecordedLiveTx[]>) => {
    try {
      const rows = await read();
      lastGoodRows.set(store, rows);
      return rows;
    } catch (err) {
      console.warn(`[recorded-volume] ${store} store unavailable`, err);
      const known = lastGoodRows.get(store);
      if (!known) partial = true;
      return known ?? [];
    }
  };
  const stores = await Promise.all([
    isDbConfigured() ? load("database", loadDatabaseRows) : [],
    isD1TxStoreConfigured() ? load("d1", loadD1Rows) : [],
  ]);
  const loaded = { rows: stores.flat(), partial };
  rowsCache = { ...loaded, expiresAt: Date.now() + RECORDED_TX_TTL_MS };
  return loaded;
}

/** Off-router volume. `partial` means some reports could not be checked right now. */
export async function getRecordedVolume(countedHashes: ReadonlySet<string>) {
  const loaded = await loadRows();
  const { rows } = loaded;
  let { partial } = loaded;
  const uncounted = selectUncountedRows(rows, countedHashes);
  const proofByHash = new Map<string, TxUsdcProof>();
  await Promise.all(
    [...uncounted].map(async ([hash, reports]) => {
      try {
        const proof = await loadProof(hash, reports.some((r) => isArcMainnetName(r.fromChain)));
        if (proof) proofByHash.set(hash, proof);
      } catch (err) {
        partial = true;
        console.warn("[recorded-volume] receipt check failed", hash, err instanceof Error ? err.name : err);
      }
    }),
  );
  return { ...aggregateRecordedTransactions(uncounted, proofByHash), partial };
}
