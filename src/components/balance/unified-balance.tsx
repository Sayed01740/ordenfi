"use client";

import { useEffect, useId, useState } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, ChevronDown, RefreshCw, Wallet } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { useWallet } from "@/providers/wallet-provider";
import { formatUsd } from "@/lib/utils";
import {
  executeUnifiedDeposit,
  executeUnifiedSpend,
  fetchUnifiedGatewayBalances,
} from "@/lib/client-actions";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import type { ChainId } from "@/types";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ChainMark } from "@/components/brand/chain-mark";
import { TokenMark } from "@/components/brand/token-mark";

const MAINNET_GATEWAY_CHAINS: Array<{ id: ChainId; label: string }> = [
  { id: "Arc_Mainnet", label: "Arc Mainnet" },
  { id: "Base", label: "Base" },
  { id: "Ethereum", label: "Ethereum" },
  { id: "Arbitrum", label: "Arbitrum" },
  { id: "Optimism", label: "Optimism" },
  { id: "Polygon", label: "Polygon" },
  { id: "Avalanche", label: "Avalanche" },
];

const TESTNET_GATEWAY_CHAINS: Array<{ id: ChainId; label: string }> = [
  { id: "Arc_Testnet", label: "Arc Testnet" },
  { id: "Base_Sepolia", label: "Base Sepolia" },
  { id: "Ethereum_Sepolia", label: "Ethereum Sepolia" },
  { id: "Arbitrum_Sepolia", label: "Arbitrum Sepolia" },
  { id: "Optimism_Sepolia", label: "Optimism Sepolia" },
  { id: "Polygon_Amoy_Testnet", label: "Polygon Amoy" },
];

type TransferAction = "deposit" | "spend";

type GatewaySync =
  | { key: string; state: "loading" }
  | { key: string; state: "ready"; balance: string }
  | { key: string; state: "error"; message: string };

const usdcFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

export function UnifiedBalanceCard({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { openConnectModal } = useWallet();
  const {
    balances,
    liveBalanceUsdc,
    walletAddress,
    walletChainId,
    networkMode,
    hydrated,
    addTransaction,
    setActiveTx,
    setThinking,
    executionMode,
    refreshBalances,
  } = usePilotStore(useShallow((state) => ({ balances: state.balances, liveBalanceUsdc: state.liveBalanceUsdc, walletAddress: state.walletAddress, walletChainId: state.walletChainId, networkMode: state.networkMode, hydrated: state.hydrated, addTransaction: state.addTransaction, setActiveTx: state.setActiveTx, setThinking: state.setThinking, executionMode: state.executionMode, refreshBalances: state.refreshBalances })));

  const effectiveChainId =
    walletChainId === 5042 || walletChainId === 5042002
      ? walletChainId
      : networkMode === "mainnet"
        ? 5042
        : 5042002;
  const isMainnet = getArcNetworkMeta(effectiveChainId).isMainnet;
  const gatewayChains = isMainnet ? MAINNET_GATEWAY_CHAINS : TESTNET_GATEWAY_CHAINS;

  const liveN = Number(String(liveBalanceUsdc || "").replace(/,/g, ""));
  const hasVerifiedLiveBalance = Boolean(
    walletAddress && liveBalanceUsdc?.trim() && Number.isFinite(liveN) && liveN >= 0,
  );

  const fieldId = useId();
  const [transferAction, setTransferAction] = useState<TransferAction>("deposit");
  const [amount, setAmount] = useState("");
  const [depositFrom, setDepositFrom] = useState<ChainId>(
    isMainnet ? "Base" : "Base_Sepolia",
  );
  const [spendToChain, setSpendToChain] = useState<ChainId>(
    isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
  );

  useEffect(() => {
    if (!gatewayChains.some((c) => c.id === depositFrom)) {
      setDepositFrom(isMainnet ? "Base" : "Base_Sepolia");
    }
    if (!gatewayChains.some((c) => c.id === spendToChain)) {
      setSpendToChain(isMainnet ? "Arc_Mainnet" : "Arc_Testnet");
    }
  }, [isMainnet, gatewayChains, depositFrom, spendToChain]);
  const [useForwarder, setUseForwarder] = useState(true);
  const [gatewaySync, setGatewaySync] = useState<GatewaySync | null>(null);
  const [spendTo, setSpendTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<TransferAction | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lastNote, setLastNote] = useState<string | null>(null);

  const gatewayKey = walletAddress ? `${walletAddress.toLowerCase()}:${effectiveChainId}` : null;
  const currentGateway = gatewaySync?.key === gatewayKey ? gatewaySync : null;
  const syncingGateway = currentGateway?.state === "loading";

  async function syncGateway() {
    if (!walletAddress || !gatewayKey || syncingGateway) return;
    const request: GatewaySync = { key: gatewayKey, state: "loading" };
    setGatewaySync(request);
    try {
      const snap = await fetchUnifiedGatewayBalances(walletAddress, isMainnet);
      setGatewaySync(current => current === request ? { key: gatewayKey, state: "ready", balance: snap.totalUsdc } : current);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not fetch Gateway unified balance.";
      setGatewaySync(current => current === request ? { key: gatewayKey, state: "error", message } : current);
    }
  }

  const gatewayN = currentGateway?.state === "ready" ? Number(currentGateway.balance) : null;
  const needsGateway = transferAction === "spend" && Boolean(gatewayKey) && !currentGateway;
  useEffect(() => {
    if (needsGateway) void syncGateway();
    // Runs when a balance is missing, not whenever syncGateway is recreated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsGateway, gatewayKey]);

  const amountN = Number(amount);
  const validAmount = Number.isFinite(amountN) && amountN > 0;
  const spendSelected = transferAction === "spend";
  const selectedChain = spendSelected ? spendToChain : depositFrom;
  let reviewIssue: string | null = null;
  if (walletAddress && !validAmount) {
    reviewIssue = "Enter a USDC amount greater than zero.";
  } else if (walletAddress && spendSelected) {
    if (gatewayN === null) reviewIssue = currentGateway?.state === "error" ? "Sync your Circle Gateway balance before spending." : "Checking your Circle Gateway balance…";
    else if (amountN > gatewayN) reviewIssue = `Your Circle Gateway balance is ${usdcFormat.format(gatewayN)} USDC. Deposit first, or use Send to pay from your wallet.`;
    else if (!/^0x[a-fA-F0-9]{40}$/.test(spendTo.trim())) reviewIssue = "Enter a full recipient address to review.";
  }

  const byChain = balances.balances.reduce<
    Record<string, { label: string; value: number; color: string }>
  >((acc, b) => {
    if (!acc[b.chain]) {
      acc[b.chain] = { label: b.chainLabel, value: 0, color: b.color };
    }
    acc[b.chain].value += b.usdValue;
    return acc;
  }, {});
  const ledgerRows = Object.entries(byChain);
  const mode = executionMode();

  async function runDeposit() {
    if (!validAmount) {
      setErr("Enter a valid deposit amount (USDC).");
      setConfirm(null);
      return;
    }

    setBusy(true);
    setThinking(true, { title: "Gateway deposit", amount, token: "USDC" });
    setConfirm(null);
    setErr(null);
    setLastNote(null);
    try {
      const tx = await executeUnifiedDeposit({
        amount,
        fromChain: depositFrom,
      });
      addTransaction(tx);
      setActiveTx(tx.id);
      setLastNote(
        tx.message ||
        `Deposited ${amount} USDC from ${depositFrom.replace(/_/g, " ")}`,
      );
      setGatewaySync(null);
      await Promise.resolve(refreshBalances());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Deposit failed");
    } finally {
      setBusy(false);
      setThinking(false);
    }
  }

  async function runSpend() {
    const to = spendTo.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(to)) {
      setErr("Paste a full 0x recipient address before spending.");
      setConfirm(null);
      return;
    }
    if (gatewayN === null || !validAmount || amountN > gatewayN) {
      setErr("Your Circle Gateway balance does not cover this amount.");
      setConfirm(null);
      return;
    }

    setErr(null);
    setLastNote(null);
    setBusy(true);
    setThinking(true, { title: "Unified spend", amount, token: "USDC" });
    setConfirm(null);
    try {
      const tx = await executeUnifiedSpend({
        amount,
        recipient: to,
        recipientLabel: `Unified spend → ${spendToChain.replace(/_/g, " ")}`,
        toChain: spendToChain,
        useForwarder,
      });
      addTransaction(tx);
      setActiveTx(tx.id);
      setLastNote(tx.message || `Spent ${amount} USDC`);
      setGatewaySync(null);
      await Promise.resolve(refreshBalances());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Spend failed");
    } finally {
      setBusy(false);
      setThinking(false);
    }
  }

  const body = (
    <div className="money-tool-flow">
      {!embedded && <h2 className="text-lg font-semibold text-foreground">Unified Balance</h2>}

      <section className="money-tool-inset space-y-4" aria-label="Balance overview">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="money-tool-label">Available on Arc</p>
            {hasVerifiedLiveBalance ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="money-tool-amount wrap-anywhere">{usdcFormat.format(liveN)}</span>
                <span className="text-sm font-medium text-muted-foreground">USDC</span>
              </p>
            ) : (
              <p className="money-tool-note" role="status">
                {!hydrated
                  ? "Loading balance…"
                  : walletAddress
                    ? "Balance unavailable. Refresh to retry."
                    : "Connect your wallet to see your balance."}
              </p>
            )}
          </div>
          {walletAddress && (
            <Button type="button" size="icon" variant="ghost" aria-label="Refresh Arc balance" title="Refresh Arc balance"
              disabled={busy} onClick={() => refreshBalances()}>
              <RefreshCw aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>

        {walletAddress && (
          <div className="space-y-2 border-t border-[var(--rule-soft)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dl className="min-w-0">
                <dt className="money-tool-label">Circle Gateway balance</dt>
                <dd className="money-tool-note tabular-nums" aria-live="polite">
                  {currentGateway?.state === "ready" ? `${currentGateway.balance} USDC`
                    : syncingGateway ? "Syncing…"
                    : currentGateway?.state === "error" ? "Unavailable" : "Not synced"}
                </dd>
              </dl>
              <Button type="button" size="sm" variant="outline" aria-label="Sync Gateway balance"
                disabled={busy || syncingGateway} onClick={() => void syncGateway()}>
                {syncingGateway ? "Syncing…" : "Sync"}
              </Button>
            </div>
            {currentGateway?.state === "error" && <p role="alert" className="text-sm text-danger wrap-anywhere">{currentGateway.message}</p>}
          </div>
        )}
      </section>

      {walletAddress && (
        <details className="group rounded-xl border border-border">
          <summary className="flex min-h-11 list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium hover:bg-muted [&::-webkit-details-marker]:hidden">
            Network balances
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground group-open:rotate-180" />
          </summary>
          <div className="space-y-2 border-t border-[var(--rule-soft)] p-3">
            {hasVerifiedLiveBalance && ledgerRows.length > 0 ? (
              <>
                <dl className="divide-y divide-[var(--rule-soft)]">
                  {ledgerRows.map(([chain, row]) => (
                    <div key={chain} className="money-tool-meta py-2">
                      <dt className="flex min-w-0 items-center gap-2">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: row.color }} />
                        {row.label}
                      </dt>
                      <dd>{formatUsd(row.value)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="money-tool-note">Portfolio estimates by network</p>
              </>
            ) : (
              <p className="money-tool-note">{hydrated ? "Network estimates unavailable." : "Loading network balances…"}</p>
            )}
          </div>
        </details>
      )}

      <section className="money-tool-section money-tool-flow" aria-labelledby={fieldId + "-transfer"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 id={fieldId + "-transfer"} className="text-sm font-semibold">Transfer USDC</h4>
          <div role="group" aria-label="Transfer action" className="inline-flex gap-1 rounded-xl border border-border bg-inset p-1">
            <Button type="button" size="sm" variant={spendSelected ? "ghost" : "secondary"} aria-pressed={!spendSelected}
              disabled={busy} onClick={() => setTransferAction("deposit")}>
              <ArrowDownToLine aria-hidden="true" className="size-3.5" /> Deposit
            </Button>
            <Button type="button" size="sm" variant={spendSelected ? "secondary" : "ghost"} aria-pressed={spendSelected}
              disabled={busy} onClick={() => setTransferAction("spend")}>
              <ArrowUpRight aria-hidden="true" className="size-3.5" /> Spend
            </Button>
          </div>
        </div>
        <p className="money-tool-note">
          {spendSelected ? "Pay from your Circle Gateway balance to a recipient on the network you choose." : "Add USDC to Circle Gateway from the network you choose."}
        </p>

        <div className="money-tool-inset money-tool-pair items-center">
          <div className="grid min-w-0 gap-2">
            <label className="money-tool-label" htmlFor={fieldId + "-amount"}>Amount in USDC</label>
            <div className="flex min-w-0 items-center gap-3">
              <input
                id={fieldId + "-amount"}
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                className="money-tool-amount min-w-0 flex-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                value={amount}
                placeholder="0.00"
                onChange={e => setAmount(e.target.value)}
                disabled={busy}
              />
              <TokenMark token="USDC" size={20} />
            </div>
          </div>
          <div className="grid min-w-0 gap-2">
            <label className="money-tool-label" htmlFor={fieldId + "-network"}>
              {spendSelected ? "Destination network" : "Source network"}
            </label>
            <div className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 flex items-center">
                <ChainMark chain={selectedChain} compact size={18} />
              </span>
              <select
                id={fieldId + "-network"}
                className="money-tool-control money-tool-control--with-icon w-full appearance-none truncate"
                value={selectedChain}
                disabled={busy}
                onChange={e => (spendSelected ? setSpendToChain : setDepositFrom)(e.target.value as ChainId)}
              >
                {gatewayChains.map(chain => (
                  <option key={chain.id} value={chain.id}>{chain.label}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>
        </div>

        {spendSelected && (
          <>
            <label className="grid min-w-0 gap-2">
              <span className="money-tool-label">Recipient address</span>
              <Input className="money-tool-control font-mono" value={spendTo} onChange={e => setSpendTo(e.target.value)}
                disabled={busy} placeholder="0x…" autoCapitalize="none" spellCheck={false} />
            </label>
            <details className="group rounded-xl border border-border">
              <summary className="flex min-h-11 list-none items-center justify-between gap-2 rounded-xl px-3 text-sm hover:bg-muted [&::-webkit-details-marker]:hidden">
                Transfer settings
                <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground group-open:rotate-180" />
              </summary>
              <label className="flex min-h-11 items-center gap-2 border-t border-[var(--rule-soft)] px-3 text-sm">
                <input type="checkbox" checked={useForwarder} disabled={busy} onChange={e => setUseForwarder(e.target.checked)} className="size-4 accent-accent" />
                Use Gateway Forwarder
              </label>
            </details>
          </>
        )}

        <Button type="button" className="money-tool-primary" disabled={busy || Boolean(reviewIssue)}
          onClick={walletAddress ? () => setConfirm(transferAction) : openConnectModal}>
          {busy ? "Processing transfer…" : walletAddress ? (
            <>{spendSelected ? "Review spend" : "Review deposit"} <ArrowRight aria-hidden="true" className="size-4" /></>
          ) : (
            <><Wallet aria-hidden="true" className="size-4" /> Connect wallet</>
          )}
        </Button>
        {reviewIssue && !busy && <p className="money-tool-note">{reviewIssue}</p>}
        {err && <p role="alert" className="text-sm whitespace-pre-wrap text-danger">{err}</p>}
        {lastNote && <p role="status" className="text-sm text-success">{lastNote}</p>}
      </section>
    </div>
  );

  return (
    <>
      {embedded ? (
        body
      ) : (
        <Card>
          <CardContent className="pt-5">{body}</CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirm === "deposit"}
        title="Deposit to Unified Balance"
        summary={`Deposit ${amount} USDC from ${depositFrom.replace(/_/g, " ")} into Circle Gateway Unified Balance. Wallet will switch to the source network.`}
        feeUsd={0.05}
        mode={mode}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runDeposit()}
      />
      <ConfirmDialog
        open={confirm === "spend"}
        title="Spend Unified Balance"
        summary={`Request a Gateway spend of ${amount} USDC to ${spendTo.trim() || "recipient"} on ${spendToChain.replace(/_/g, " ")}. Your Gateway balance: ${gatewayN === null ? "unavailable" : `${usdcFormat.format(gatewayN)} USDC`}.`}
        feeUsd={0.08}
        mode={mode}
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runSpend()}
      />
    </>
  );
}
