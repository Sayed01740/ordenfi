"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, Loader2, Shield, Sparkles, Upload } from "lucide-react";
import type { SmartAccount } from "viem/account-abstraction";
import { Button } from "@/components/ui/button";
import { usePilotStore } from "@/store/pilot-store";
import { getStoredAgentVault, importAgentVaultKey } from "@/sdk/agent-autopilot";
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
import { shortenAddress } from "@/lib/utils";

export function ModularVaultCard({
  isMainnet,
  onVaultUpdated,
}: {
  isMainnet: boolean;
  onVaultUpdated?: () => void;
}) {
  const walletAddress = usePilotStore((s) => s.walletAddress);
  const modularReady = isModularConfigured(isMainnet);

  // EOA Vault Backup / Restore state
  const [showKey, setShowKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importKeyInput, setImportKeyInput] = useState("");
  const [eoaStatus, setEoaStatus] = useState<string | null>(null);

  // Circle Modular Passkey Smart Account state
  const [account, setAccount] = useState<SmartAccount | null>(null);
  const [modularBal, setModularBal] = useState<string | null>(null);
  const [username, setUsername] = useState("ordenfi-user");
  const [busy, setBusy] = useState(false);
  const [modularStatus, setModularStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [recoveryMnemonic, setRecoveryMnemonic] = useState<string | null>(null);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverInput, setRecoverInput] = useState("");
  const [sendTo, setSendTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");

  useEffect(() => {
    let active = true;
    setAccount(null);
    setModularBal(null);
    if (!modularReady) return;
    void (async () => {
      try {
        const cred = await loadModularCredential();
        if (!cred || !active) return;
        const acc = await restoreModularSmartAccount(isMainnet, cred);
        if (!active) return;
        setAccount(acc);
        const bal = await fetchModularUsdcBalance(isMainnet, acc.address);
        if (active) setModularBal(bal);
      } catch {
        // Ignore stale credential across domain/network switches
      }
    })();
    return () => {
      active = false;
    };
  }, [isMainnet, modularReady]);

  const storedVault = getStoredAgentVault(walletAddress);

  function copyEoaKey() {
    if (!storedVault?.privateKey) return;
    void navigator.clipboard.writeText(storedVault.privateKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
  }

  function handleImportEoa() {
    setEoaStatus(null);
    try {
      const imported = importAgentVaultKey(walletAddress, importKeyInput);
      setImportKeyInput("");
      setImportOpen(false);
      setEoaStatus(`Restored vault ${shortenAddress(imported.address)}.`);
      onVaultUpdated?.();
    } catch (e) {
      setEoaStatus(e instanceof Error ? e.message : "Invalid private key.");
    }
  }

  async function refreshModularBalance(acc: SmartAccount) {
    try {
      const bal = await fetchModularUsdcBalance(isMainnet, acc.address);
      setModularBal(bal);
    } catch {
      setModularBal(null);
    }
  }

  async function handleRegister() {
    setBusy(true);
    setModularStatus(null);
    try {
      const { account: acc } = await registerModularPasskey(isMainnet, username);
      setAccount(acc);
      await refreshModularBalance(acc);
      setModularStatus({ type: "ok", text: "Passkey registered. Smart Account ready." });
    } catch (e) {
      setModularStatus({ type: "err", text: e instanceof Error ? e.message : "Passkey registration failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin() {
    setBusy(true);
    setModularStatus(null);
    try {
      const { account: acc } = await loginModularPasskey(isMainnet);
      setAccount(acc);
      await refreshModularBalance(acc);
      setModularStatus({ type: "ok", text: "Signed in with Passkey." });
    } catch (e) {
      setModularStatus({ type: "err", text: e instanceof Error ? e.message : "Passkey login failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupRecovery() {
    if (!account) return;
    setBusy(true);
    setModularStatus(null);
    try {
      const { mnemonic } = await setupModularRecovery(isMainnet, account);
      setRecoveryMnemonic(mnemonic);
      setModularStatus({
        type: "ok",
        text: "Recovery phrase registered on-chain. Save these 12 words offline — shown once.",
      });
    } catch (e) {
      setModularStatus({ type: "err", text: e instanceof Error ? e.message : "Recovery setup failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleRecover() {
    setBusy(true);
    setModularStatus(null);
    try {
      const { account: acc } = await recoverModularAccount({
        isMainnet,
        mnemonic: recoverInput,
        username,
      });
      setAccount(acc);
      setRecoverInput("");
      setRecoverOpen(false);
      await refreshModularBalance(acc);
      setModularStatus({ type: "ok", text: "Account recovered with new Passkey!" });
    } catch (e) {
      setModularStatus({ type: "err", text: e instanceof Error ? e.message : "Recovery failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleModularSend() {
    if (!account) return;
    setBusy(true);
    setModularStatus(null);
    try {
      const res = await sendModularUsdc({
        isMainnet,
        account,
        to: sendTo,
        amount: sendAmount,
      });
      setSendAmount("");
      await refreshModularBalance(account);
      setModularStatus({
        type: "ok",
        text: `Sent gasless USDC! Tx: ${res.txHash.slice(0, 12)}…`,
      });
    } catch (e) {
      setModularStatus({ type: "err", text: e instanceof Error ? e.message : "Transfer failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await clearModularCredential();
    setAccount(null);
    setModularBal(null);
    setRecoveryMnemonic(null);
    setModularStatus(null);
  }

  return (
    <div className="space-y-4">
      {/* 1. EOA Agent Vault Key Backup & Restore */}
      <div className="money-tool-section space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <KeyRound aria-hidden="true" className="size-3.5 text-accent" />
            <span>Agent Vault Key Backup & Recovery</span>
          </div>
          <div className="flex items-center gap-1.5">
            {storedVault && (
              <Button type="button" size="sm" variant="outline" onClick={() => setShowKey((v) => !v)} className="h-7 px-2 text-[11px]">
                {showKey ? <EyeOff className="mr-1 size-3" /> : <Eye className="mr-1 size-3" />}
                {showKey ? "Hide Key" : "Backup Key"}
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => setImportOpen((v) => !v)} className="h-7 px-2 text-[11px]">
              <Upload className="mr-1 size-3" /> Restore Key
            </Button>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Back up your Agent Vault private key before clearing browser data so deposited USDC can always be restored.
        </p>

        {showKey && storedVault && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/5 px-2.5 py-2">
            <code className="truncate font-mono text-[11px] text-foreground">{storedVault.privateKey}</code>
            <Button type="button" size="sm" variant="ghost" onClick={copyEoaKey} className="h-7 shrink-0 px-2 text-[11px]">
              {copiedKey ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
            </Button>
          </div>
        )}

        {importOpen && (
          <div className="flex items-center gap-2">
            <input
              type="password"
              value={importKeyInput}
              onChange={(e) => setImportKeyInput(e.target.value)}
              placeholder="Paste 0x private key to restore…"
              className="h-8 flex-1 rounded-lg border border-border bg-muted/50 px-2.5 font-mono text-xs text-foreground focus:outline-none"
            />
            <Button type="button" size="sm" onClick={handleImportEoa} className="h-8 px-3 text-xs">
              Restore
            </Button>
          </div>
        )}

        {eoaStatus && <p className="text-[11px] text-accent">{eoaStatus}</p>}
      </div>

      {/* 2. Circle Modular Passkey Smart Account (ERC-4337 + ERC-6900) */}
      <div className="money-tool-section space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Sparkles aria-hidden="true" className="size-3.5 text-cyan-400" />
            <span>Circle Modular Smart Account (Passkey · {isMainnet ? "Arc Mainnet" : "Arc Testnet"})</span>
          </div>
        </div>

        {!modularReady ? (
          <p className="text-[11px] text-muted-foreground">
            Configure {isMainnet ? "NEXT_PUBLIC_LIVE_CLIENT_KEY" : "NEXT_PUBLIC_CLIENT_KEY"} to enable Passkey Smart Accounts.
          </p>
        ) : !account ? (
          <div className="space-y-2.5">
            <p className="text-[11px] text-muted-foreground">
              ERC-4337 / ERC-6900 Smart Account with WebAuthn Passkey login, Circle Gas Station sponsorship, and 12-word BIP-39 recovery.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Passkey label"
                className="h-8 w-36 rounded-lg border border-border bg-muted/50 px-2.5 text-xs text-foreground focus:outline-none"
              />
              <Button type="button" size="sm" disabled={busy} onClick={() => void handleRegister()} className="h-8 text-xs">
                {busy && <Loader2 className="mr-1.5 size-3 animate-spin" />}
                Create Passkey Vault
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void handleLogin()} className="h-8 text-xs">
                Sign in with Passkey
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRecoverOpen((v) => !v)} className="h-8 text-xs">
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
                  className="h-8 w-full rounded-lg border border-border bg-muted px-2.5 font-mono text-xs text-foreground focus:outline-none"
                />
                <Button type="button" size="sm" disabled={busy || !recoverInput.trim()} onClick={() => void handleRecover()} className="h-8 text-xs">
                  Execute Passkey Recovery
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
              <div>
                <span className="text-muted-foreground">Smart Account: </span>
                <code className="font-mono text-foreground">{shortenAddress(account.address)}</code>
              </div>
              <div className="font-mono font-semibold text-foreground tabular-nums">
                {modularBal !== null ? `${modularBal} USDC` : "Loading…"}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void handleSetupRecovery()} className="h-7 text-[11px]">
                <Shield className="mr-1 size-3 text-emerald-400" /> Setup 12-Word Recovery
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void handleSignOut()} className="h-7 text-[11px]">
                Disconnect Passkey
              </Button>
            </div>

            {recoveryMnemonic && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px]">
                <p className="font-semibold text-emerald-300">Save this 12-word recovery phrase offline (shown once):</p>
                <code className="mt-1 block break-words font-mono text-foreground">{recoveryMnemonic}</code>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={sendTo}
                onChange={(e) => setSendTo(e.target.value)}
                placeholder="Recipient 0x…"
                className="h-8 flex-1 min-w-36 rounded-lg border border-border bg-muted/50 px-2.5 font-mono text-xs text-foreground focus:outline-none"
              />
              <input
                type="number"
                min="0.01"
                step="any"
                value={sendAmount}
                onChange={(e) => setSendAmount(e.target.value)}
                placeholder="USDC"
                className="h-8 w-20 rounded-lg border border-border bg-muted/50 px-2 font-mono text-xs text-foreground focus:outline-none"
              />
              <Button type="button" size="sm" disabled={busy || !sendTo || !sendAmount} onClick={() => void handleModularSend()} className="h-8 text-xs">
                {busy && <Loader2 className="mr-1.5 size-3 animate-spin" />}
                Gasless Send
              </Button>
            </div>
          </div>
        )}

        {modularStatus && (
          <p className={`text-[11px] ${modularStatus.type === "err" ? "text-danger" : "text-emerald-300"}`}>
            {modularStatus.text}
          </p>
        )}
      </div>
    </div>
  );
}
