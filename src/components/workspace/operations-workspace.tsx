"use client";

import { PageHead } from "@/components/theme/page-head";
import { motionIsOn } from "@/components/theme/motion";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AccountGlance } from "@/components/workspace/account-glance";
import { WorkspaceAssistant } from "@/components/workspace/workspace-assistant";
import { AssistantWorkspaceProvider } from "@/components/workspace/assistant-workspace-context";
import { assistantNetworkConflict, getKonaPageUrl, type KonaView } from "@/lib/assistant-tools";
import { SWAP_HANDOFF_EVENT } from "@/lib/swap-handoff";
import { ToolsWorkspace } from "@/components/panels/tools-workspace";
import { TransactionProgress } from "@/components/tx/transaction-progress";
import { StatementExport } from "@/components/tx/statement-export";
import { LiveOperationPanel } from "@/components/tx/live-operation-panel";
import { UserGuideCard } from "@/components/onboarding/user-guide";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { usePilotStore } from "@/store/pilot-store";
import { canLoadAhead, whenIdle } from "@/lib/idle";
import { useShallow } from "zustand/react/shallow";
import { cn, shortenAddress, transactionStatusLabel } from "@/lib/utils";
import { History, ExternalLink } from "lucide-react";
import { executeBridgeRecovery, executeSend } from "@/lib/client-actions";
import { parsePaymentRequest, type PaymentRequest } from "@/lib/payment-tools";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CHAINS } from "@/lib/chains";
import { explorerTxUrl } from "@/lib/arc-chain";
import { receiptPath } from "@/lib/payment-receipt";
import { isValidTxHash } from "@/lib/tx-verify";
import { getInjectedProvider, switchToArcNetwork } from "@/sdk/wallet-adapter";
import type { ChainId, TransactionRecord, TxStep } from "@/types";

function getActivityError(tx: TransactionRecord): { step?: string; message?: string } {
  const failedStep = tx.steps?.find((step) => step.state === "error");
  if (failedStep?.message) return { step: failedStep.name, message: failedStep.message };
  if (tx.message) {
    const parts = tx.message.split(" · ").filter(Boolean);
    const meaningful = parts.find((part) => /error|failed|insufficient|revert|reject|cancel|cannot|could not|not confirmed|retry/i.test(part));
    return { message: meaningful || parts[parts.length - 1] };
  }
  return {};
}
function getActivityDetail(tx: TransactionRecord): string | null {
  const error = getActivityError(tx);
  if (error.step && error.message) return `${error.step}: ${error.message}`;
  if (error.message) return error.message;
  if (tx.status === "error") return "Bridge failed. Select this operation to view the full error and retry.";
  if (tx.retryable) return "Bridge is not confirmed yet. Select this operation to check again.";
  return null;
}

function getBridgeStepChain(tx: TransactionRecord, step: TxStep): ChainId | undefined {
  const name = step.name.toLowerCase();
  if (name.includes("mint") || name.includes("receive") || name.includes("destination")) return tx.toChain;
  return tx.fromChain;
}

function getStepExplorerUrl(tx: TransactionRecord, step: TxStep): string | null {
  if (!step.txHash || !isValidTxHash(step.txHash)) return null;
  const chain = tx.type === "bridge" ? getBridgeStepChain(tx, step) : tx.fromChain || tx.toChain;
  const explorer = chain ? CHAINS[chain]?.explorer : undefined;
  return explorer ? `${explorer}/tx/${step.txHash}` : explorerTxUrl(step.txHash, chain);
}

function bridgeTxSteps(tx: TransactionRecord): TxStep[] {
  return (tx.steps || []).filter((step) => Boolean(step.txHash));
}

function getTxExplorerHref(tx: TransactionRecord): string | null {
  if (tx.type === "bridge" && tx.txHash && isValidTxHash(tx.txHash)) {
    const forwardHash =
      typeof (tx.bridgeResult as { forwardTxHash?: unknown } | undefined)?.forwardTxHash === "string"
        ? (tx.bridgeResult as { forwardTxHash?: string }).forwardTxHash
        : tx.bridgeState?.destinationTxHash;
    const isDest =
      (forwardHash && forwardHash.toLowerCase() === tx.txHash.toLowerCase()) ||
      tx.status === "success";
    const chain = isDest ? tx.toChain || tx.fromChain : tx.fromChain || tx.toChain;
    const explorer = chain ? CHAINS[chain]?.explorer : undefined;
    return explorer ? `${explorer}/tx/${tx.txHash}` : explorerTxUrl(tx.txHash, chain);
  }
  if (tx.explorerUrl && /^https?:\/\//i.test(tx.explorerUrl)) return tx.explorerUrl;
  if (!tx.txHash || !isValidTxHash(tx.txHash)) return null;
  const chain = tx.toChain || tx.fromChain;
  const explorer = chain ? CHAINS[chain]?.explorer : undefined;
  return explorer ? `${explorer}/tx/${tx.txHash}` : explorerTxUrl(tx.txHash, chain);
}

/** Only a confirmed payment on Arc has a receipt. */
function getReceiptHref(tx: TransactionRecord): string | null {
  if (tx.type !== "send" || tx.status !== "success" || tx.executionMode === "demo" || !tx.txHash || !isValidTxHash(tx.txHash)) return null;
  if (tx.fromChain !== "Arc_Mainnet" && tx.fromChain !== "Arc_Testnet") return null;
  return receiptPath({ hash: tx.txHash, network: tx.fromChain });
}

function KonaPageSync({ onChange }: { onChange: (full: boolean) => void }) {
  const full = useSearchParams().get("kona") === "full";
  useEffect(() => onChange(full), [full, onChange]);
  return null;
}

export function OperationsWorkspace() {
  const {
    transactions,
    activeTxId,
    setActiveTx,
    addTransaction,
    setThinking,
    updateLiveOperation,
    walletAddress,
    walletChainId,
    networkMode,
    setNetworkMode,
    setWallet,
    refreshBalances,
    loadServerTransactions,
    addMessage,
  } = usePilotStore(useShallow((state) => ({
    transactions: state.transactions,
    activeTxId: state.activeTxId,
    setActiveTx: state.setActiveTx,
    addTransaction: state.addTransaction,
    setThinking: state.setThinking,
    updateLiveOperation: state.updateLiveOperation,
    walletAddress: state.walletAddress,
    walletChainId: state.walletChainId,
    networkMode: state.networkMode,
    setNetworkMode: state.setNetworkMode,
    setWallet: state.setWallet,
    refreshBalances: state.refreshBalances,
    loadServerTransactions: state.loadServerTransactions,
    addMessage: state.addMessage,
  })));
  const [switchingNetwork, setSwitchingNetwork] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const active = activeTxId ? transactions.find((t) => t.id === activeTxId) : undefined;
  const [guideOpen, setGuideOpen] = useState(false);
  const [assistantView, setAssistantView] = useState<KonaView>("closed");
  const workspaceView = useRef<Exclude<KonaView, "full">>("closed");
  const enteredKonaPage = useRef(false);
  const [pendingTarget, setPendingTarget] = useState<"guide" | "tools" | null>(null);
  const [payRequest, setPayRequest] = useState<PaymentRequest | null>(null);
  const [payBusy, setPayBusy] = useState(false);
  const [payConfirm, setPayConfirm] = useState(false);
  const payAttempt = useRef(false);
  const [payError, setPayError] = useState<string | null>(null);
  const assistantFull = assistantView === "full";

  const syncKonaPage = useCallback((full: boolean) => {
    setAssistantView(full ? "full" : workspaceView.current);
  }, []);

  const changeAssistantView = useCallback((next: KonaView) => {
    if (next === assistantView) return;
    const url = new URL(window.location.href);
    if (next === "full") {
      enteredKonaPage.current = true;
      window.history.pushState(null, "", getKonaPageUrl(url, true));
    } else {
      workspaceView.current = next;
      if (assistantView === "full" && url.searchParams.get("kona") === "full") {
        if (enteredKonaPage.current) window.history.back();
        else window.history.replaceState(null, "", getKonaPageUrl(url, false));
      }
    }
    setAssistantView(next);
  }, [assistantView]);

  useEffect(() => {
    function revealSwap() {
      if (assistantFull || (assistantView !== "closed" && window.matchMedia("(max-width: 1023px)").matches)) {
        changeAssistantView("closed");
        setPendingTarget("tools");
      }
    }
    window.addEventListener(SWAP_HANDOFF_EVENT, revealSwap);
    return () => window.removeEventListener(SWAP_HANDOFF_EVENT, revealSwap);
  }, [assistantFull, assistantView, changeAssistantView]);

  useEffect(() => { if (walletAddress) { refreshBalances(); void loadServerTransactions(walletAddress); } }, [walletAddress, refreshBalances, loadServerTransactions]);

  useEffect(() => {
    try {
      const request = parsePaymentRequest(window.location.search);
      if (!request) return;
      setPayRequest(request);
      const safeMemo = request.memo.replace(/[<>&"'`]/g, "");
      addMessage({ id: `msg_pay_${Date.now()}`, role: "assistant", content: `**Payment request**\n\n• Amount: **${request.amount} USDC**\n• To: \`${request.to}\`\n• Network: ${request.chain === "Arc_Mainnet" ? "Arc Mainnet" : "Arc Testnet"}\n• Memo: ${safeMemo}\n\nConnect your wallet and review the request before signing.`, createdAt: new Date().toISOString() });
    } catch (error) { setPayError(error instanceof Error ? error.message : "Invalid payment request."); }
  }, [addMessage]);

  useEffect(() => {
    function revealTarget(hash: string) {
      if (hash !== "#guide" && hash !== "#tools") return;
      if (hash === "#guide") setGuideOpen(true);
      setPendingTarget(hash === "#guide" ? "guide" : "tools");
    }
    function onHashChange() { revealTarget(window.location.hash); }
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search) revealTarget(url.hash);
    }
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    // Capture also handles repeated hashes before Next Link intercepts navigation.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  useEffect(() => {
    if (assistantFull || !pendingTarget || (pendingTarget === "guide" && !guideOpen)) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(pendingTarget);
      if (!target?.getClientRects().length) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: !motionIsOn() ? "instant" : "smooth" });
      setPendingTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingTarget, guideOpen, assistantFull]);

  // A connected visitor is likely to sign soon, so the Circle code is ready before the click.
  const connected = Boolean(walletAddress);
  useEffect(() => {
    if (!connected || !canLoadAhead()) return;
    return whenIdle(() => {
      void import("@circle-fin/app-kit").catch(() => {});
      void import("@circle-fin/adapter-viem-v2").catch(() => {});
    });
  }, [connected]);

  async function retryActive() {
    if (active?.type !== "bridge" || !active.fromChain || !active.toChain) return;
    setThinking(true, { title: "Bridge recovery", amount: active.amount, token: active.token, txId: active.id });
    try {
      const tx = await executeBridgeRecovery({ amount: active.amount || "0", fromChain: active.fromChain, toChain: active.toChain, token: active.token || "USDC", recipient: active.recipient, failedTx: active, txId: active.id });
      addTransaction(tx); setActiveTx(tx.id);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Bridge recovery failed.";
      addMessage({ id: `msg_bridge_retry_${Date.now()}`, role: "assistant", content: `**Bridge retry failed:** ${message}`, createdAt: new Date().toISOString() });
    } finally { setThinking(false); }
  }

  async function switchNetworkMode(target: "mainnet" | "testnet") {
    if (switchingNetwork) return;
    setSwitchingNetwork(true);
    setSwitchError(null);
    try {
      if (walletAddress) {
        const provider = await getInjectedProvider();
        const chainId = await switchToArcNetwork(provider, target === "mainnet" ? 5042 : 5042002);
        const currentAddress = usePilotStore.getState().walletAddress;
        if (currentAddress) setWallet(currentAddress, chainId);
      }
      setNetworkMode(target);
    } catch (error) {
      setSwitchError(error instanceof Error ? error.message : "Could not switch networks.");
    } finally {
      setSwitchingNetwork(false);
    }
  }

  async function fulfillPayRequest() {
    if (!payRequest || !walletAddress || payAttempt.current) return;
    const to = payRequest.to;
    const wallet = usePilotStore.getState();
    const conflict = assistantNetworkConflict(payRequest.chain, Boolean(wallet.walletAddress), wallet.walletChainId, wallet.networkMode);
    if (conflict) { setPayConfirm(false); setPayError(`Switch to ${conflict.expected} before paying this request.`); return; }
    if (!/^0x[a-fA-F0-9]{40}$/.test(to)) return;
    payAttempt.current = true;
    setPayConfirm(false);
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("pay");
    window.history.replaceState(window.history.state, "", cleanUrl);
    setPayBusy(true);
    setPayError(null);
    setThinking(true, { title: "Send", amount: payRequest.amount, token: "USDC" });
    try {
      const tx = await executeSend({ amount: payRequest.amount, token: "USDC", chain: payRequest.chain, recipient: to, recipientLabel: payRequest.memo || "Payment request", preferLive: true, fromAddress: walletAddress, onStatus: updateLiveOperation });
      addTransaction(tx);
      setActiveTx(tx.id);
      if (tx.status === "success") setPayRequest(null);
      else { setPayRequest(null); setPayError(tx.message || "Payment not confirmed. Check activity before sending again."); }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment failed. Please try again.";
      setPayError(message);
      addMessage({ id: `msg_payerr_${Date.now()}`, role: "assistant", content: `**Payment failed:** ${message}`, createdAt: new Date().toISOString() });
    } finally {
      payAttempt.current = false;
      setPayBusy(false);
      setThinking(false);
    }
  }

  const paymentConflict = assistantNetworkConflict(payRequest?.chain, Boolean(walletAddress), walletChainId, networkMode);

  return (
    <div className="operations-workspace" data-kona-view={assistantView}>
      <Suspense fallback={null}><KonaPageSync onChange={syncKonaPage} /></Suspense>
      {!assistantFull && <PageHead kicker="Workspace" title="Your money. In order."><p>Swap, send, bridge, and track every move in one place.</p></PageHead>}

      {payRequest && <div className="operations-payment-request" hidden={assistantFull}>
        <span>Payment Request: <strong>{payRequest.amount} USDC</strong> · {payRequest.chain === "Arc_Mainnet" ? "Arc Mainnet" : "Arc Testnet"}{payRequest.to && <span className="ml-2 text-xs">to <code className="font-mono">{shortenAddress(payRequest.to, 4)}</code></span>}</span>
        <Button size="sm" disabled={!walletAddress || payBusy || Boolean(paymentConflict)} onClick={() => setPayConfirm(true)}>{payBusy ? "Signing…" : "Pay request"}</Button>
        {paymentConflict && <p role="status" className="basis-full text-xs text-warning">Switch to {paymentConflict.expected} to pay this request.</p>}
      </div>}
      {payError && <p hidden={assistantFull} role="alert" className="mb-4 text-sm text-danger">{payError}</p>}
      <ConfirmDialog open={payConfirm && Boolean(payRequest)} title="Review payment request" summary={payRequest ? `Send ${payRequest.amount} USDC to ${payRequest.to} on ${payRequest.chain === "Arc_Mainnet" ? "Arc Mainnet" : "Arc Testnet"}. Memo: ${payRequest.memo}` : ""} busy={payBusy} mode="live" onCancel={() => setPayConfirm(false)} onConfirm={() => void fulfillPayRequest()} />

      <AssistantWorkspaceProvider><div className="operations-grid">
        <div className="operations-action-column" data-workspace-actions hidden={assistantFull}>
          <ToolsWorkspace defaultTab="swap" />
          <LiveOperationPanel />
          {active && <TransactionProgress tx={active} onRetry={active.type === "bridge" && (active.status === "error" || active.retryable) ? () => void retryActive() : undefined} />}
          <UserGuideCard open={guideOpen} onOpenChange={setGuideOpen} />
        </div>
        <WorkspaceAssistant
          view={assistantView}
          onViewChange={changeAssistantView}
          onBack={() => changeAssistantView(workspaceView.current === "docked" ? "docked" : "popup")}
          requestChain={payRequest?.chain}
          onSwitchNetwork={target => void switchNetworkMode(target)}
          switchingNetwork={switchingNetwork}
          switchError={switchError}
        />
        <AccountGlance hidden={assistantView === "full" || assistantView === "docked"} />
      </div></AssistantWorkspaceProvider>

      <section className="operations-activity" aria-label="Recent activity" hidden={assistantFull}>
          <Card className="w-full overflow-hidden border-white/[0.08] bg-card/95 ">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent ring-1 ring-accent/20">
                    <History aria-hidden="true" className="h-3.5 w-3.5" />
                  </span>
                  <CardTitle className="truncate font-display text-sm font-medium tracking-tight text-foreground">
                    Activity timeline
                  </CardTitle>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {walletAddress && <StatementExport wallet={walletAddress} />}
              {transactions.length === 0 && (
                <p className="text-xs text-muted-foreground py-2">
                  No recent transactions.
                </p>
              )}
              {transactions.slice(0, 8).map((tx) => {
                const isActive = active?.id === tx.id;
                const detail = getActivityDetail(tx);
                const isBridgeError = tx.type === "bridge" && (tx.status === "error" || tx.retryable);
                const childSteps = tx.type === "bridge" ? bridgeTxSteps(tx) : [];
                const txExplorerHref = getTxExplorerHref(tx);
                const receiptHref = getReceiptHref(tx);
                return (
                  <div
                    key={tx.id}
                    className={cn(
                      "rounded-xl border p-3 transition-colors",
                      isActive
                        ? "border-accent/40 bg-accent/5 shadow-sm"
                        : "border-border bg-muted/60 hover:bg-muted"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTx(tx.id)}
                      className="flex min-w-0 w-full min-h-10 items-center justify-between gap-2 text-left text-sm"
                    >
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <div className="truncate capitalize font-semibold text-foreground">
                          {tx.type.replace("_", " ")} · {tx.amount} {tx.token}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted-foreground">
                          {transactionStatusLabel(tx.status)}
                          {tx.type === "bridge" && tx.fromChain && tx.toChain
                            ? ` · ${tx.fromChain.replace(/_/g, " ")} → ${tx.toChain.replace(/_/g, " ")}`
                            : tx.toChain
                              ? ` · ${tx.toChain.replace(/_/g, " ")}`
                              : ""}
                          {tx.recipient ? ` · ${shortenAddress(tx.recipient)}` : ""}
                        </div>
                        {isBridgeError && detail && (
                          <div className="mt-1 truncate text-xs leading-4 text-red-400" title={detail}>
                            {detail}
                          </div>
                        )}
                      </div>
                      <Badge
                        variant={tx.status === "success" ? "success" : tx.status === "error" ? "danger" : "cyan"}
                        className="shrink-0 text-xs font-mono"
                      >
                        {transactionStatusLabel(tx.status)}
                      </Badge>
                    </button>
                    {txExplorerHref && childSteps.length === 0 && (
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                        <span className="truncate font-mono text-xs text-muted-foreground">
                          {tx.txHash ? `Tx: ${shortenAddress(tx.txHash, 4)}` : "On-chain receipt"}
                        </span>
                        {receiptHref && (
                          <a href={receiptHref} target="_blank" rel="noreferrer" className="ml-auto shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent/10 hover:underline">
                            Receipt
                          </a>
                        )}
                        <a
                          href={txExplorerHref}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent/10 hover:underline transition-colors"
                          title={tx.txHash || txExplorerHref}
                        >
                          View on explorer
                          <ExternalLink aria-hidden="true" className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                    {childSteps.length > 0 && (
                      <div className="mt-2.5 border-t border-border/80 pt-2 space-y-1.5">
                        {childSteps.map((step, index) => {
                          const href = getStepExplorerUrl(tx, step);
                          return (
                            <div
                              key={`${step.name}-${step.txHash}-${index}`}
                              className="flex min-w-0 items-center gap-2 rounded-lg bg-card/80 border border-border/50 px-2.5 py-1.5"
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  step.state === "success" ? "bg-emerald-400" : step.state === "error" ? "bg-red-400" : "bg-amber-400"
                                )}
                              />
                              <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
                                {step.name}
                                {tx.type === "bridge" && getBridgeStepChain(tx, step)
                                  ? ` (${CHAINS[getBridgeStepChain(tx, step)!]?.label || getBridgeStepChain(tx, step)!.replace(/_/g, " ")})`
                                  : ""}
                              </span>
                              {href ? (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(event) => event.stopPropagation()}
                                  className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-accent hover:underline"
                                  title={step.txHash}
                                >
                                  {shortenAddress(step.txHash || "", 3)}
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              ) : step.txHash ? (
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                                  {shortenAddress(step.txHash, 3)}
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
      </section>
    </div>
  );
}
