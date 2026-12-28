import type { TransactionRecord } from "@/types";

/** One newest-first list from both stores. A finished copy wins over one still marked pending. */
export function mergeTransactions(
  fromDb: TransactionRecord[],
  fromD1: TransactionRecord[],
  limit: number,
): TransactionRecord[] {
  const byId = new Map(fromDb.map((tx) => [tx.id, tx]));
  for (const tx of fromD1) {
    const known = byId.get(tx.id);
    if (!known || (known.status === "pending" && tx.status !== "pending")) byId.set(tx.id, tx);
  }
  return [...byId.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}
