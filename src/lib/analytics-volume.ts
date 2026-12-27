import type { TransactionRecord } from "@/types";

const TESTNET_CHAIN_PATTERN = /testnet|sepolia|amoy|fuji|devnet/i;

export function parseTxDate(raw?: string | number | null): Date | null {
  if (!raw) return null;
  if (typeof raw === "number") {
    const ms = raw < 1e11 ? raw * 1000 : raw;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  const str = String(raw).trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const ms = num < 1e11 ? num * 1000 : num;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

export function parseTxAmount(amount?: string | number | null): number {
  if (amount == null) return 0;
  if (typeof amount === "number") return Number.isFinite(amount) && amount >= 0 ? amount : 0;
  const cleaned = String(amount).replace(/,/g, "").trim();
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Only treat a transaction's `amount` as USDC volume when the input `token`
 * itself is USDC. Swaps where `tokenOut` is USDC (e.g. ASTOCK -> USDC) store
 * `amount` in `token` units, not USDC.
 */
export function isUsdcInputTx(t: Pick<TransactionRecord, "token">): boolean {
  const token = String(t.token || "").trim().toUpperCase();
  return token === "USDC" || token.startsWith("USDC.");
}

export function isSuccessTx(t: Pick<TransactionRecord, "status">): boolean {
  const status = String(t.status || "").trim().toLowerCase();
  return status === "success" || status === "completed" || status === "confirmed";
}

export function isDemoTx(t: Pick<TransactionRecord, "id" | "executionMode">): boolean {
  return t.executionMode === "demo" || String(t.id || "").startsWith("tx_demo_");
}

export function isTestnetTx(t: Pick<TransactionRecord, "fromChain" | "toChain">): boolean {
  const from = String(t.fromChain || "");
  const to = String(t.toChain || "");
  return TESTNET_CHAIN_PATTERN.test(from) || TESTNET_CHAIN_PATTERN.test(to);
}

export function filterCompletedUsdcTransactions(
  transactions: TransactionRecord[],
  networkMode: "mainnet" | "testnet" = "mainnet",
): TransactionRecord[] {
  return transactions.filter((t) => {
    if (!isSuccessTx(t)) return false;
    if (!isUsdcInputTx(t)) return false;
    if (isDemoTx(t)) return false;
    const testnet = isTestnetTx(t);
    if (networkMode === "mainnet" && testnet) return false;
    if (networkMode === "testnet" && !testnet) return false;
    return parseTxAmount(t.amount) > 0;
  });
}

/**
 * Compute USD volume for a completed transaction.
 * Prefers explicit `amountUsd` when available (e.g. cross-asset swaps like EURC -> USDC),
 * falling back to `amount` when the input token is USDC/USDC.e.
 */
export function computeTxUsdVolume(
  t: Pick<TransactionRecord, "amount" | "amountUsd" | "token" | "tokenOut" | "message">,
): number {
  if (typeof t.amountUsd === "number" && Number.isFinite(t.amountUsd) && t.amountUsd > 0) {
    return t.amountUsd;
  }
  if (isUsdcInputTx(t)) {
    return parseTxAmount(t.amount);
  }
  const out = String(t.tokenOut || "").trim().toUpperCase();
  if ((out === "USDC" || out.startsWith("USDC.")) && t.message) {
    const m = t.message.match(/(?:→|->|for\s+~?)\s*([\d,]+(?:\.\d+)?)\s*USDC/i);
    if (m?.[1]) {
      const parsed = parseTxAmount(m[1]);
      if (parsed > 0) return parsed;
    }
  }
  return 0;
}

export function filterCompletedUsdTransactions(
  transactions: TransactionRecord[],
  networkMode: "mainnet" | "testnet" = "mainnet",
): TransactionRecord[] {
  return transactions.filter((t) => {
    if (!isSuccessTx(t)) return false;
    if (isDemoTx(t)) return false;
    const testnet = isTestnetTx(t);
    if (networkMode === "mainnet" && testnet) return false;
    if (networkMode === "testnet" && !testnet) return false;
    return computeTxUsdVolume(t) > 0;
  });
}

/**
 * Transactions the wallet statistics should describe: real activity on the
 * selected network, or the sample set when that is all there is.
 */
export function selectAnalyticsTransactions(
  transactions: TransactionRecord[],
  networkMode: "mainnet" | "testnet",
): TransactionRecord[] {
  const live = transactions.filter((t) => !isDemoTx(t));
  if (live.length === 0) return transactions;
  return live.filter((t) => isTestnetTx(t) === (networkMode === "testnet"));
}

/** Share of finished transactions that succeeded; pending ones are not failures. */
export function computeSuccessRate(transactions: Pick<TransactionRecord, "status">[]) {
  const succeeded = transactions.filter(isSuccessTx).length;
  const failed = transactions.filter((t) => t.status === "error").length;
  const finished = succeeded + failed;
  return { succeeded, finished, rate: finished === 0 ? null : (succeeded / finished) * 100 };
}
