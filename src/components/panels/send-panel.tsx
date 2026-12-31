"use client";

import { reportError } from "@/lib/report-error";
import { useId, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { TokenMark } from "@/components/brand/token-mark";
import { useWallet } from "@/providers/wallet-provider";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import { executeSend } from "@/lib/client-actions";
import { quoteSendFee } from "@/lib/fees";
import { formatBalance } from "@/components/dapp/shared";
import { formatErrorMessage } from "@/lib/format-error";
import type { ChainId } from "@/types";
import type { AssistantSendPlan } from "@/lib/assistant-plan";
import { paymentChain } from "@/lib/payment-tools";

export function SendPanelBody({ initialPlan, onDraftSubmitted }: {
  initialPlan?: AssistantSendPlan;
  onDraftSubmitted?: () => void;
} = {}) {
  const { addTransaction, setActiveTx, setThinking, updateLiveOperation, executionMode, walletAddress, walletChainId, networkMode, liveBalanceUsdc } =
    usePilotStore(useShallow((state) => ({ addTransaction: state.addTransaction, setActiveTx: state.setActiveTx, setThinking: state.setThinking, updateLiveOperation: state.updateLiveOperation, executionMode: state.executionMode, walletAddress: state.walletAddress, walletChainId: state.walletChainId, networkMode: state.networkMode, liveBalanceUsdc: state.liveBalanceUsdc })));
  const effectiveChainId =
    walletChainId === 5042 || walletChainId === 5042002
      ? walletChainId
      : networkMode === "mainnet"
        ? 5042
        : 5042002;
  const meta = getArcNetworkMeta(effectiveChainId);
  const [token, setToken] = useState<"USDC" | "EURC" | "cirBTC">("USDC");
  const [deliverToken, setDeliverToken] = useState<"USDC" | "EURC">("USDC");
  const effectiveDeliverToken: "USDC" | "EURC" =
    meta.isMainnet ? deliverToken : token === "EURC" ? "EURC" : "USDC";
  const isCrossAsset = meta.isMainnet && token.toUpperCase() !== effectiveDeliverToken.toUpperCase();
  const [amount, setAmount] = useState(initialPlan?.amount ?? "");
  const [to, setTo] = useState(initialPlan?.recipient ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const amountId = useId();
  const { openConnectModal } = useWallet();
  const mode = executionMode();
  const feeQuote = quoteSendFee(amount);

  async function run() {
    const wallet = usePilotStore.getState();
    const activeChain: ChainId = paymentChain(wallet.walletChainId, wallet.networkMode);
    if (initialPlan && initialPlan.chain !== activeChain) {
      setConfirm(false);
      setError("The network changed. Return to the plan's network before sending.");
      return;
    }
    const n = Number(amount);
    if (!amount || Number.isNaN(n) || n <= 0) {
      setError("Enter a valid amount");
      return;
    }
    const trimmed = to.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
      setError("Paste a full 0x address (42 characters). Names are not resolved on-chain.");
      return;
    }
    setError(null);
    setBusy(true);
    setThinking(true, { title: "Send", amount, token, tokenOut: isCrossAsset ? effectiveDeliverToken : undefined });
    setConfirm(false);
    try {
      const transaction = await executeSend({
        amount,
        token,
        deliverToken: isCrossAsset ? effectiveDeliverToken : undefined,
        chain: activeChain,
        recipient: trimmed,
        preferLive: true,
        onStatus: updateLiveOperation,
      });
      addTransaction(transaction);
      setActiveTx(transaction.id);
      if (transaction.txHash || transaction.status === "success") onDraftSubmitted?.();
    } catch (e) {
      reportError("send", e);
      setError(
        formatErrorMessage(e, "Send failed — check wallet / funds"),
      );
    } finally {
      setBusy(false);
      setThinking(false);
    }
  }

  function review() {
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    if (!(Number(amount) > 0)) {
      setError("Enter a valid amount");
      return;
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(to.trim())) {
      setError("Paste a full 0x address (42 characters). Names are not resolved on-chain.");
      return;
    }
    setError(null);
    setConfirm(true);
  }

  return (
    <>
      <div className="money-tool-flow">
        {initialPlan && (
          <p className="money-tool-note">
            Assistant draft · {meta.name}. Review before sending.
          </p>
        )}

        <div className="money-tool-inset grid gap-2">
          <label className="money-tool-label" htmlFor={amountId}>Amount</label>
          <div className="flex min-w-0 items-center gap-3">
            <input
              id={amountId}
              aria-label={`Amount (${token})`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setError(null); }}
              disabled={busy}
              placeholder="0.00"
              className="money-tool-amount flex-1 [appearance:textfield] disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <div className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--rule-soft)] bg-card px-2.5 py-2 text-sm font-medium">
              <TokenMark token={token} size={18} />
              <select
                aria-label="Send asset"
                value={token}
                disabled={busy}
                onChange={(e) => {
                  const next = e.target.value as "USDC" | "EURC" | "cirBTC";
                  setToken(next);
                  setDeliverToken(next === "EURC" ? "EURC" : "USDC");
                  setError(null);
                }}
                className="bg-transparent font-medium text-foreground focus:outline-none cursor-pointer"
              >
                <option value="USDC">USDC</option>
                <option value="EURC">EURC</option>
                {meta.isMainnet && <option value="cirBTC">cirBTC</option>}
              </select>
            </div>
          </div>
          {token === "USDC" && walletAddress && liveBalanceUsdc !== null && (
            <div className="money-tool-note flex flex-wrap items-center gap-x-2 tabular-nums">
              <span>{formatBalance(liveBalanceUsdc)} USDC available</span>
              {Number(liveBalanceUsdc) > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const maxSend = Math.max(0, Number(liveBalanceUsdc) - 0.001)
                      .toFixed(6)
                      .replace(/\.?0+$/, "");
                    setAmount(maxSend);
                    setError(null);
                  }}
                  className="rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Max
                </button>
              )}
            </div>
          )}
        </div>

        {meta.isMainnet && (
          <div className="money-tool-inset flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="money-tool-label block">Recipient receives</span>
              {isCrossAsset && (
                <p className="money-tool-note mt-0.5">
                  Auto-swaps {token} → {effectiveDeliverToken} via Arc liquidity
                </p>
              )}
            </div>
            <select
              aria-label="Recipient receives token"
              value={effectiveDeliverToken}
              disabled={busy}
              onChange={(e) => {
                setDeliverToken(e.target.value as "USDC" | "EURC");
                setError(null);
              }}
              className="bg-transparent font-medium text-foreground focus:outline-none cursor-pointer"
            >
              <option value="USDC">USDC</option>
              <option value="EURC">EURC</option>
            </select>
          </div>
        )}

        <label className="grid gap-2">
          <span className="money-tool-label">Recipient address</span>
          <Input
            aria-label="Recipient address"
            value={to}
            onChange={(e) => { setTo(e.target.value); setError(null); }}
            disabled={busy}
            placeholder="0x…"
            spellCheck={false}
            className="money-tool-control font-mono"
          />
        </label>

        <dl className="money-tool-section money-tool-meta">
          <dt>Estimated network fee</dt>
          <dd>{feeQuote.headline}</dd>
        </dl>

        {error && (
          <p role="alert" className="wrap-anywhere rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p>
        )}

        <Button
          type="button"
          className="money-tool-primary"
          disabled={busy}
          onClick={review}
        >
          {busy ? "Sending…" : !walletAddress ? "Connect wallet" : <>Review payment <ArrowRight className="size-4" aria-hidden="true" /></>}
        </Button>
      </div>

      <ConfirmDialog
        open={confirm}
        title={isCrossAsset ? "Confirm cross-asset payment" : "Confirm payment"}
        summary={
          isCrossAsset
            ? `Swap ${amount} ${token} → ${effectiveDeliverToken} and deliver to ${to} on ${meta.name}. Live mode opens your wallet.`
            : `Send ${amount} ${token} to ${to} on ${meta.name}. Live mode opens your wallet.`
        }
        feeQuote={feeQuote}
        mode={mode}
        busy={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void run()}
      />
    </>
  );
}
