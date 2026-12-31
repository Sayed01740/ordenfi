"use client";

import { reportError } from "@/lib/report-error";
import { useState } from "react";
import { ArrowRight, ChevronDown, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { executeBridgeRecovery } from "@/lib/client-actions";
import type { TransactionRecord } from "@/types";
import { CHAINS } from "@/lib/chains";
import { formatErrorMessage } from "@/lib/format-error";

export function RecoveryPanelBody() {
  const { addTransaction, setActiveTx, setThinking, transactions, activeTxId } =
    usePilotStore(useShallow((state) => ({ addTransaction: state.addTransaction, setActiveTx: state.setActiveTx, setThinking: state.setThinking, transactions: state.transactions, activeTxId: state.activeTxId })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The failed bridge to recover: the active tx if it's a failed bridge,
  // otherwise the most recent failed/retryable bridge (Phase 11).
  const failedTx: TransactionRecord | null =
    (transactions.find(
      (t) => t.id === activeTxId && t.type === "bridge" && (t.status === "error" || t.status === "retryable" || t.retryable),
    ) as TransactionRecord | undefined) ??
    (transactions.find(
      (t) => t.type === "bridge" && (t.status === "error" || t.status === "retryable" || t.retryable),
    ) as TransactionRecord | undefined) ??
    null;

  async function run() {
    if (!failedTx?.fromChain || !failedTx.toChain) {
      setError("No failed bridge to recover.");
      return;
    }
    setError(null);
    setBusy(true);
    setThinking(true, { title: "Bridge recovery", amount: failedTx.amount, token: failedTx.token, txId: failedTx.id });
    try {
      // Recover the EXACT failed transaction — never a hardcoded bridge.
      const tx = await executeBridgeRecovery({
        amount: failedTx.amount || "0",
        fromChain: failedTx.fromChain,
        toChain: failedTx.toChain,
        token: failedTx.token || "USDC",
        recipient: failedTx.recipient,
        failedTx,
        txId: failedTx.id,
      });
      addTransaction(tx);
      setActiveTx(tx.id);
    } catch (e) {
      reportError("bridge-recovery", e);
      setError(formatErrorMessage(e, "Bridge recovery failed. Please try again."));
    } finally {
      setBusy(false);
      setThinking(false);
    }
  }

  if (!failedTx?.fromChain || !failedTx.toChain) return null;

  return (
    <section aria-label="Bridge recovery" className="money-tool-section mt-4">
      <details className="group">
        <summary
          data-assistant-recovery
          className="flex min-h-11 list-none items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-muted [&::-webkit-details-marker]:hidden"
        >
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          Bridge recovery
          <ChevronDown className="ml-auto size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="money-tool-inset mt-2 grid gap-3">
          <dl className="grid gap-2">
            <div className="money-tool-meta">
              <dt>Amount</dt>
              <dd>{failedTx.amount} {failedTx.token || "USDC"}</dd>
            </div>
            <div className="money-tool-meta">
              <dt>Route</dt>
              <dd className="flex flex-wrap items-center justify-end gap-1.5">
                <span>{CHAINS[failedTx.fromChain]?.label ?? failedTx.fromChain}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">to</span>
                <span>{CHAINS[failedTx.toChain]?.label ?? failedTx.toChain}</span>
              </dd>
            </div>
          </dl>
          <p className="money-tool-note">Check the original transfer in Activity before starting recovery.</p>
          {error && <p role="alert" className="wrap-anywhere text-sm text-danger">{error}</p>}
          <Button variant="secondary" size="sm" className="justify-self-start" disabled={busy} type="button" onClick={() => void run()}>
            {busy ? "Recovering…" : "Resume bridge"}
          </Button>
        </div>
      </details>
    </section>
  );
}
