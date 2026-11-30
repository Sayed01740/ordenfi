"use client";

import { useCallback, useEffect, useId, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { TokenMark } from "@/components/brand/token-mark";
import { ModularVaultCard } from "@/components/panels/modular-vault-card";
import { usePilotStore } from "@/store/pilot-store";
import { useWallet } from "@/providers/wallet-provider";
import {
  fetchAgentVaultBalance,
  fundAgentVault,
  getOrCreateAgentVault,
  getStoredAgentVault,
  withdrawAgentVault,
} from "@/sdk/agent-autopilot";
import { formatBalance } from "@/components/dapp/shared";
import { shortenAddress, cn } from "@/lib/utils";

const LIMITS = [1, 5, 10, 25];
const PRESET_AMOUNTS = ["1", "2", "5", "10", "25"];

export function AutopilotFundPanel() {
  const amountId = useId();
  const { openConnectModal } = useWallet();
  const walletAddress = usePilotStore((s) => s.walletAddress);
  const walletChainId = usePilotStore((s) => s.walletChainId);
  const networkMode = usePilotStore((s) => s.networkMode);
  const autoPilotEnabled = usePilotStore((s) => s.autoPilotEnabled);
  const autoPilotMaxPerTx = usePilotStore((s) => s.autoPilotMaxPerTx);
  const setAutoPilotMaxPerTx = usePilotStore((s) => s.setAutoPilotMaxPerTx);
  const liveBalanceUsdc = usePilotStore((s) => s.liveBalanceUsdc);
  const addTransaction = usePilotStore((s) => s.addTransaction);

  const isMainnet =
    walletChainId === 5042
      ? true
      : walletChainId === 5042002
        ? false
        : networkMode === "mainnet";

  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [vaultAddr, setVaultAddr] = useState<string | null>(null);
  const [vaultBal, setVaultBal] = useState<string | null>(null);
  const [fundAmount, setFundAmount] = useState("2");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error" | "info"; text: string; link?: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refreshVault = useCallback(async () => {
    setRefreshing(true);
    const existing = getStoredAgentVault(walletAddress);
    if (!existing) {
      if (autoPilotEnabled) {
        const created = getOrCreateAgentVault(walletAddress);
        setVaultAddr(created.address);
        try {
          const bal = await fetchAgentVaultBalance(created.address, isMainnet);
          setVaultBal(bal);
        } catch {
          setVaultBal(null);
        }
      } else {
        setVaultAddr(null);
        setVaultBal(null);
      }
      setRefreshing(false);
      return;
    }
    setVaultAddr(existing.address);
    try {
      const bal = await fetchAgentVaultBalance(existing.address, isMainnet);
      setVaultBal(bal);
    } catch {
      setVaultBal(null);
    } finally {
      setRefreshing(false);
    }
  }, [walletAddress, isMainnet, autoPilotEnabled]);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  async function handleFund() {
    if (!walletAddress) {
      setStatusMsg({ type: "error", text: "Please connect your wallet first." });
      return;
    }
    const n = Number(fundAmount);
    if (!Number.isFinite(n) || n <= 0) {
      setStatusMsg({ type: "error", text: "Enter a valid USDC amount." });
      return;
    }
    setBusy(true);
    setStatusMsg({ type: "info", text: "Confirm the deposit transaction in your wallet…" });
    try {
      const res = await fundAgentVault(walletAddress, fundAmount, isMainnet);
      addTransaction({
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: fundAmount,
        token: "USDC",
        fromChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        toChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        recipient: vaultAddr || undefined,
        recipientLabel: "Auto-Pilot Agent Vault",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        createdAt: new Date().toISOString(),
        message: `Funded Auto-Pilot Agent Vault with ${fundAmount} USDC`,
        executionMode: "live",
        steps: [{ name: "Fund Agent Vault", state: "success", txHash: res.txHash }],
      });
      setStatusMsg({
        type: "success",
        text: `Transferred ${fundAmount} USDC to Auto-Pilot Agent Vault.`,
        link: res.explorerUrl,
      });
      await refreshVault();
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Funding cancelled or failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdraw() {
    if (!walletAddress) {
      setStatusMsg({ type: "error", text: "Please connect your main wallet." });
      return;
    }
    setBusy(true);
    setStatusMsg({ type: "info", text: "Sweeping vault balance back to your wallet…" });
    try {
      const res = await withdrawAgentVault(walletAddress, isMainnet);
      setStatusMsg({
        type: "success",
        text: `Withdrew ${Number(res.amount).toFixed(4)} USDC back to your wallet.`,
        link: res.explorerUrl,
      });
      await refreshVault();
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Withdrawal failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function copyAddress() {
    if (!vaultAddr) return;
    try {
      await navigator.clipboard.writeText(vaultAddr);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  const walletUsdc = liveBalanceUsdc !== null ? Number(liveBalanceUsdc) : 0;
  const vaultUsdc = vaultBal !== null ? Number(vaultBal) : 0;

  const depositing = mode === "deposit";

  return (
    <div className="money-tool-flow">
      <section className="money-tool-inset space-y-3" aria-label="Agent vault">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="money-tool-label">Agent vault balance</p>
            {vaultBal !== null ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="money-tool-amount wrap-anywhere">{formatBalance(vaultBal)}</span>
                <span className="text-sm font-medium">USDC</span>
              </p>
            ) : (
              <p role="status" className="money-tool-note">
                {refreshing
                  ? "Checking vault balance…"
                  : vaultAddr
                    ? "Balance unavailable"
                    : "Vault not created"}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            onClick={() => void refreshVault()}
            disabled={refreshing}
            title="Refresh vault balance"
            aria-label="Refresh vault balance"
          >
            <RefreshCw aria-hidden="true" className={cn("size-4", refreshing && "motion-safe:animate-spin")} />
          </Button>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2">
          {vaultAddr && (
            <div className="flex min-w-0 items-center gap-1">
              <code className="truncate font-mono text-sm text-foreground" title={vaultAddr}>
                {shortenAddress(vaultAddr, 4)}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0"
                onClick={() => void copyAddress()}
                title="Copy vault address"
                aria-label={copied ? "Vault address copied" : "Copy vault address"}
              >
                {copied ? <Check aria-hidden="true" className="size-4 text-accent" /> : <Copy aria-hidden="true" className="size-4" />}
              </Button>
            </div>
          )}
          <p className="money-tool-note">{isMainnet ? "Arc Mainnet" : "Arc Testnet"}</p>
        </div>
      </section>

      <section className="money-tool-flow" aria-label="Vault transfer">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Transfer direction">
          <Button
            type="button"
            variant={depositing ? "secondary" : "outline"}
            aria-pressed={depositing}
            className="min-w-0 whitespace-normal px-2 aria-pressed:border-field-border"
            onClick={() => { setMode("deposit"); setStatusMsg(null); }}
          >
            <ArrowDownToLine aria-hidden="true" className="size-4 shrink-0" />
            Deposit
          </Button>
          <Button
            type="button"
            variant={depositing ? "outline" : "secondary"}
            aria-pressed={!depositing}
            className="min-w-0 whitespace-normal px-2 aria-pressed:border-field-border"
            onClick={() => { setMode("withdraw"); setStatusMsg(null); }}
          >
            <ArrowUpFromLine aria-hidden="true" className="size-4 shrink-0" />
            Withdraw
          </Button>
        </div>

        <dl className="space-y-2">
          <div className="money-tool-meta">
            <dt className="money-tool-label">From</dt>
            <dd className="flex flex-wrap items-baseline justify-end gap-x-2 font-medium">
              {depositing ? "Main wallet" : "Agent vault"}
              {depositing && walletAddress && <code title={walletAddress}>{shortenAddress(walletAddress, 6)}</code>}
            </dd>
          </div>
          <div className="money-tool-meta">
            <dt className="money-tool-label">To</dt>
            <dd className="flex flex-wrap items-baseline justify-end gap-x-2 font-medium">
              {depositing ? "Agent vault" : "Main wallet"}
              {!depositing && walletAddress && <code title={walletAddress}>{shortenAddress(walletAddress, 6)}</code>}
            </dd>
          </div>
        </dl>

        {depositing ? (
          <>
            <div className="money-tool-inset space-y-2">
              <label className="money-tool-label" htmlFor={amountId}>
                Deposit amount <span className="sr-only">in USDC</span>
              </label>
              <div className="flex items-center gap-3">
                <input
                  id={amountId}
                  type="number"
                  min="0.1"
                  step="0.5"
                  inputMode="decimal"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  disabled={busy}
                  placeholder="0.00"
                  className="money-tool-amount min-h-11 w-full disabled:opacity-50"
                />
                <span className="flex shrink-0 items-center gap-2 text-sm font-medium">
                  <TokenMark token="USDC" size={20} />
                  USDC
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <p className="money-tool-note tabular-nums">
                  {liveBalanceUsdc !== null ? formatBalance(liveBalanceUsdc) + " USDC in wallet" : "Wallet balance unavailable"}
                </p>
                {walletUsdc > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setFundAmount(walletUsdc.toFixed(2))}
                  >
                    Max
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Preset deposit amounts">
              {PRESET_AMOUNTS.map((amt) => (
                <Button
                  key={amt}
                  type="button"
                  size="sm"
                  variant={fundAmount === amt ? "secondary" : "outline"}
                  aria-pressed={fundAmount === amt}
                  aria-label={amt + " USDC"}
                  onClick={() => setFundAmount(amt)}
                  disabled={busy}
                  className="min-w-11 tabular-nums aria-pressed:border-field-border"
                >
                  ${amt}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <div className="space-y-1">
            <p className="money-tool-note">Returns the vault balance to your wallet after reserving network fees.</p>
            {walletAddress && vaultBal !== null && vaultUsdc <= 0.002 && (
              <p className="money-tool-note">Withdrawals require a vault balance above 0.002 USDC.</p>
            )}
          </div>
        )}

        <Button
          type="button"
          className="money-tool-primary whitespace-normal"
          disabled={busy || (Boolean(walletAddress) && !depositing && vaultUsdc <= 0.002)}
          onClick={
            !walletAddress
              ? openConnectModal
              : depositing
                ? () => void handleFund()
                : () => void handleWithdraw()
          }
        >
          {busy && <Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
          {!walletAddress
            ? "Connect wallet first"
            : depositing
              ? busy ? "Transferring…" : "Deposit to vault"
              : busy ? "Withdrawing…" : "Withdraw to wallet"}
        </Button>

        {statusMsg && (
          <div
            role={statusMsg.type === "error" ? "alert" : "status"}
            className={cn(
              "money-tool-empty flex flex-wrap items-center justify-between gap-x-3 text-sm",
              statusMsg.type === "success" ? "text-success" : statusMsg.type === "error" ? "text-danger" : "text-foreground",
            )}
          >
            <p>{statusMsg.text}</p>
            {statusMsg.link && (
              <a
                href={statusMsg.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 shrink-0 items-center gap-1 font-medium text-accent underline hover:no-underline"
              >
                Explorer <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            )}
          </div>
        )}
      </section>

      <div className="money-tool-section">
        <fieldset className="min-w-0 space-y-2.5">
          <legend className="money-tool-label">Auto-Pilot limit per transfer</legend>
          <div className="flex flex-wrap items-center gap-2">
            {LIMITS.map((limit) => (
              <Button
                key={limit}
                type="button"
                size="sm"
                variant={autoPilotMaxPerTx === limit ? "secondary" : "outline"}
                aria-pressed={autoPilotMaxPerTx === limit}
                onClick={() => setAutoPilotMaxPerTx(limit)}
                className="min-w-11 tabular-nums aria-pressed:border-field-border"
              >
                ${limit}
              </Button>
            ))}
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1">
              <span className="text-xs font-medium text-muted-foreground">$</span>
              <input
                type="number"
                min="0.01"
                step="any"
                value={autoPilotMaxPerTx}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0.01) {
                    setAutoPilotMaxPerTx(v);
                  }
                }}
                aria-label="Custom Auto-Pilot limit per transfer in USDC"
                className="w-20 bg-transparent font-mono text-xs font-semibold text-foreground tabular-nums focus:outline-none"
              />
              <span className="text-[11px] font-medium text-muted-foreground">USDC</span>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Choose a preset or enter any custom USDC limit per Auto-Pilot transaction.
          </p>
        </fieldset>
      </div>

      <ModularVaultCard isMainnet={isMainnet} onVaultUpdated={() => void refreshVault()} />
    </div>
  );
}
