"use client";

import { reportError } from "@/lib/report-error";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleAlert, CircleDashed, Clock3, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { ChainMark } from "@/components/brand/chain-mark";
import { TokenMark } from "@/components/brand/token-mark";
import { TokenDropdownPortal } from "@/components/ui/token-dropdown";
import { useWallet } from "@/providers/wallet-provider";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { CHAINS } from "@/lib/chains";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import { cn } from "@/lib/utils";
import { formatErrorMessage } from "@/lib/format-error";
import { executeBridge } from "@/lib/client-actions";
import { getEvmBridgeChains, getCircleBridgeChains, getCctpDestinationChains, getCctpConfig } from "@/lib/cctp-chains";
import { isSuiAddress } from "@/blockchain/sui-cctp-service";
import { unverifiedTokenWarning } from "@/lib/token-safety";
import { fetchLifiTokensForChains, type LifiTokenOption } from "@/blockchain/lifi-service";
import { quoteCctpxBridge } from "@/blockchain/appkit-service";
import {
  bridgeStateToSteps,
  loadBridgeState,
  saveBridgeState,
  type BridgeState,
} from "@/lib/bridge-state";
import { quoteBridgeFee } from "@/lib/fees";
import { formatBalance } from "@/components/dapp/shared";
import { validateUsdcAmount } from "@/lib/payment-tools";
import { isValidTxHash } from "@/lib/tx-verify";
import type { ChainId, TransactionRecord } from "@/types";

type BridgeErrorWithState = Error & {
  bridgeState?: BridgeState;
  bridgeResult?: TransactionRecord["bridgeResult"];
};

type BridgeToken = "USDC" | "EURC" | "cirBTC" | "wETH";
const BRIDGE_TOKENS: BridgeToken[] = ["USDC", "EURC", "cirBTC", "wETH"];
type BridgeReview = {
  from: ChainId;
  to: ChainId;
  amount: string;
  token: string;
  toToken: string;
  speed: "FAST" | "SLOW";
  settlement: "fast-direct" | "auto-relayer";
  routeProvider: "circle" | "lifi";
  wallet: string;
  recipient?: string;
  mainnet: boolean;
  settlementLabel: string;
  feeLabel?: string;
};

const bridgeSelect = "money-tool-control money-tool-control--with-icon w-full appearance-none truncate font-medium";

function NetworkSelect({ label, name, value, opposite, chains, onChange, disabled }: {
  label: string;
  name: string;
  value: ChainId;
  opposite: ChainId;
  chains: ChainId[];
  onChange: (chain: ChainId) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div className="grid min-w-0 gap-2" ref={ref}>
      <span className="money-tool-label">{label}</span>
      <div className="relative">
        <button
          type="button"
          aria-label={name}
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          className={cn(bridgeSelect, "flex items-center justify-between gap-2 text-left")}
        >
          <span className="flex min-w-0 items-center gap-2">
            <ChainMark chain={value} compact size={19} />
            <span className="truncate">{CHAINS[value]?.label || value}</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>

        {open && (
          <div className="absolute left-0 top-full z-50 mt-1.5 max-h-60 w-full min-w-44 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-2xl">
            {chains.map((chain) => {
              const isOpposite = chain === opposite;
              return (
                <button
                  key={chain}
                  type="button"
                  disabled={isOpposite}
                  onClick={() => {
                    onChange(chain);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors",
                    chain === value
                      ? "bg-accent/15 text-accent font-semibold"
                      : "text-foreground hover:bg-muted",
                    isOpposite && "cursor-not-allowed opacity-40",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ChainMark chain={chain} compact size={18} />
                    <span className="truncate">{CHAINS[chain]?.label || chain}</span>
                  </span>
                  {chain === value && <Check className="size-3.5 shrink-0 text-accent" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function BridgeTokenSelect({
  ariaLabel,
  value,
  options,
  logoMap,
  disabled,
  onChange,
}: {
  ariaLabel: string;
  value: string;
  options: string[];
  logoMap?: Record<string, string>;
  disabled: boolean;
  onChange: (token: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative w-34 shrink-0">
      <button
        ref={btnRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(bridgeSelect, "flex items-center justify-between gap-1.5 text-left")}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <TokenMark token={value} logoURI={logoMap?.[value.toUpperCase()]} size={16} />
          <span className="truncate">{value}</span>
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      </button>

      <TokenDropdownPortal
        open={open}
        anchorEl={btnRef.current}
        value={value}
        tokens={options}
        logoMap={logoMap}
        align="right"
        onSelect={onChange}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

export function BridgePanelBody() {
  const { addTransaction, setActiveTx, setThinking, updateLiveOperation, isThinking, walletAddress, walletType, walletChainId, networkMode, liveBalanceUsdc } =
    usePilotStore(useShallow((state) => ({ addTransaction: state.addTransaction, setActiveTx: state.setActiveTx, setThinking: state.setThinking, updateLiveOperation: state.updateLiveOperation, isThinking: state.isThinking, walletAddress: state.walletAddress, walletType: state.walletType, walletChainId: state.walletChainId, networkMode: state.networkMode, liveBalanceUsdc: state.liveBalanceUsdc })));
  const { openConnectModal } = useWallet();
  const effectiveChainId =
    walletChainId === 5042 || walletChainId === 5042002
      ? walletChainId
      : networkMode === "mainnet"
        ? 5042
        : 5042002;
  const meta = getArcNetworkMeta(effectiveChainId);
  const isMainnet = meta.isMainnet;

  const CCTP_BRIDGE_CHAINS: ChainId[] = useMemo(() => {
    return walletType === "circle"
      ? getCircleBridgeChains(isMainnet)
      : getEvmBridgeChains(isMainnet);
  }, [walletType, isMainnet]);

  const DESTINATION_CHAINS: ChainId[] = useMemo(() => {
    return walletType === "circle"
      ? getCircleBridgeChains(isMainnet)
      : getCctpDestinationChains(isMainnet);
  }, [walletType, isMainnet]);

  const defaultFrom: ChainId = isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
  const defaultTo: ChainId = isMainnet ? "Base" : "Base_Sepolia";

  const [amount, setAmount] = useState("");
  const [bridgeToken, setBridgeToken] = useState<string>("USDC");
  const [lifiToToken, setLifiToToken] = useState<string>("USDC");
  const [lifiTokensByChain, setLifiTokensByChain] = useState<Record<number, LifiTokenOption[]>>({});
  const [transferSpeed, setTransferSpeed] = useState<"FAST" | "SLOW">("FAST");
  const [from, setFrom] = useState<ChainId>(defaultFrom);
  const [to, setTo] = useState<ChainId>(defaultTo);
  const [suiRecipient, setSuiRecipient] = useState("");
  const [bridgeMode, setBridgeMode] = useState<"fast-direct" | "auto-relayer" | "lifi">("auto-relayer");
  const isSuiDestination = to === "Sui" || to === "Sui_Testnet";
  const [busy, setBusy] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<BridgeReview | null>(null);
  const amountId = useId();
  const reviewId = useId();
  const settlementId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const [liveBridgeState, setLiveBridgeState] = useState<BridgeState | null>(null);
  const [lastTxId, setLastTxId] = useState<string | null>(null);
  const activeTxId = usePilotStore((s) => s.activeTxId);
  const activeTx = usePilotStore((s) => s.transactions.find((t) => t.type === "bridge" && t.id === (lastTxId || s.activeTxId)));
  const currentBridgeState = activeTx?.bridgeState ?? liveBridgeState;
  const supportsSettlementChoice =
    bridgeMode === "lifi" ||
    (bridgeToken === "USDC" &&
      (from === "Arc_Mainnet" || from === "Arc_Testnet" || to === "Arc_Mainnet" || to === "Arc_Testnet"));

  const fromChainIdNum = getCctpConfig(from)?.chainId;
  const toChainIdNum = getCctpConfig(to)?.chainId;

  useEffect(() => {
    if (bridgeMode !== "lifi") return;
    const ids = [fromChainIdNum, toChainIdNum].filter((n): n is number => typeof n === "number");
    if (ids.length === 0) return;
    let active = true;
    void fetchLifiTokensForChains(ids).then((map) => {
      if (active && Object.keys(map).length > 0) {
        setLifiTokensByChain((prev) => ({ ...prev, ...map }));
      }
    });
    return () => {
      active = false;
    };
  }, [bridgeMode, fromChainIdNum, toChainIdNum]);

  const fromLifiOptions = useMemo(() => {
    const list = fromChainIdNum ? lifiTokensByChain[fromChainIdNum] : undefined;
    if (!list?.length) return BRIDGE_TOKENS.map((s) => ({ symbol: s }));
    const seen = new Set<string>();
    return list.filter((t) => {
      const k = t.symbol.toUpperCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [fromChainIdNum, lifiTokensByChain]);

  const toLifiOptions = useMemo(() => {
    const list = toChainIdNum ? lifiTokensByChain[toChainIdNum] : undefined;
    if (!list?.length) return BRIDGE_TOKENS.map((s) => ({ symbol: s }));
    const seen = new Set<string>();
    return list.filter((t) => {
      const k = t.symbol.toUpperCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [toChainIdNum, lifiTokensByChain]);
  const tokenWarnings =
    bridgeMode === "lifi"
      ? ([[fromChainIdNum, bridgeToken], [toChainIdNum, lifiToToken]] as const)
          .map(([chainId, symbol]) =>
            chainId
              ? unverifiedTokenWarning(
                  chainId,
                  lifiTokensByChain[chainId]?.find((t) => t.symbol.toUpperCase() === symbol.toUpperCase()),
                )
              : null,
          )
          .filter((w): w is string => !!w)
      : [];
  const settlementLabel =
    bridgeMode === "lifi"
      ? "LI.FI Best Route"
      : supportsSettlementChoice && bridgeMode === "fast-direct"
        ? "Manual mint"
        : "Automatic mint";
  const fee = supportsSettlementChoice && bridgeMode !== "lifi" && Number(amount) > 0 && Number.isFinite(Number(amount)) ? quoteBridgeFee(amount, bridgeMode) : null;

  // Sync chains if active network flips between testnet and mainnet
  useEffect(() => {
    if (!CCTP_BRIDGE_CHAINS.includes(from)) {
      setFrom(CCTP_BRIDGE_CHAINS[0] ?? defaultFrom);
    }
    if (!DESTINATION_CHAINS.includes(to)) {
      const fallbackTo = DESTINATION_CHAINS[1] ?? defaultTo;
      setTo(fallbackTo);
    }
  }, [CCTP_BRIDGE_CHAINS, DESTINATION_CHAINS, from, to, defaultFrom, defaultTo]);

  useEffect(() => {
    if (isSuiDestination) {
      if (bridgeMode !== "fast-direct") setBridgeMode("fast-direct");
      if (bridgeToken !== "USDC") setBridgeToken("USDC");
    }
  }, [isSuiDestination, bridgeMode, bridgeToken]);

  // Restore progress of the last bridge from persisted state (Phase 10).
  useEffect(() => {
    const active = activeTxId;
    if (!active) return;
    const st = loadBridgeState(active);
    if (st && st.fromChain === from && st.toChain === to) {
      setLiveBridgeState(st);
      setLastTxId(active);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTxId]);

  function flipDirection() {
    if (isSuiDestination) return;
    setFrom(to);
    setTo(from);
    setError(null);
  }

  async function openReview() {
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (bridgeToken === "USDC") {
      try {
        validateUsdcAmount(amount);
      } catch (error) {
        setError(formatErrorMessage(error, "Enter a valid USDC amount."));
        return;
      }
    }
    if (from === to || !CCTP_BRIDGE_CHAINS.includes(from) || !DESTINATION_CHAINS.includes(to)) {
      setError("Choose two different supported networks.");
      return;
    }
    if (isSuiDestination && !isSuiAddress(suiRecipient)) {
      setError("Enter a valid 66-character Sui recipient address (0x...).");
      return;
    }
    setError(null);

    const resolvedRouteProvider = isSuiDestination ? "circle" : (bridgeMode === "lifi" ? "lifi" : "circle");
    let resolvedFeeLabel = fee?.headline;
    if (
      resolvedRouteProvider === "circle" &&
      (bridgeToken === "EURC" || bridgeToken === "cirBTC" || bridgeToken === "wETH")
    ) {
      setQuoting(true);
      try {
        const quoted = await quoteCctpxBridge({
          amount,
          token: bridgeToken,
          fromChain: from,
          toChain: to,
          transferSpeed,
        });
        resolvedFeeLabel = quoted.feeLabel;
      } catch (err) {
        reportError("quote", err);
        setError(formatErrorMessage(err, `Unable to quote ${bridgeToken} CCTPx route.`));
        return;
      } finally {
        setQuoting(false);
      }
    }

    setReview({
      from,
      to,
      amount,
      token: bridgeToken,
      toToken: bridgeMode === "lifi" ? lifiToToken : bridgeToken,
      speed: transferSpeed,
      settlement: isSuiDestination ? "fast-direct" : (bridgeMode === "lifi" ? "auto-relayer" : bridgeMode),
      routeProvider: resolvedRouteProvider,
      wallet: walletAddress,
      recipient: isSuiDestination ? suiRecipient.trim() : undefined,
      mainnet: isMainnet,
      settlementLabel: isSuiDestination ? "Manual mint (Sui wallet)" : settlementLabel,
      feeLabel: resolvedFeeLabel,
    });
  }

  async function run() {
    if (!review || submitting.current || usePilotStore.getState().isThinking) return;
    const { from, to, amount, token, toToken, speed, settlement, routeProvider, wallet } = review;
    if (wallet.toLowerCase() !== usePilotStore.getState().walletAddress?.toLowerCase() ||
      review.mainnet !== isMainnet || !CCTP_BRIDGE_CHAINS.includes(from) || !DESTINATION_CHAINS.includes(to)) {
      setReview(null);
      setError("Your wallet or network changed. Review the bridge again.");
      return;
    }
    submitting.current = true;
    setError(null);
    setBusy(true);
    setReview(null);

    const txId = `tx_${Date.now()}`;
    setThinking(true, { title: "Bridge", amount, token, tokenOut: toToken !== token ? toToken : undefined, txId });
    const initialSteps = [
      { name: "Approval", state: "pending" as const },
      { name: "Burn", state: "pending" as const },
      { name: "Attestation", state: "pending" as const },
      { name: "Destination Mint", state: "pending" as const },
    ];

    const bState: BridgeState = {
      txId,
      walletType: walletType === "circle" ? "circle" : "evm",
      walletAddress: wallet,
      fromChain: from,
      toChain: to,
      token,
      amount,
      state: "INIT",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    saveBridgeState(bState);
    setLiveBridgeState(bState);
    setLastTxId(txId);

    const placeholderTx = {
      id: txId,
      type: "bridge" as const,
      status: "pending" as const,
      amount,
      token,
      fromChain: from,
      toChain: to,
      steps: initialSteps,
      createdAt: new Date().toISOString(),
      message: `Bridging ${amount} ${token} from ${CHAINS[from].label} to ${CHAINS[to].label}`,
      executionMode: "live" as const,
      bridgeState: bState,
    };

    addTransaction(placeholderTx);
    setActiveTx(txId);

    try {
      const fromMeta = fromChainIdNum
        ? lifiTokensByChain[fromChainIdNum]?.find(
            (t) => t.symbol.toUpperCase() === token.toUpperCase(),
          )
        : undefined;
      const toMeta = toChainIdNum
        ? lifiTokensByChain[toChainIdNum]?.find(
            (t) => t.symbol.toUpperCase() === toToken.toUpperCase(),
          )
        : undefined;

      const transaction = await executeBridge({
        amount,
        fromChain: from,
        toChain: to,
        token,
        toToken,
        fromTokenAddress: fromMeta?.address,
        fromTokenDecimals: fromMeta?.decimals,
        toTokenAddress: toMeta?.address,
        toTokenDecimals: toMeta?.decimals,
        preferLive: true,
        bridgeMode: settlement,
        routeProvider,
        transferSpeed: speed,
        recipient: review.recipient,
        txId,
        onStatus: updateLiveOperation,
      });

      const finalState = transaction.bridgeState ?? loadBridgeState(txId);
      if (finalState) setLiveBridgeState(finalState);
      usePilotStore.getState().updateTransaction(txId, {
        status: transaction.status,
        feeUsd: transaction.feeUsd,
        retryable: transaction.retryable,
        txHash: transaction.txHash,
        explorerUrl: transaction.explorerUrl,
        steps: transaction.steps,
        message: transaction.message,
        bridgeResult: transaction.bridgeResult,
        bridgeState: finalState ?? undefined,
      });
    } catch (e: unknown) {
      reportError("bridge", e);
      const err = formatErrorMessage(e, "Bridge failed. Please check wallet activity and try again.");
      setError(err);
      const bridgeErr = e as BridgeErrorWithState | null;
      const partialState = bridgeErr?.bridgeState;
      if (partialState) setLiveBridgeState(partialState);
      usePilotStore.getState().updateTransaction(txId, {
        status: "error",
        message: err,
        retryable: true,
        bridgeResult: bridgeErr?.bridgeResult,
        bridgeState: (partialState ?? (loadBridgeState(txId) as BridgeState | null)) ?? undefined,
        steps: loadBridgeState(txId)
          ? bridgeStateToSteps(loadBridgeState(txId))
          : initialSteps.map((s) =>
              s.state === "pending" ? { ...s, state: "error" as const, message: err } : s,
            ),
      });
    } finally {
      submitting.current = false;
      setBusy(false);
      setThinking(false);
    }
  }

  return (
    <>
      <form aria-label="Bridge funds" className="money-tool-flow" noValidate onSubmit={event => { event.preventDefault(); void openReview(); }}>
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Network route</span>
          </div>
          <div className="money-tool-inset grid min-w-0 grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-end">
            <NetworkSelect label="Source" name="Source network" value={from} opposite={to} chains={CCTP_BRIDGE_CHAINS} disabled={busy}
              onChange={chain => { setFrom(chain); setError(null); }} />
            <div className="relative flex md:flex-col items-center justify-center my-1 md:my-0 md:pb-0.5">
              <div className="md:hidden absolute inset-x-0 h-px bg-white/[0.08]" />
              <button
                type="button"
                disabled={busy || isSuiDestination}
                onClick={flipDirection}
                className="relative z-10 size-10 rounded-xl border border-white/[0.14] bg-[var(--surface-raised)] hover:bg-[var(--surface-hover)] hover:border-accent/50 text-muted-foreground hover:text-accent flex items-center justify-center transition-all shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Reverse bridge direction"
              >
                <ArrowLeftRight className="size-4" aria-hidden="true" />
              </button>
            </div>
            <NetworkSelect label="Destination" name="Destination network" value={to} opposite={from} chains={DESTINATION_CHAINS} disabled={busy}
              onChange={chain => { setTo(chain); setError(null); }} />
          </div>
        </div>

        {isSuiDestination && (
          <label className="money-tool-inset grid gap-2">
            <span className="money-tool-label">Sui recipient address (32-byte 0x…)</span>
            <input
              type="text"
              aria-label="Sui recipient address"
              value={suiRecipient}
              disabled={busy}
              onChange={(e) => { setSuiRecipient(e.target.value); setError(null); }}
              placeholder="0x… (66 characters)"
              spellCheck={false}
              className="money-tool-control font-mono text-xs"
            />
            <span className="money-tool-note">
              Arc → Sui uses Circle CCTP V2 Manual Mint (connect a Sui wallet at destination mint).
            </span>
          </label>
        )}

        <div className="money-tool-inset grid gap-2">
          <label className="money-tool-label" htmlFor={amountId}>Amount</label>
          <div className="flex min-w-0 items-center gap-3">
            <input id={amountId} aria-label="Bridge amount" type="number" inputMode="decimal" min="0" step="any" placeholder="0.00"
              className="money-tool-amount flex-1 disabled:cursor-not-allowed disabled:opacity-50"
              value={amount} disabled={busy} onChange={event => { setAmount(event.target.value); setError(null); }} />
            <BridgeTokenSelect
              ariaLabel="Bridge token"
              value={bridgeToken}
              options={bridgeMode === "lifi" ? fromLifiOptions.map((t) => t.symbol) : BRIDGE_TOKENS}
              logoMap={
                bridgeMode === "lifi" && fromChainIdNum
                  ? Object.fromEntries(
                      (lifiTokensByChain[fromChainIdNum] || [])
                        .filter((t) => t.logoURI)
                        .map((t) => [t.symbol.toUpperCase(), t.logoURI!]),
                    )
                  : undefined
              }
              disabled={busy}
              onChange={(t) => {
                setBridgeToken(t);
                setError(null);
              }}
            />
          </div>
          {bridgeMode === "lifi" && (
            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-muted-foreground">Receive token on {CHAINS[to].label}</span>
              <BridgeTokenSelect
                ariaLabel="Destination token"
                value={lifiToToken}
                options={toLifiOptions.map((t) => t.symbol)}
                logoMap={
                  toChainIdNum
                    ? Object.fromEntries(
                        (lifiTokensByChain[toChainIdNum] || [])
                          .filter((t) => t.logoURI)
                          .map((t) => [t.symbol.toUpperCase(), t.logoURI!]),
                      )
                    : undefined
                }
                disabled={busy}
                onChange={(t) => {
                  setLifiToToken(t);
                  setError(null);
                }}
              />
            </div>
          )}
          {walletAddress && bridgeToken === "USDC" && (from === "Arc_Mainnet" || from === "Arc_Testnet") && (
            <div className="money-tool-note flex flex-wrap items-center gap-x-2 tabular-nums">
              <span>{liveBalanceUsdc !== null ? `${formatBalance(liveBalanceUsdc)} USDC available` : "Loading…"}</span>
              {liveBalanceUsdc !== null && Number(liveBalanceUsdc) > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    e.preventDefault();
                    const maxBridge = Math.max(0, Number(liveBalanceUsdc) - 0.01)
                      .toFixed(6)
                      .replace(/\.?0+$/, "");
                    setAmount(maxBridge);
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

        {supportsSettlementChoice && !isSuiDestination && (
          <fieldset disabled={busy} className="min-w-0">
            <legend className="money-tool-label mb-2">Settlement & Route</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {([
                { value: "fast-direct", title: "Manual mint", description: "Circle CCTP (0.00 fee)." },
                { value: "auto-relayer", title: "Automatic mint", description: "Circle relayer handles dest." },
                { value: "lifi", title: "LI.FI Route", description: "Cross-chain aggregator." },
              ] as const).map(option => (
                <label key={option.value} className="relative min-w-0 cursor-pointer">
                  <input type="radio" name={settlementId} value={option.value} checked={bridgeMode === option.value}
                    onChange={() => { setBridgeMode(option.value); setError(null); }} className="peer sr-only" />
                  <span className="block h-full rounded-lg border border-border bg-inset px-3 py-2.5 text-[13px] hover:bg-muted peer-checked:border-field-border peer-checked:bg-muted peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-50">
                    <span className="flex items-center justify-between gap-1.5 font-medium">
                      {option.title}
                      {bridgeMode === option.value && <Check className="size-3.5 text-accent" aria-hidden="true" />}
                    </span>
                    <span className="money-tool-note mt-1 block">{option.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {tokenWarnings.map((warning) => (
          <p key={warning} role="note" className="break-words rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-amber-200">{warning}</p>
        ))}

        {bridgeToken !== "USDC" && (
          <label className="flex flex-wrap items-center justify-between gap-2">
            <span className="money-tool-label">Transfer speed</span>
            <select className="money-tool-control max-w-full disabled:cursor-not-allowed disabled:opacity-50"
              value={transferSpeed} disabled={busy} onChange={event => { setTransferSpeed(event.target.value as "FAST" | "SLOW"); setError(null); }}>
              <option value="FAST">Fast</option>
              <option value="SLOW">Standard</option>
            </select>
          </label>
        )}

        <dl className="money-tool-section grid gap-2">
          <div className="money-tool-meta">
            <dt>Protocol</dt><dd>{bridgeMode === "lifi" && !isSuiDestination ? "LI.FI" : bridgeToken === "USDC" ? "Circle CCTP" : "Circle CCTPx"}</dd>
          </div>
          <div className="money-tool-meta">
            <dt>{supportsSettlementChoice ? "Indicative fees" : "Fees"}</dt>
            <dd>{fee?.headline ?? (supportsSettlementChoice ? "Enter an amount" : "Depend on the route")}</dd>
          </div>
        </dl>

        {error && <p role="alert" className="wrap-anywhere rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p>}

        <div className="grid gap-2">
          <Button type="submit" disabled={busy || quoting || isThinking} className="money-tool-primary">
            {busy ? "Bridge in progress…" : quoting ? "Quoting CCTPx route…" : walletAddress ? <>Review bridge <ArrowRight className="size-4" aria-hidden="true" /></> : <><Wallet className="size-4" aria-hidden="true" /> Connect wallet</>}
          </Button>
          <p className="money-tool-note text-center">Review your route before approving in your wallet.</p>
        </div>
      </form>

      {lastTxId && currentBridgeState && (
        <BridgeProgressStepper state={currentBridgeState} transaction={activeTx} busy={busy} />
      )}

      <ModalDialog open={Boolean(review)} onDismiss={() => setReview(null)} labelledBy={reviewId} initialFocusRef={heading}>
        {review && (
          <div className="money-tool-flow w-full max-w-md rounded-2xl border border-border bg-card p-5">
            <div>
              <h2 id={reviewId} ref={heading} tabIndex={-1} className="text-lg font-medium">Review bridge</h2>
              <p className="mt-2 flex flex-wrap items-center gap-x-2">
                <span className="money-tool-amount min-w-0 wrap-anywhere">{review.amount}</span>
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <TokenMark token={review.token} size={18} />
                  {review.token}
                </span>
              </p>
            </div>
            <dl className="money-tool-inset grid gap-2.5">
              {([["Source", review.from], ["Destination", review.to]] as const).map(([label, chain]) => (
                <div key={label} className="money-tool-meta">
                  <dt>{label}</dt>
                  <dd className="flex min-w-0 items-center justify-end gap-2"><ChainMark chain={chain} compact size={18} />{CHAINS[chain].label}</dd>
                </div>
              ))}
              <div className="money-tool-meta">
                <dt>{review.token === "USDC" ? "Settlement" : "Transfer speed"}</dt>
                <dd>{review.token === "USDC" ? review.settlementLabel : review.speed === "FAST" ? "Fast" : "Standard"}</dd>
              </div>
              {review.feeLabel && <div className="money-tool-meta"><dt>Indicative fees</dt><dd>{review.feeLabel}</dd></div>}
            </dl>
            <p className="money-tool-note">Check the final transaction and network fees in your wallet.</p>
            <div className="grid gap-2">
              <Button type="button" variant="ghost" onClick={() => setReview(null)}>Edit bridge</Button>
              <Button type="button" disabled={isThinking} onClick={() => void run()} className="money-tool-primary">Continue in wallet</Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </>
  );
}

function BridgeProgressStepper({ state, transaction, busy }: { state: BridgeState; transaction?: TransactionRecord; busy: boolean }) {
  const steps = transaction?.steps?.length ? transaction.steps : bridgeStateToSteps(state);
  const status = transaction?.status === "success" || state.state === "COMPLETED" ? "Completed"
    : transaction?.status === "error" || state.state === "FAILED" ? "Failed"
    : transaction?.status === "retryable" || state.state === "RECOVERABLE" ? "Needs review"
    : busy ? "In progress" : "Awaiting confirmation";

  return (
    <section aria-label="Bridge progress" className="money-tool-section mt-4 grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">Bridge progress</h4>
        <span role="status" className={cn("text-xs font-medium", status === "Completed" ? "text-success" : status === "Failed" ? "text-danger" : "text-muted-foreground")}>{status}</span>
      </div>
      <ol className="divide-y divide-[var(--rule-soft)]">
        {steps.map((step, index) => {
          const chain = /mint|destination|receive/i.test(step.name) ? state.toChain : state.fromChain;
          const Icon = step.state === "success" ? Check : step.state === "error" ? CircleAlert : step.state === "active" ? Clock3 : CircleDashed;
          const label = step.state === "success" ? "Confirmed" : step.state === "error" ? "Failed"
            : step.state === "active" ? "In progress" : step.state === "noop" ? "Skipped" : "Pending";
          return (
            <li key={`${step.name}-${index}`} className="flex min-h-9 min-w-0 items-center justify-between gap-2 py-1 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <Icon className={cn("size-4 shrink-0", step.state === "success" ? "text-success" : step.state === "error" ? "text-danger" : "text-muted-foreground")} aria-hidden="true" />
                <span className="wrap-anywhere">{step.name}<span className="sr-only">, {label}</span></span>
              </span>
              {step.txHash && isValidTxHash(step.txHash) && CHAINS[chain]?.explorer ? (
                <a href={`${CHAINS[chain].explorer}/tx/${step.txHash}`} target="_blank" rel="noreferrer"
                  aria-label={`View ${step.name} transaction in explorer`} className="flex min-h-8 shrink-0 items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent">
                  Explorer <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              ) : <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">{label}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
