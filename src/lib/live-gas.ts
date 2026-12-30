import type { Hex } from "viem";
import { createArcReadClient, durableChainFact, withArcRpc } from "@/lib/arc-rpc-server";
import { getOrdenFiRouterV3Address } from "@/lib/dapp/router";
import { PAID_GAS, type PaidGas } from "@/lib/paid-gas";
import { getRouterTransactions } from "@/lib/protocol-volume";

const ACTIONS = ["send", "bridge", "swap"] as const;
const SAMPLE = 20;

/** The middle fee of the newest real transactions, and the newest one so anyone can check it. */
export type GasFigure = { feeUsdc: number; count: number; txHash: string };
export type GasFigures = Partial<Record<PaidGas["action"], GasFigure>>;

export function summarizePaidGas(rows: readonly PaidGas[]): GasFigures {
  const figures: GasFigures = {};
  for (const action of ACTIONS) {
    const newest = rows.filter((row) => row.action === action).sort((a, b) => b.block - a.block).slice(0, SAMPLE);
    if (!newest.length) continue;
    const fees = newest.map((row) => row.feeUsdc).sort((a, b) => a - b);
    const middle = fees.length >> 1;
    figures[action] = {
      feeUsdc: fees.length % 2 ? fees[middle] : (fees[middle - 1] + fees[middle]) / 2,
      count: fees.length,
      txHash: newest[0].txHash,
    };
  }
  return figures;
}

const known = new Map(PAID_GAS.map((row) => [row.txHash, row]));
/** Failed, or a swap through an older router, so not what a swap costs today. */
const skipped = new Set<string>();
let reading: Promise<void> | null = null;

async function readNew() {
  const v3 = getOrdenFiRouterV3Address(true)?.toLowerCase();
  const seen = Math.min(...PAID_GAS.map((row) => row.block));
  for (const { category, txHash } of getRouterTransactions()) {
    const action = ACTIONS.find((name) => name === category);
    if (!action || known.has(txHash) || skipped.has(txHash)) continue;
    const receipt = await durableChainFact(`paid-gas:${txHash}`, async () => {
      const found = await withArcRpc(() => createArcReadClient().getTransactionReceipt({ hash: txHash as Hex }));
      return { ok: found.status === "success", to: (found.to ?? "").toLowerCase(), block: Number(found.blockNumber), feeUsdc: Number(found.gasUsed * found.effectiveGasPrice) / 1e18 };
    });
    if (!receipt.ok || receipt.block < seen || (action === "swap" && receipt.to !== v3)) skipped.add(txHash);
    else known.set(txHash, { action, txHash, block: receipt.block, feeUsdc: receipt.feeUsdc });
  }
}

/** Never waits for the chain: new transactions are read in the background and counted next time. */
export function getGasFigures(): GasFigures {
  reading ??= readNew().catch(() => undefined).finally(() => { reading = null; });
  return summarizePaidGas([...known.values()]);
}
