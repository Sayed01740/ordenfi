"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { formatUnits, parseUnits } from "viem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AmountField,
  StepList,
  ResultBanner,
  ErrorNote,
  useArcBalance,
} from "@/components/dapp/shared";
import { ARC_TOKENS, getArcTokens, isAddress, type ArcToken } from "@/lib/dapp/tokens";
import { arcPublicClient } from "@/lib/dapp/erc20";
import { sendArcToken } from "@/lib/dapp/send";
import { usePilotStore } from "@/store/pilot-store";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import type { TransactionRecord, TxStep } from "@/types";

export function SendCard({ connected }: { connected: boolean }) {
  const addTransaction = usePilotStore((s) => s.addTransaction);
  const refreshBalances = usePilotStore((s) => s.refreshBalances);
  const walletChainId = usePilotStore((s) => s.walletChainId);
  const meta = getArcNetworkMeta(walletChainId);

  const tokenList: ArcToken[] = Object.values(getArcTokens(meta.isMainnet));
  const [token, setToken] = useState<ArcToken>(tokenList[0] || ARC_TOKENS.USDC);
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<TxStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TransactionRecord | null>(null);
  const [gasNote, setGasNote] = useState<string | null>(null);

  const bal = useArcBalance(token, meta.isMainnet);
  const recipientValid = recipient.trim() === "" || isAddress(recipient);

  async function handleMax() {
    setError(null);
    setGasNote(null);
    if (!token.native) {
      setAmount(bal.balance);
      return;
    }
    try {
      const balanceWei = parseUnits(bal.balance || "0", 18);
      const minFloorWei = parseUnits("0.002", 18);
      let gasPriceWei = 25_000_000_000n;
      try {
        const liveGasPrice = await arcPublicClient(meta.isMainnet).getGasPrice();
        if (liveGasPrice > 20_000_000_000n) gasPriceWei = liveGasPrice;
      } catch {
        // Keep 25 Gwei fallback
      }
      // 21,000 standard native transfer gas with 1.5x buffer, minimum 0.002 USDC reserve
      const estimatedReserveWei = (21_000n * gasPriceWei * 150n) / 100n;
      const reserveWei = estimatedReserveWei > minFloorWei ? estimatedReserveWei : minFloorWei;
      if (balanceWei <= reserveWei) {
        setAmount("0");
        setError(
          `Insufficient USDC to cover Arc network gas (~${formatUnits(reserveWei, 18).slice(0, 8)} USDC).`,
        );
        return;
      }
      // Truncate (never round up) to 6-decimal USDC precision
      const sendable6 = (balanceWei - reserveWei) / 10n ** 12n;
      const maxStr = formatUnits(sendable6, 6);
      const reserve6 = (reserveWei + 10n ** 12n - 1n) / 10n ** 12n;
      setAmount(maxStr);
      setGasNote(`Kept ~${formatUnits(reserve6, 6)} USDC reserved for Arc network gas.`);
    } catch {
      setAmount(bal.balance);
    }
  }

  async function onSend() {
    setBusy(true);
    setError(null);
    setResult(null);
    setSteps([]);
    try {
      const tx = await sendArcToken({
        token,
        recipient,
        amount,
        onStep: setSteps,
        walletChainId: walletChainId ?? undefined,
      });
      addTransaction(tx);
      setResult(tx);
      if (tx.status === "success") {
        setAmount("");
        setRecipient("");
      }
      refreshBalances();
      void bal.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed.");
    } finally {
      setBusy(false);
    }
  }

  const disabled =
    busy || !connected || !amount || Number(amount) <= 0 || !isAddress(recipient);

  return (
    <div className="space-y-2.5">
      <AmountField
        label="You send"
        amount={amount}
        onAmountChange={(v) => {
          setGasNote(null);
          setAmount(v);
        }}
        token={token}
        tokenOptions={tokenList}
        onTokenChange={(next) => {
          setGasNote(null);
          setToken(next);
        }}
        balance={connected ? bal.balance : undefined}
        onMax={connected ? () => void handleMax() : undefined}
      />
      {gasNote && (
        <p className="px-1 text-[11px] text-cyan-300/80">{gasNote}</p>
      )}

      <div>
        <label className="mb-1.5 block px-1 text-[12px] text-slate-500">Recipient address</label>
        <Input
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          placeholder="0x…"
          className="font-mono text-[13px]"
          spellCheck={false}
        />
        {!recipientValid && (
          <p className="mt-1 px-1 text-xs text-red-300">Not a valid 0x address.</p>
        )}
      </div>

      {busy && steps.length > 0 && <StepList steps={steps} />}
      {error && <ErrorNote message={error} />}
      {result && <ResultBanner record={result} />}

      <Button size="lg" className="mt-1 w-full" disabled={disabled} onClick={onSend}>
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Sending…
          </>
        ) : !connected ? (
          "Connect wallet to send"
        ) : !amount ? (
          "Enter an amount"
        ) : !isAddress(recipient) ? (
          "Enter recipient address"
        ) : (
          `Send ${amount} ${token.symbol}`
        )}
      </Button>
    </div>
  );
}
