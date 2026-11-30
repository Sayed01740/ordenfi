"use client";

import { useCallback, useEffect, useId, useState } from "react";
import {
  ArrowDownToLine,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
} from "lucide-react";
import type { SmartAccount } from "viem/account-abstraction";
import { parseEther } from "viem";
import { Button } from "@/components/ui/button";
import { TokenMark } from "@/components/brand/token-mark";
import { usePilotStore } from "@/store/pilot-store";
import { useWallet } from "@/providers/wallet-provider";
import {
  clearModularCredential,
  fetchModularUsdcBalance,
  isModularConfigured,
  loadModularCredential,
  loginModularPasskey,
  recoverModularAccount,
  registerModularPasskey,
  restoreModularSmartAccount,
  sendModularUsdc,
  setupModularRecovery,
} from "@/sdk/modular-vault";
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

  const modularReady = isModularConfigured(isMainnet);

  const [account, setAccount] = useState<SmartAccount | null>(null);
  const [vaultBal, setVaultBal] = useState<string | null>(null);
  const [username, setUsername] = useState("ordenfi-user");
  const [fundAmount, setFundAmount] = useState("2");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error" | "info";
    text: string;
    link?: string;
  } | null>(null);
  const [recoveryMnemonic, setRecoveryMnemonic] = useState<string | null>(null);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverInput, setRecoverInput] = useState("");
  const [sendTo, setSendTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");

  const refreshBalance = useCallback(
    async (acc: SmartAccount | null) => {
      if (!acc) {
        setVaultBal(null);
        return;
      }
      setRefreshing(true);
      try {
        const bal = await fetchModularUsdcBalance(isMainnet, acc.address);
        setVaultBal(bal);
      } catch {
        setVaultBal(null);
      } finally {
        setRefreshing(false);
      }
    },
    [isMainnet],
  );

  useEffect(() => {
    let active = true;
    setAccount(null);
    setVaultBal(null);
    if (!modularReady) return;
    void (async () => {
      try {
        const cred = await loadModularCredential();
        if (!cred || !active) return;
        const acc = await restoreModularSmartAccount(isMainnet, cred);
        if (!active) return;
        setAccount(acc);
        await refreshBalance(acc);
      } catch {
        // Ignore stale credential across domain/network changes
      }
    })();
    return () => {
      active = false;
    };
  }, [isMainnet, modularReady, refreshBalance]);

  async function handleRegister() {
    setBusy(true);
    setStatusMsg({ type: "info", text: "Approve the Passkey prompt in your browser…" });
    try {
      const { account: acc } = await registerModularPasskey(isMainnet, username);
      setAccount(acc);
      await refreshBalance(acc);
      setStatusMsg({ type: "success", text: "Circle Modular Smart Account created." });
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Passkey registration failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin() {
    setBusy(true);
    setStatusMsg({ type: "info", text: "Select your Passkey to unlock your Smart Account…" });
    try {
      const { account: acc } = await loginModularPasskey(isMainnet);
      setAccount(acc);
      await refreshBalance(acc);
      setStatusMsg({ type: "success", text: "Signed in to Circle Modular Smart Account." });
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Passkey sign-in failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeposit() {
    if (!account) return;
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    const n = Number(fundAmount);
    if (!Number.isFinite(n) || n <= 0) {
      setStatusMsg({ type: "error", text: "Enter a valid USDC amount." });
      return;
    }
    setBusy(true);
    setStatusMsg({ type: "info", text: "Confirm the deposit in your connected wallet…" });
    try {
      const provider = await getInjectedProvider();
      const targetChainId = isMainnet ? 5042 : 5042002;
      await switchToArcNetwork(provider, targetChainId);
      const wei = parseEther(fundAmount);
      const txHash = (await provider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: walletAddress,
            to: account.address,
            value: `0x${wei.toString(16)}`,
          },
        ],
      })) as string;
      const link = explorerTxUrl(txHash, targetChainId);
      addTransaction({
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: fundAmount,
        token: "USDC",
        fromChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        toChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        recipient: account.address,
        recipientLabel: "Circle Modular Smart Account",
        txHash,
        explorerUrl: link,
        createdAt: new Date().toISOString(),
        message: `Deposited ${fundAmount} USDC to Circle Modular Smart Account`,
        executionMode: "live",
        steps: [{ name: "Deposit to Smart Account", state: "success", txHash }],
      });
      setStatusMsg({
        type: "success",
        text: `Deposited ${fundAmount} USDC to your Smart Account.`,
        link,
      });
      await refreshBalance(account);
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Deposit failed or cancelled.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupRecovery() {
    if (!account) return;
    setBusy(true);
    setStatusMsg({ type: "info", text: "Registering BIP-39 recovery key on-chain…" });
    try {
      const { mnemonic } = await setupModularRecovery(isMainnet, account);
      setRecoveryMnemonic(mnemonic);
      setStatusMsg({
        type: "success",
        text: "12-word recovery registered on-chain. Save it offline — shown once.",
      });
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Recovery setup failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecover() {
    setBusy(true);
    setStatusMsg({ type: "info", text: "Recovering Smart Account with a new Passkey…" });
    try {
      const { account: acc } = await recoverModularAccount({
        isMainnet,
        mnemonic: recoverInput,
        username,
      });
      setAccount(acc);
      setRecoverInput("");
      setRecoverOpen(false);
      await refreshBalance(acc);
      setStatusMsg({ type: "success", text: "Smart Account recovered with new Passkey!" });
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Recovery failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleModularSend() {
    if (!account) return;
    setBusy(true);
    setStatusMsg({ type: "info", text: "Approve Passkey to send gasless USDC…" });
    try {
      const res = await sendModularUsdc({
        isMainnet,
        account,
        to: sendTo,
        amount: sendAmount,
      });
      addTransaction({
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: sendAmount,
        token: "USDC",
        fromChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        toChain: isMainnet ? "Arc_Mainnet" : "Arc_Testnet",
        recipient: sendTo,
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        createdAt: new Date().toISOString(),
        message: `Gasless sent ${sendAmount} USDC via Circle Modular Vault`,
        executionMode: "live",
        steps: [{ name: "Circle Gas Station UserOp", state: "success", txHash: res.txHash }],
      });
      setSendAmount("");
      await refreshBalance(account);
      setStatusMsg({
        type: "success",
        text: `Sent ${sendAmount} USDC (gasless)!`,
        link: res.explorerUrl,
      });
    } catch (e) {
      setStatusMsg({
        type: "error",
        text: e instanceof Error ? e.message : "Gasless send failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await clearModularCredential();
    setAccount(null);
    setVaultBal(null);
    setRecoveryMnemonic(null);
    setStatusMsg(null);
  }

  async function copyAddress() {
    if (!account?.address) return;
    try {
      await navigator.clipboard.writeText(account.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  const walletUsdc = liveBalanceUsdc !== null ? Number(liveBalanceUsdc) : 0;

  return (
    <div className="money-tool-flow">
      <section className="money-tool-inset space-y-3" aria-label="Circle Modular Vault">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="money-tool-label flex items-center gap-1.5">
              <Sparkles aria-hidden="true" className="size-3.5 text-cyan-400" />
              <span>Circle Modular Smart Account</span>
            </p>
            {account ? (
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="money-tool-amount wrap-anywhere">
                  {vaultBal !== null ? formatBalance(vaultBal) : "0"}
                </span>
                <span className="text-sm font-medium">USDC</span>
              </p>
            ) : (
              <p className="money-tool-empty">
                {modularReady
                  ? "Create or sign in with a Passkey to activate your ERC-4337 / ERC-6900 Smart Account."
                  : `Configure ${isMainnet ? "NEXT_PUBLIC_LIVE_CLIENT_KEY" : "NEXT_PUBLIC_CLIENT_KEY"} to enable Circle Modular Wallets.`}
              </p>
            )}
          </div>
          {account && (
            <button
              type="button"
              onClick={() => void refreshBalance(account)}
              disabled={refreshing}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-field-border hover:text-foreground disabled:opacity-45"
              aria-label="Refresh Modular Vault balance"
            >
              <RefreshCw
                aria-hidden="true"
                className={cn("size-4", refreshing && "motion-safe:animate-spin")}
              />
            </button>
          )}
        </div>

        {account ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
            <button
              type="button"
              onClick={() => void copyAddress()}
              className="inline-flex min-h-8 items-center gap-1.5 font-mono text-foreground hover:text-accent"
              aria-label="Copy Smart Account address"
            >
              <span>{shortenAddress(account.address)}</span>
              {copied ? (
                <Check aria-hidden="true" className="size-3.5 text-success" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5 text-muted-foreground" />
              )}
            </button>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                {isMainnet ? "Arc Mainnet" : "Arc Testnet"}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="text-[11px] text-muted-foreground underline hover:text-foreground"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : modularReady ? (
          <div className="space-y-2.5 border-t border-border pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Passkey label"
                className="h-9 w-36 rounded-lg border border-border bg-muted/50 px-2.5 text-xs text-foreground focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleRegister()}
                className="h-9 text-xs"
              >
                {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Create Passkey Vault
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleLogin()}
                className="h-9 text-xs"
              >
                Sign in with Passkey
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setRecoverOpen((v) => !v)}
                className="h-9 text-xs"
              >
                Recover
              </Button>
            </div>

            {recoverOpen && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-2.5">
                <input
                  type="text"
                  value={recoverInput}
                  onChange={(e) => setRecoverInput(e.target.value)}
                  placeholder="Enter 12-word BIP-39 recovery phrase…"
                  className="h-9 w-full rounded-lg border border-border bg-muted px-2.5 font-mono text-xs text-foreground focus:outline-none"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !recoverInput.trim()}
                  onClick={() => void handleRecover()}
                  className="h-8 text-xs"
                >
                  Execute Passkey Recovery
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {account && (
        <>
          <section className="money-tool-section space-y-3" aria-label="Deposit to Modular Vault">
            <div className="money-tool-inset space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={amountId} className="money-tool-label">
                  Deposit from wallet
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

            <Button
              type="button"
              className="money-tool-primary whitespace-normal"
              disabled={busy}
              onClick={() => void handleDeposit()}
            >
              {busy && <Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
              <ArrowDownToLine aria-hidden="true" className="size-4" />
              <span>{walletAddress ? "Deposit to Smart Account" : "Connect wallet to deposit"}</span>
            </Button>
          </section>

          <section className="money-tool-section space-y-2.5" aria-label="Gasless Send & BIP-39 Recovery">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="money-tool-label">Gasless USDC Transfer (Circle Gas Station)</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleSetupRecovery()}
                className="h-7 text-[11px]"
              >
                <Shield className="mr-1 size-3 text-emerald-400" /> Setup 12-Word Recovery
              </Button>
            </div>

            {recoveryMnemonic && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px]">
                <p className="font-semibold text-emerald-300">
                  Save this 12-word recovery phrase offline (shown once):
                </p>
                <code className="mt-1 block break-words font-mono text-foreground">
                  {recoveryMnemonic}
                </code>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={sendTo}
                onChange={(e) => setSendTo(e.target.value)}
                placeholder="Recipient 0x…"
                className="h-9 flex-1 min-w-40 rounded-lg border border-border bg-muted/50 px-2.5 font-mono text-xs text-foreground focus:outline-none"
              />
              <input
                type="number"
                min="0.01"
                step="any"
                value={sendAmount}
                onChange={(e) => setSendAmount(e.target.value)}
                placeholder="USDC"
                className="h-9 w-24 rounded-lg border border-border bg-muted/50 px-2 font-mono text-xs text-foreground focus:outline-none"
              />
              <Button
                type="button"
                size="sm"
                disabled={busy || !sendTo || !sendAmount}
                onClick={() => void handleModularSend()}
                className="h-9 text-xs"
              >
                {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                Gasless Send
              </Button>
            </div>
          </section>
        </>
      )}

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
            Choose a preset or enter any custom USDC limit per Auto-Pilot transaction.
          </p>
        </fieldset>
      </div>
    </div>
  );
}
