"use client";

import { useCallback, useEffect, useId, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { parseEther, type Address } from "viem";
import { Button } from "@/components/ui/button";
import { TokenMark } from "@/components/brand/token-mark";
import { usePilotStore } from "@/store/pilot-store";
import { useWallet } from "@/providers/wallet-provider";
import {
  fetchAgentVaultBalance,
  fundAgentVault,
  getOrCreateAgentVault,
  getStoredAgentVault,
  importAgentVaultKey,
  withdrawAgentVault,
} from "@/sdk/agent-autopilot";
import {
  fetchCircleVaultStatus,
  initCircleVault,
  withdrawCircleVault,
} from "@/sdk/circle-autopilot";
import { getInjectedProvider, switchToArcNetwork } from "@/sdk/wallet-adapter";
import { explorerTxUrl } from "@/lib/arc-chain";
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
  const setAutoPilotEnabled = usePilotStore((s) => s.setAutoPilotEnabled);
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

  const [mode, setMode] = useState<"loading" | "circle" | "local">("loading");
  const [vaultAddress, setVaultAddress] = useState<Address | null>(null);
  const [vaultBal, setVaultBal] = useState<string | null>(null);
  const [fundAmount, setFundAmount] = useState("2");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error" | "info";
    text: string;
    link?: string;
  } | null>(null);

  // Local Agent Vault optional backup/restore
  const [backupOpen, setBackupOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [importInput, setImportInput] = useState("");

  const loadVault = useCallback(async () => {
    setRefreshing(true);
    try {
      const circle = await fetchCircleVaultStatus(walletAddress, isMainnet);
      if (circle.configured) {
        setMode("circle");
        if (circle.address) {
          setVaultAddress(circle.address);
          setVaultBal(circle.balanceUsdc ?? "0");
        } else if (walletAddress) {
          const created = await initCircleVault(walletAddress, isMainnet);
          setVaultAddress(created.address);
          setVaultBal(created.balanceUsdc);
        } else {
          setVaultAddress(null);
          setVaultBal(null);
        }
        return;
      }

      // Fallback to 1-click Local Agent Vault when Circle Entity Secret is not yet configured
      setMode("local");
      const local = getStoredAgentVault(walletAddress) || getOrCreateAgentVault(walletAddress);
      setVaultAddress(local.address);
      const bal = await fetchAgentVaultBalance(local.address, isMainnet);
      setVaultBal(bal);
    } catch (err) {
      setMode("local");
      const local = getStoredAgentVault(walletAddress);
      if (local) {
        setVaultAddress(local.address);
        try {
          setVaultBal(await fetchAgentVaultBalance(local.address, isMainnet));
        } catch {
          setVaultBal(null);
        }
      }
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Could not load Auto-Pilot Vault.",
      });
    } finally {
      setRefreshing(false);
    }
  }, [walletAddress, isMainnet]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  async function handleDeposit() {
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    const n = Number(fundAmount);
    if (!Number.isFinite(n) || n <= 0) {
      setStatusMsg({ type: "error", text: "Enter a valid positive USDC amount." });
      return;
    }

    setBusy(true);
    setStatusMsg(null);
    try {
      let targetAddr = vaultAddress;
      if (mode === "circle" && !targetAddr) {
        const created = await initCircleVault(walletAddress, isMainnet);
        targetAddr = created.address;
        setVaultAddress(created.address);
      }

      let txHash: string;
      let explorerUrl: string;
      if (mode === "circle" && targetAddr) {
        const provider = await getInjectedProvider();
        const targetChainId = isMainnet ? 5042 : 5042002;
        await switchToArcNetwork(provider, targetChainId);
        const wei = parseEther(fundAmount.trim());
        txHash = (await provider.request({
          method: "eth_sendTransaction",
          params: [
            {
              from: walletAddress,
              to: targetAddr,
              value: `0x${wei.toString(16)}`,
            },
          ],
        })) as string;
        explorerUrl = explorerTxUrl(txHash, targetChainId);
      } else {
        const res = await fundAgentVault(walletAddress, fundAmount.trim(), isMainnet);
        txHash = res.txHash;
        explorerUrl = res.explorerUrl;
      }

      addTransaction({
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: fundAmount.trim(),
        token: "USDC",
        fromChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        toChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        recipient: targetAddr || undefined,
        recipientLabel: mode === "circle" ? "Circle Auto-Pilot Vault" : "Kona Agent Vault",
        txHash,
        explorerUrl,
        createdAt: new Date().toISOString(),
        message: `Deposited ${fundAmount.trim()} USDC to Auto-Pilot Vault`,
        executionMode: "live",
        steps: [{ name: "Fund Auto-Pilot Vault", state: "success", txHash }],
      });

      setAutoPilotEnabled(true);
      setStatusMsg({
        type: "success",
        text: `Deposited ${fundAmount.trim()} USDC. Auto-Pilot is active!`,
        link: explorerUrl,
      });
      await loadVault();
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Deposit failed or cancelled.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdraw() {
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res =
        mode === "circle"
          ? await withdrawCircleVault({ ownerAddress: walletAddress, isMainnet })
          : await withdrawAgentVault(walletAddress, isMainnet);
      const withdrawnAmount = "amountSent" in res ? res.amountSent : res.amount;

      addTransaction({
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: withdrawnAmount,
        token: "USDC",
        fromChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        toChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        recipient: walletAddress,
        recipientLabel: "Main Wallet",
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        createdAt: new Date().toISOString(),
        message: `Withdrew ${withdrawnAmount} USDC from Auto-Pilot Vault`,
        executionMode: "live",
        steps: [{ name: "Withdraw Auto-Pilot Vault", state: "success", txHash: res.txHash }],
      });

      setStatusMsg({
        type: "success",
        text: `Withdrew ${formatBalance(withdrawnAmount)} USDC back to your main wallet.`,
        link: res.explorerUrl,
      });
      await loadVault();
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
    if (!vaultAddress) return;
    try {
      await navigator.clipboard.writeText(vaultAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  function handleImportLocalKey() {
    setStatusMsg(null);
    try {
      const imported = importAgentVaultKey(walletAddress, importInput);
      setImportInput("");
      setVaultAddress(imported.address);
      setStatusMsg({
        type: "success",
        text: `Restored local vault ${shortenAddress(imported.address)}.`,
      });
      void loadVault();
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Invalid private key.",
      });
    }
  }

  const walletUsdc = liveBalanceUsdc !== null ? Number(liveBalanceUsdc) : 0;
  const localVault = mode === "local" ? getStoredAgentVault(walletAddress) : null;

  return (
    <div className="money-tool-flow">
      <section className="money-tool-inset space-y-3" aria-label="Auto-Pilot Vault">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="money-tool-label flex items-center gap-1.5">
              <Sparkles aria-hidden="true" className="size-3.5 text-cyan-400" />
              <span>
                {mode === "circle" ? "Circle Auto-Pilot Vault" : "Auto-Pilot Agent Vault"}
              </span>
              {mode === "circle" && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  Auto-Recovery
                </span>
              )}
            </p>
            {vaultAddress ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="money-tool-amount wrap-anywhere">
                  {vaultBal !== null ? formatBalance(vaultBal) : "0"}
                </span>
                <span className="text-sm font-medium">USDC</span>
              </p>
            ) : (
              <p className="money-tool-empty">
                {walletAddress
                  ? "Initializing your zero-popup Auto-Pilot Vault…"
                  : "Connect your main wallet to activate 1-click Auto-Pilot."}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={autoPilotEnabled ? "secondary" : "outline"}
              onClick={() => setAutoPilotEnabled(!autoPilotEnabled)}
              className={cn(
                "h-9 text-xs",
                autoPilotEnabled && "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
              )}
            >
              {autoPilotEnabled ? "Auto-Pilot ON" : "Auto-Pilot OFF"}
            </Button>
            {vaultAddress && (
              <button
                type="button"
                onClick={() => void loadVault()}
                disabled={refreshing}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-field-border hover:text-foreground disabled:opacity-45"
                aria-label="Refresh Auto-Pilot Vault balance"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={cn("size-4", refreshing && "motion-safe:animate-spin")}
                />
              </button>
            )}
          </div>
        </div>

        {vaultAddress ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
            <button
              type="button"
              onClick={() => void copyAddress()}
              className="inline-flex min-h-8 items-center gap-1.5 font-mono text-foreground hover:text-accent"
              aria-label="Copy Auto-Pilot Vault address"
            >
              <span>{shortenAddress(vaultAddress)}</span>
              {copied ? (
                <Check aria-hidden="true" className="size-3.5 text-success" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5 text-muted-foreground" />
              )}
            </button>
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground">
                {isMainnet ? "Arc Mainnet" : "Arc Testnet"}
              </span>
              {mode === "circle" ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                  <ShieldCheck className="size-3.5" /> Linked to Main Wallet
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setBackupOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline hover:text-foreground"
                >
                  <KeyRound className="size-3" /> Backup / Restore
                </button>
              )}
            </div>
          </div>
        ) : !walletAddress ? (
          <div className="border-t border-border pt-2.5">
            <Button type="button" size="sm" onClick={openConnectModal} className="h-9 text-xs">
              <Wallet className="mr-1.5 size-3.5" /> Connect Wallet
            </Button>
          </div>
        ) : null}

        {mode === "local" && (
          <p className="text-[11px] text-muted-foreground">
            Running on 1-click Local Agent Vault. Add{" "}
            <code className="font-mono text-foreground">CIRCLE_ENTITY_SECRET</code> to{" "}
            <code className="font-mono text-foreground">.env.local</code> for Circle server-managed cross-device auto-recovery.
          </p>
        )}

        {backupOpen && mode === "local" && localVault && (
          <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">Local Vault Private Key</span>
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="text-accent underline"
              >
                {showKey ? "Hide" : "Reveal"}
              </button>
            </div>
            {showKey && (
              <code className="block break-all rounded bg-muted p-2 font-mono text-[11px] text-foreground">
                {localVault.privateKey}
              </code>
            )}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="password"
                value={importInput}
                onChange={(e) => setImportInput(e.target.value)}
                placeholder="Paste 0x private key to restore…"
                className="h-8 flex-1 rounded-lg border border-border bg-muted px-2.5 font-mono text-xs text-foreground focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!importInput.trim()}
                onClick={handleImportLocalKey}
                className="h-8 text-xs"
              >
                Restore
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="money-tool-section space-y-3" aria-label="Deposit to Auto-Pilot Vault">
        <div className="money-tool-inset space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor={amountId} className="money-tool-label">
              Fund Auto-Pilot from main wallet
            </label>
            {walletAddress && liveBalanceUsdc !== null && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setFundAmount(
                    Math.max(0, walletUsdc - 0.005)
                      .toFixed(6)
                      .replace(/\.?0+$/, "") || "0",
                  )
                }
                className="text-xs text-muted-foreground hover:text-accent"
              >
                Max {formatBalance(liveBalanceUsdc)}
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-3">
            <input
              id={amountId}
              type="number"
              min="0.01"
              step="any"
              inputMode="decimal"
              value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)}
              disabled={busy}
              placeholder="0.00"
              className="money-tool-input text-[28px]"
            />
            <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium">
              <TokenMark token="USDC" size={18} />
              <span>USDC</span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_AMOUNTS.map((amt) => (
            <Button
              key={amt}
              type="button"
              size="sm"
              variant={fundAmount === amt ? "secondary" : "outline"}
              onClick={() => setFundAmount(amt)}
              disabled={busy}
              className="min-w-11 tabular-nums"
            >
              ${amt}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="money-tool-primary flex-1 whitespace-normal"
            disabled={busy}
            onClick={() => void handleDeposit()}
          >
            {busy && <Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
            <ArrowDownToLine aria-hidden="true" className="size-4" />
            <span>{walletAddress ? "Deposit & Activate Auto-Pilot" : "Connect Wallet to Deposit"}</span>
          </Button>
          {vaultAddress && Number(vaultBal || 0) > 0.005 && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void handleWithdraw()}
              className="h-11 px-4 text-xs"
            >
              <ArrowUpFromLine aria-hidden="true" className="mr-1.5 size-4" />
              Withdraw All
            </Button>
          )}
        </div>
      </section>

      {statusMsg && (
        <div
          role={statusMsg.type === "error" ? "alert" : "status"}
          className={cn(
            "money-tool-empty flex flex-wrap items-center justify-between gap-x-3 text-sm",
            statusMsg.type === "success"
              ? "text-success"
              : statusMsg.type === "error"
                ? "text-danger"
                : "text-foreground",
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
            Kona executes swaps, sends, and bridges within this limit automatically with zero wallet popups.
          </p>
        </fieldset>
      </div>
    </div>
  );
}
