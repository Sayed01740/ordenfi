"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, ArrowLeftRight, Check, ChevronDown, Clock, Loader2, Pause, Play, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import {
  isSwapOrderReady,
  loadSwapOrders,
  saveSwapOrders,
  type SwapAutomationOrder,
} from "@/lib/swap-automation";
import { encodeFunctionData, formatUnits, maxUint256, parseUnits, type Address } from "viem";
import {
  fetchLifiQuote,
  fetchLifiTokensForChains,
  runLifiBridgeOrSwapFlow,
  type LifiTokenOption,
} from "@/blockchain/lifi-service";
import { PENDING_FINALITY_MESSAGE, UnconfirmedSubmissionError, confirmArcTransaction, sendFundsTransaction } from "@/lib/dapp/arc-confirmation";
import { fetchKyberQuote, runKyberSwapFlow } from "@/blockchain/kyberswap-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { TokenMark } from "@/components/brand/token-mark";
import { TokenDropdownPortal } from "@/components/ui/token-dropdown";
import { usePilotStore } from "@/store/pilot-store";
import { useWallet } from "@/providers/wallet-provider";
import { executeSwap } from "@/lib/client-actions";
import { getArcDexSwapQuote } from "@/blockchain/production-swap";
import { explorerTxUrl, getArcNetworkMeta } from "@/lib/arc-chain";
import { isLookalikeToken, unverifiedTokenWarning } from "@/lib/token-safety";
import { arcPublicClient, readAllowance } from "@/lib/dapp/erc20";
import { getToken, getArcTokens } from "@/lib/dapp/tokens";
import { useArcBalance, formatBalance } from "@/components/dapp/shared";
import { ARC_PERMIT2_CONTRACT, buildArcPermit2TypedData } from "@/blockchain/uniswap-permit2";
import { ARC_MIN_BASE_FEE_WEI, enforceArcMinBaseFee } from "@/blockchain/uniswap-permit2-preflight";
import { buildSafeApproveTxParams } from "@/blockchain/tx-preflight";
import {
  getApprovalPolicyMode,
  resolveApprovalAmount,
  setApprovalPolicyMode,
  type ApprovalPolicyMode,
} from "@/blockchain/approval-policy";
import { uid } from "@/lib/utils";
import { formatErrorMessage } from "@/lib/format-error";
import type { AssistantSwapPlan } from "@/lib/assistant-plan";
import { quoteHasExpired } from "@/lib/assistant-tools";
import { useAssistantWorkspace } from "@/components/workspace/assistant-workspace-context";
import {
  SWAP_HANDOFF_EVENT,
  clearSwapHandoff,
  consumeSwapHandoff,
  type SwapHandoff,
} from "@/lib/swap-handoff";
import {
  ARC_SWAP_TOKENS,
  ERC20_APPROVE_ABI,
  SLIPPAGE_PRESETS,
  formatSwapRate,
  getVerifiedMainnetProvider,
  isRecord,
  minimumReceived,
  parseSlippageBps,
  prettyAmount,
  type ArcSwapToken,
  type PendingApprovalTransaction,
  type PreparedMainnetTransaction,
  type SwapFlowStep,
  type SwapQuote,
} from "./swap-helpers";
import {
  SwapPendingApprovalCard,
  SwapPreparedTxCard,
  SwapQuoteSummaryCard,
} from "./swap-quote-cards";

function TokenPicker({
  token,
  tokens,
  logoMap,
  categoryMap,
  disabled,
  onChange,
  onImportAddress,
}: {
  token: string;
  tokens: string[];
  logoMap?: Record<string, string>;
  categoryMap?: Record<string, "stablecoin" | "stock" | "crypto">;
  disabled?: boolean;
  onChange: (t: string) => void;
  onImportAddress?: (address: string) => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="relative inline-block">
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#1d2125] hover:bg-[#252a2f] hover:border-white/[0.25] px-3.5 py-1.5 text-xs font-semibold text-white transition-all cursor-pointer shadow-sm disabled:opacity-50"
      >
        <TokenMark token={token} logoURI={logoMap?.[token.toUpperCase()]} size={18} />
        <span>{token}</span>
        <ChevronDown className="size-3.5 text-muted-foreground ml-0.5" />
      </button>

      <TokenDropdownPortal
        open={open}
        anchorEl={btnRef.current}
        value={token}
        tokens={tokens}
        logoMap={logoMap}
        categoryMap={categoryMap}
        align="left"
        onSelect={onChange}
        onImportAddress={onImportAddress}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

function SlippagePicker({
  slippage,
  disabled,
  onChange,
}: {
  slippage: string;
  disabled?: boolean;
  onChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-white transition-colors cursor-pointer py-1 max-md:min-h-10"
      >
        <span>Slippage</span>
        <span className="font-semibold text-white">{slippage}%</span>
        <ChevronDown className="size-3 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute left-0 bottom-full z-50 mb-2 w-48 rounded-xl border border-white/[0.12] bg-[#1d2125] p-2.5 shadow-2xl backdrop-blur-md space-y-2">
          <div className="text-[11px] font-medium text-muted-foreground">Slippage Tolerance</div>
          <div className="grid grid-cols-4 gap-1">
            {["0.5", "1", "2", "3"].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  onChange(val);
                  setOpen(false);
                }}
                className={`py-1 rounded-md text-[11px] font-mono text-center transition-colors ${
                  slippage === val
                    ? "bg-accent text-accent-foreground font-semibold"
                    : "bg-white/[0.04] text-muted-foreground hover:text-white hover:bg-white/[0.08]"
                }`}
              >
                {val}%
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ProductionSwapPanel({ initialPlan, onDraftSubmitted }: {
  initialPlan?: AssistantSwapPlan;
  onDraftSubmitted?: () => void;
} = {}) {
  const { openConnectModal } = useWallet();
  const { addTransaction, setActiveTx, setThinking, updateLiveOperation, walletAddress, walletChainId, networkMode, liveBalanceUsdc, autoPilotMaxPerTx, autoPilotEnabled } = usePilotStore();
  const effectiveChainId = initialPlan
    ? initialPlan.chain === "Arc_Mainnet" ? 5042 : 5042002
    : walletChainId === 5042 || walletChainId === 5042002
      ? walletChainId
      : networkMode === "mainnet"
        ? 5042
        : 5042002;
  const meta = getArcNetworkMeta(effectiveChainId);

  const [swapEngine, setSwapEngine] = useState<"auto" | "native" | "lifi" | "kyberswap">("auto");
  const [orderMode, setOrderMode] = useState<"instant" | "dca" | "limit">("instant");
  const [dcaIntervalHours, setDcaIntervalHours] = useState<number>(24);
  const [dcaMaxRuns, setDcaMaxRuns] = useState<string>("5");
  const [limitTargetRate, setLimitTargetRate] = useState<string>("");
  const [orders, setOrders] = useState<SwapAutomationOrder[]>([]);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  useEffect(() => {
    setOrders(loadSwapOrders(walletAddress));
  }, [walletAddress]);

  // Scheduled runs become due while the page sits open.
  const [, setOrderClock] = useState(0);
  useEffect(() => {
    if (!orders.length) return;
    const timer = window.setInterval(() => setOrderClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [orders.length]);

  const updateOrders = (next: SwapAutomationOrder[]) => {
    setOrders(next);
    saveSwapOrders(walletAddress, next);
  };

  /** A confirmed run advances the order; an unconfirmed one pauses it so it cannot run twice. */
  const settlePendingOrder = (confirmed: boolean) => {
    if (!pendingOrderId) return;
    const ord = orders.find((o) => o.id === pendingOrderId);
    setPendingOrderId(null);
    // The user may have edited the form after loading the order: that swap is not the order.
    if (!ord || ord.tokenIn !== tokenIn || ord.tokenOut !== tokenOut || ord.amount !== amount) return;
    if (!confirmed) {
      updateOrders(orders.map((o) => (o.id === ord.id ? { ...o, status: "paused" } : o)));
      return;
    }
    const nextRuns = ord.runsCompleted + 1;
    const done = ord.kind === "limit" || (ord.maxRuns ? nextRuns >= ord.maxRuns : false);
    updateOrders(
      orders.map((o) =>
        o.id === ord.id
          ? {
              ...o,
              runsCompleted: nextRuns,
              lastTriggeredAt: new Date().toISOString(),
              status: done ? "completed" : o.status,
              nextRunAt:
                !done && o.kind === "dca" && o.intervalHours
                  ? new Date(Date.now() + o.intervalHours * 3600_000).toISOString()
                  : o.nextRunAt,
            }
          : o,
      ),
    );
  };
  /** Empty the form so a swap the wallet may have sent is not repeated by reflex. */
  const clearMaybeSentSwap = () => {
    settlePendingOrder(false);
    setPrepared(null);
    setQuote(null);
    setAmount("");
  };
  const [listedTokens, setListedTokens] = useState<LifiTokenOption[]>([]);
  const [importedTokens, setImportedTokens] = useState<Array<LifiTokenOption & { chainId: number }>>([]);
  // A token pasted by address wins over a listed one that shares its symbol.
  const lifiTokens = useMemo(() => {
    const imported = importedTokens.filter((t) => t.chainId === effectiveChainId);
    const symbols = new Set(imported.map((t) => t.symbol.toUpperCase()));
    return [...imported, ...listedTokens.filter((t) => !symbols.has(t.symbol.toUpperCase()))];
  }, [importedTokens, listedTokens, effectiveChainId]);
  const [tokenIn, setTokenIn] = useState<string>(initialPlan?.tokenIn ?? "USDC");
  const [tokenOut, setTokenOut] = useState<string>(initialPlan?.tokenOut ?? "EURC");
  const [amount, setAmount] = useState(initialPlan?.amount ?? "");
  const setActiveSwapDraft = usePilotStore((s) => s.setActiveSwapDraft);

  useEffect(() => {
    if (!meta.isMainnet && swapEngine !== "lifi") return;
    let active = true;
    void fetchLifiTokensForChains([effectiveChainId]).then((map) => {
      const list = map[effectiveChainId];
      if (active && list?.length) {
        setListedTokens(list);
      }
    });
    return () => {
      active = false;
    };
  }, [meta.isMainnet, swapEngine, effectiveChainId]);

  const activeTokens = useMemo(() => getArcTokens(meta.isMainnet), [meta.isMainnet]);

  const lifiLogoMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of lifiTokens) {
      if (t.logoURI) map[t.symbol.toUpperCase()] = t.logoURI;
    }
    for (const tok of Object.values(activeTokens)) {
      if (tok.logoURI) map[tok.symbol.toUpperCase()] = tok.logoURI;
    }
    return map;
  }, [activeTokens, lifiTokens]);

  const availableSwapTokens = useMemo(() => {
    if (!meta.isMainnet && swapEngine !== "lifi") {
      return ARC_SWAP_TOKENS as string[];
    }
    const seen = new Set<string>();
    const out: string[] = [];
    for (const base of ARC_SWAP_TOKENS) {
      seen.add(base.toUpperCase());
      out.push(base);
    }
    for (const tok of Object.values(activeTokens)) {
      const k = tok.symbol.toUpperCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(tok.symbol);
    }
    for (const t of lifiTokens) {
      const k = t.symbol.toUpperCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t.symbol);
    }
    return out;
  }, [meta.isMainnet, swapEngine, activeTokens, lifiTokens]);

  useEffect(() => {
    setActiveSwapDraft({ amount, tokenIn, tokenOut });
  }, [amount, tokenIn, tokenOut, setActiveSwapDraft]);
  useEffect(() => () => setActiveSwapDraft(null), [setActiveSwapDraft]);
  const [slippage, setSlippage] = useState("1");
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [expiredQuote, setExpiredQuote] = useState<SwapQuote | null>(null);
  const [prepared, setPrepared] = useState<PreparedMainnetTransaction | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalTransaction | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [swapBusy, setSwapBusy] = useState(false);
  const [needsTokenApproval, setNeedsTokenApproval] = useState(false);
  const [approvalMode, setApprovalMode] = useState<"exact" | "unlimited">("exact");
  const [policyMode, setPolicyMode] = useState<ApprovalPolicyMode>("capped");

  useEffect(() => {
    setPolicyMode(getApprovalPolicyMode());
  }, []);
  const [flowStep, setFlowStep] = useState<SwapFlowStep>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (swapBusy && notice) updateLiveOperation(notice);
  }, [swapBusy, notice, updateLiveOperation]);
  const { setQuoteExpired } = useAssistantWorkspace() ?? {};
  const quoteExpired = quote !== null && expiredQuote === quote;
  const resolveBalanceToken = (sym: string): import("@/lib/dapp/tokens").ArcToken | null => {
    const known = activeTokens[sym as ArcSwapToken];
    if (known) return known;
    const lifi = lifiTokens.find((t) => t.symbol.toUpperCase() === sym.toUpperCase());
    if (lifi) {
      return {
        symbol: lifi.symbol,
        name: lifi.name || lifi.symbol,
        address: lifi.address,
        decimals: lifi.decimals,
        accent: "#22d3ee",
      };
    }
    return null;
  };
  const resolvedInToken = useMemo(
    () => resolveBalanceToken(tokenIn),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tokenIn, activeTokens, lifiTokens],
  );
  const resolvedOutToken = useMemo(
    () => resolveBalanceToken(tokenOut),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tokenOut, activeTokens, lifiTokens],
  );
  const tokenWarnings = [resolvedInToken, resolvedOutToken]
    .map((t) =>
      t &&
      unverifiedTokenWarning(
        effectiveChainId,
        lifiTokens.find((l) => l.address.toLowerCase() === t.address.toLowerCase()) ?? t,
      ),
    )
    .filter((w): w is string => !!w);
  const inBal = useArcBalance(resolvedInToken, meta.isMainnet);
  const outBal = useArcBalance(resolvedOutToken, meta.isMainnet);
  const displayBalance =
    tokenIn === "USDC" && Number(inBal.balance) === 0 && liveBalanceUsdc
      ? liveBalanceUsdc
      : inBal.balance;

  useEffect(() => {
    const expiresAt = quote?.quoteSessionExpiresAt;
    if (!quote || !Number.isSafeInteger(expiresAt) || expiresAt === undefined) return;
    const checkDeadline = () => {
      if (quoteHasExpired(expiresAt, Date.now())) setExpiredQuote(quote);
    };
    checkDeadline();
    const timer = window.setTimeout(checkDeadline, Math.max(0, Math.min(2_147_483_647, expiresAt * 1000 - Date.now())));
    document.addEventListener("visibilitychange", checkDeadline);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkDeadline);
    };
  }, [quote]);

  useEffect(() => {
    setQuoteExpired?.(quoteExpired && !swapBusy && !quoteBusy);
    return () => setQuoteExpired?.(false);
  }, [quoteExpired, swapBusy, quoteBusy, setQuoteExpired]);

  useEffect(() => {
    setQuote(null);
    setExpiredQuote(null);
    setPrepared(null);
    setPendingApproval(null);
    setNeedsTokenApproval(false);
    setFlowStep("idle");
    setError(null);
    setNotice(null);
  }, [walletAddress, walletChainId, meta.isMainnet]);

  // Chat Agent handoff: pre-fill tokens/amount and fetch a live quote automatically.
  const [autoQuote, setAutoQuote] = useState(false);

  useEffect(() => {
    const SYMBOLS: Record<string, ArcSwapToken> = { USDC: "USDC", EURC: "EURC", CIRBTC: "cirBTC" };
    const apply = (req: SwapHandoff) => {
      const nextIn = SYMBOLS[req.tokenIn.toUpperCase()];
      const nextOut = SYMBOLS[req.tokenOut.toUpperCase()];
      if (nextIn) setTokenIn(nextIn);
      if (nextOut) setTokenOut(nextOut);
      if (req.amount) setAmount(req.amount);
      setQuote(null);
      setPrepared(null);
      setPendingApproval(null);
      setError(null);
      setNotice("Swap prepared by the AI Agent. Review the live quote, then press the swap button to approve & sign.");
      if (req.autoQuote !== false) setAutoQuote(true);
    };
    const pending = consumeSwapHandoff();
    if (pending) apply(pending);
    const onHandoff = (e: Event) => {
      clearSwapHandoff();
      apply((e as CustomEvent<SwapHandoff>).detail);
    };
    window.addEventListener(SWAP_HANDOFF_EVENT, onHandoff);
    return () => window.removeEventListener(SWAP_HANDOFF_EVENT, onHandoff);
  }, []);


  const slippageBps = useMemo(() => {
    try {
      return parseSlippageBps(slippage);
    } catch {
      return null;
    }
  }, [slippage]);

  const canQuote = useMemo(() => {
    const n = Number(amount);
    return !!walletAddress && tokenIn !== tokenOut && Number.isFinite(n) && n > 0 && slippageBps !== null;
  }, [amount, tokenIn, tokenOut, walletAddress, slippageBps]);

  function updateSlippage(value: string) {
    setSlippage(value);
    setQuote(null);
    setPrepared(null);
    setPendingApproval(null);
    setError(null);
    setNotice(null);
  }

  async function importCustomToken(rawAddress: string, targetSide: "in" | "out") {
    const addr = rawAddress.trim() as Address;
    const existing = [...lifiTokens, ...listedTokens].find((t) => t.address.toLowerCase() === addr.toLowerCase());
    let sym = existing?.symbol;
    let imported: LifiTokenOption | undefined = existing;
    if (!existing) {
      const client = arcPublicClient(meta.isMainnet);
      const erc20MetaAbi = [
        { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
        { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
        { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
      ] as const;
      const [onchainSym, onchainName, onchainDec] = await Promise.all([
        client.readContract({ address: addr, abi: erc20MetaAbi, functionName: "symbol" }),
        client.readContract({ address: addr, abi: erc20MetaAbi, functionName: "name" }).catch(() => ""),
        client.readContract({ address: addr, abi: erc20MetaAbi, functionName: "decimals" }),
      ]);
      sym = String(onchainSym || "").trim();
      const dec = Number(onchainDec);
      if (!sym || !Number.isInteger(dec) || dec < 0 || dec > 18) {
        throw new Error("Address is not a valid ERC-20 token on Arc.");
      }
      imported = { address: addr, symbol: sym, name: String(onchainName || sym), decimals: dec };
    }
    if (!sym || !imported) return;
    if (isLookalikeToken(effectiveChainId, { symbol: sym, address: addr })) {
      throw new Error(`This token calls itself ${sym} but is not the official ${sym} on Arc.`);
    }
    const next = { ...imported, chainId: effectiveChainId };
    setImportedTokens((prev) => [
      next,
      ...prev.filter((t) => t.chainId !== effectiveChainId || t.symbol.toUpperCase() !== next.symbol.toUpperCase()),
    ]);
    if (targetSide === "in") {
      if (sym === tokenOut) setTokenOut(tokenIn);
      setTokenIn(sym);
    } else {
      if (sym === tokenIn) setTokenIn(tokenOut);
      setTokenOut(sym);
    }
    setQuote(null);
    setPrepared(null);
    setError(null);
    setNotice(`Loaded ${sym} (${addr.slice(0, 6)}…${addr.slice(-4)})`);
  }

  function flip() {
    setTokenIn(tokenOut);
    setTokenOut(tokenIn);
    setQuote(null);
    setPrepared(null);
    setPendingApproval(null);
    setError(null);
    setNotice(null);
  }

  async function fetchMainnetQuotePayload(accountAddress: string): Promise<SwapQuote> {
    const inMeta = resolveBalanceToken(tokenIn);
    const outMeta = resolveBalanceToken(tokenOut);
    const response = await fetch("/api/uniswap/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        address: accountAddress,
        amount,
        tokenIn,
        tokenOut,
        ...(inMeta ? { tokenInAddress: inMeta.address, tokenInDecimals: inMeta.decimals } : {}),
        ...(outMeta ? { tokenOutAddress: outMeta.address, tokenOutDecimals: outMeta.decimals } : {}),
        chainId: 5042,
        slippageBps,
      }),
      cache: "no-store",
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(data) || data.ok !== true || typeof data.quoteSession !== "string") {
      const message = isRecord(data) && typeof data.detail === "string"
        ? data.detail
        : isRecord(data) && typeof data.error === "string"
          ? data.error
          : "Unable to obtain an Arc Mainnet quote.";
      throw new Error(message);
    }
    return {
      amountOut: String(data.amountOut || ""),
      minimumAmountOut: String(data.minimumAmountOut || ""),
      route: String(data.routing || "Uniswap"),
      network: "mainnet",
      quoteSession: data.quoteSession,
      quoteSessionExpiresAt: typeof data.quoteSessionExpiresAt === "number" ? data.quoteSessionExpiresAt : undefined,
      permitData: isRecord(data.permitData) ? data.permitData : null,
      estimatedGasUsd: typeof data.estimatedGasUsd === "string" ? data.estimatedGasUsd : null,
    };
  }

  async function checkPermit2Allowance(accountAddress: string): Promise<boolean> {
    if (!meta.isMainnet || tokenIn === "USDC") return false;
    try {
      const tokenMeta = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
      const requiredUnits = parseUnits(amount.trim(), tokenMeta.decimals);
      const current = await readAllowance(
        tokenMeta.address,
        accountAddress as Address,
        ARC_PERMIT2_CONTRACT as Address,
        true,
      );
      return current < requiredUnits;
    } catch {
      return false;
    }
  }

  async function getQuote() {
    if (quoteBusy || swapBusy) return;
    if (!walletAddress) {
      setError("Connect your wallet before requesting a swap quote.");
      return;
    }
    if (tokenIn === tokenOut) {
      setError("Choose two different tokens.");
      return;
    }
    const n = Number(amount);
    if (!amount || !Number.isFinite(n) || n <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    if (slippageBps === null) {
      setError("Slippage must be between 0.1% and 5%.");
      return;
    }

    setQuoteBusy(true);
    setError(null);
    setNotice(null);
    setPrepared(null);
    setPendingApproval(null);
    setQuote(null);
    try {
      if (swapEngine === "auto") {
        setNeedsTokenApproval(false);
        if (meta.isMainnet) {
          const inTok = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
          const outTok = resolveBalanceToken(tokenOut) || getToken(tokenOut, true);
          const amountInUnits = parseUnits(amount.trim(), inTok.decimals).toString();
          const inMeta = resolveBalanceToken(tokenIn) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenIn.toUpperCase());
          const outMeta = resolveBalanceToken(tokenOut) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenOut.toUpperCase());

          const [lifiRes, uniRes, kyberRes] = await Promise.allSettled([
            fetchLifiQuote({
              fromChain: "Arc_Mainnet",
              toChain: "Arc_Mainnet",
              fromToken: tokenIn,
              toToken: tokenOut,
              fromTokenAddress: inMeta?.address,
              fromTokenDecimals: inMeta?.decimals,
              toTokenAddress: outMeta?.address,
              toTokenDecimals: outMeta?.decimals,
              amount,
              fromAddress: walletAddress,
              slippage: slippageBps / 10_000,
            }),
            fetchKyberQuote({
              tokenInAddress: inTok.address,
              tokenOutAddress: outTok.address,
              amountInBaseUnits: amountInUnits,
              includedSources: "unitflow-v3",
            }),
            fetchKyberQuote({
              tokenInAddress: inTok.address,
              tokenOutAddress: outTok.address,
              amountInBaseUnits: amountInUnits,
            }),
          ]);

          type Candidate = {
            engine: "lifi" | "native" | "kyberswap";
            outNum: number;
            outUsd: number;
            score: number;
            quote: SwapQuote;
          };
          const candidates: Candidate[] = [];
          const isStableOut = /^(USDC|EURC|USDT|USDE|DAI|PYUSD)$/i.test(tokenOut);

          if (lifiRes.status === "fulfilled" && lifiRes.value.estimate?.toAmount) {
            const lq = lifiRes.value;
            const outDec = outMeta?.decimals ?? lq.action?.toToken?.decimals ?? 6;
            const outStr = formatUnits(BigInt(lq.estimate!.toAmount!), outDec);
            const outNum = Number(outStr);
            const outUsd = Number((lq.estimate as { toAmountUSD?: string } | undefined)?.toAmountUSD || 0);
            const gasUsd = Number(lq.estimate?.gasCosts?.[0]?.amountUSD || 0.02);
            if (Number.isFinite(outNum) && outNum > 0) {
              candidates.push({
                engine: "lifi",
                outNum,
                outUsd: Number.isFinite(outUsd) ? outUsd : 0,
                score: isStableOut && Number.isFinite(gasUsd) ? outNum - gasUsd : outNum,
                quote: {
                  amountOut: outStr,
                  minimumAmountOut: lq.estimate?.toAmountMin ? formatUnits(BigInt(lq.estimate.toAmountMin), outDec) : undefined,
                  route: `Auto → LI.FI (${lq.toolDetails?.name || lq.tool || "Aggregator"})`,
                  network: "mainnet",
                  resolvedEngine: "lifi",
                },
              });
            }
          }

          if (uniRes.status === "fulfilled" && uniRes.value.routeSummary?.amountOut) {
            const uq = uniRes.value;
            const rawOut = BigInt(uq.routeSummary.amountOut || "0");
            const minOut = (rawOut * BigInt(10_000 - slippageBps)) / 10_000n;
            const outStr = formatUnits(rawOut, outTok.decimals);
            const outNum = Number(outStr);
            const outUsd = Number(uq.routeSummary.amountOutUsd || 0);
            const gasUsd = Number(uq.routeSummary.gasUsd || 0.02);
            if (Number.isFinite(outNum) && outNum > 0) {
              candidates.push({
                engine: "native",
                outNum,
                outUsd: Number.isFinite(outUsd) ? outUsd : 0,
                score: isStableOut && Number.isFinite(gasUsd) ? outNum - gasUsd : outNum,
                quote: {
                  amountOut: outStr,
                  minimumAmountOut: formatUnits(minOut, outTok.decimals),
                  route: "Auto → Uniswap V3 (OrdenFiRouterV3)",
                  network: "mainnet",
                  estimatedGasUsd: uq.routeSummary.gasUsd || null,
                  resolvedEngine: "native",
                },
              });
            }
          }

          if (kyberRes.status === "fulfilled" && kyberRes.value.routeSummary?.amountOut) {
            const kq = kyberRes.value;
            const rawOut = BigInt(kq.routeSummary.amountOut || "0");
            const minOut = (rawOut * BigInt(10_000 - slippageBps)) / 10_000n;
            const outStr = formatUnits(rawOut, outTok.decimals);
            const outNum = Number(outStr);
            const outUsd = Number(kq.routeSummary.amountOutUsd || 0);
            const gasUsd = Number(kq.routeSummary.gasUsd || 0.02);
            const dexName = kq.routeSummary.route?.[0]?.[0]?.exchange || "Aggregator";
            if (Number.isFinite(outNum) && outNum > 0) {
              candidates.push({
                engine: "kyberswap",
                outNum,
                outUsd: Number.isFinite(outUsd) ? outUsd : 0,
                score: isStableOut && Number.isFinite(gasUsd) ? outNum - gasUsd : outNum,
                quote: {
                  amountOut: outStr,
                  minimumAmountOut: formatUnits(minOut, outTok.decimals),
                  route: `Auto → KyberSwap (${dexName})`,
                  network: "mainnet",
                  estimatedGasUsd: kq.routeSummary.gasUsd || null,
                  resolvedEngine: "kyberswap",
                },
              });
            }
          }

          if (candidates.length > 0) {
            candidates.sort((a, b) => b.score - a.score);
            const best = candidates[0];
            const runnerUp = candidates[1];
            const savingsPct = runnerUp && runnerUp.outNum > 0 ? ((best.outNum - runnerUp.outNum) / runnerUp.outNum) * 100 : 0;
            const inNum = Number(amount);
            const isUsdIn = /^(USDC|USDT|USDE|DAI|PYUSD)$/i.test(tokenIn);
            const isUsdOut = /^(USDC|USDT|USDE|DAI|PYUSD)$/i.test(tokenOut);
            let impactPct: number | null = null;
            if (isUsdIn && Number.isFinite(inNum) && inNum > 0) {
              if (best.outUsd > 0 && best.outUsd < inNum) {
                impactPct = ((inNum - best.outUsd) / inNum) * 100;
              } else if (isUsdOut && best.outNum < inNum) {
                impactPct = ((inNum - best.outNum) / inNum) * 100;
              }
            }
            const comparedQuotes = candidates.map((c, idx) => ({
              engine: c.engine,
              label: c.engine === "native" ? "Uniswap V3" : c.engine === "kyberswap" ? "KyberSwap" : "LI.FI",
              amountOut: c.quote.amountOut || "0",
              gasUsd: c.quote.estimatedGasUsd ?? null,
              isBest: idx === 0,
            }));
            setQuote({
              ...best.quote,
              bestRateBadge: savingsPct >= 0.01 ? `Best rate · Save +${savingsPct.toFixed(2)}%` : "Best rate",
              comparedQuotes,
              priceImpactPct: impactPct,
            });
            return;
          }
          throw new Error("No live Auto-Router quote available for this pair right now.");
        } else {
          const [lifiRes, nativeRes] = await Promise.allSettled([
            fetchLifiQuote({
              fromChain: "Arc_Testnet",
              toChain: "Arc_Testnet",
              fromToken: tokenIn,
              toToken: tokenOut,
              amount,
              fromAddress: walletAddress,
              slippage: slippageBps / 10_000,
            }),
            getArcDexSwapQuote({ amount, tokenIn, tokenOut, chain: "Arc_Testnet", slippageBps }),
          ]);
          const bestTestnet: Array<{ engine: "lifi" | "native"; outNum: number; quote: SwapQuote }> = [];
          if (lifiRes.status === "fulfilled" && lifiRes.value.estimate?.toAmount) {
            const lq = lifiRes.value;
            const outDec = lq.action?.toToken?.decimals ?? 6;
            const outStr = formatUnits(BigInt(lq.estimate!.toAmount!), outDec);
            bestTestnet.push({
              engine: "lifi",
              outNum: Number(outStr),
              quote: {
                amountOut: outStr,
                minimumAmountOut: lq.estimate?.toAmountMin ? formatUnits(BigInt(lq.estimate.toAmountMin), outDec) : undefined,
                route: `Auto → LI.FI (${lq.toolDetails?.name || lq.tool || "Aggregator"})`,
                network: "testnet",
                resolvedEngine: "lifi",
              },
            });
          }
          if (nativeRes.status === "fulfilled") {
            bestTestnet.push({
              engine: "native",
              outNum: Number(nativeRes.value.amountOut),
              quote: {
                amountOut: nativeRes.value.amountOut,
                minimumAmountOut: nativeRes.value.minimumAmountOut,
                route: `Auto → ${nativeRes.value.route}`,
                network: "testnet",
                resolvedEngine: "native",
              },
            });
          }
          if (bestTestnet.length > 0) {
            bestTestnet.sort((a, b) => b.outNum - a.outNum);
            const best = bestTestnet[0];
            const runnerUp = bestTestnet[1];
            const savingsPct = runnerUp && runnerUp.outNum > 0 ? ((best.outNum - runnerUp.outNum) / runnerUp.outNum) * 100 : 0;
            setQuote({
              ...best.quote,
              bestRateBadge: savingsPct >= 0.01 ? `Best rate · Save +${savingsPct.toFixed(2)}%` : "Best rate",
            });
            return;
          }
          throw new Error("Unable to obtain an Arc Testnet quote.");
        }
      }
      if (swapEngine === "lifi") {
        setNeedsTokenApproval(false);
        const arcChain = meta.isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
        const inMeta = resolveBalanceToken(tokenIn) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenIn.toUpperCase());
        const outMeta = resolveBalanceToken(tokenOut) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenOut.toUpperCase());
        const lq = await fetchLifiQuote({
          fromChain: arcChain,
          toChain: arcChain,
          fromToken: tokenIn,
          toToken: tokenOut,
          fromTokenAddress: inMeta?.address,
          fromTokenDecimals: inMeta?.decimals,
          toTokenAddress: outMeta?.address,
          toTokenDecimals: outMeta?.decimals,
          amount,
          fromAddress: walletAddress,
          slippage: slippageBps / 10_000,
        });
        const outDec = outMeta?.decimals ?? lq.action?.toToken?.decimals ?? 6;
        const outStr = lq.estimate?.toAmount
          ? formatUnits(BigInt(lq.estimate.toAmount), outDec)
          : "";
        const minStr = lq.estimate?.toAmountMin
          ? formatUnits(BigInt(lq.estimate.toAmountMin), outDec)
          : undefined;
        setQuote({
          amountOut: outStr,
          minimumAmountOut: minStr,
          route: `LI.FI (${lq.toolDetails?.name || lq.tool || "Aggregator"})`,
          network: meta.isMainnet ? "mainnet" : "testnet",
        });
        return;
      }
      if (swapEngine === "kyberswap") {
        setNeedsTokenApproval(false);
        const inTok = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
        const outTok = resolveBalanceToken(tokenOut) || getToken(tokenOut, true);
        const amountInUnits = parseUnits(amount.trim(), inTok.decimals).toString();
        const kq = await fetchKyberQuote({
          tokenInAddress: inTok.address,
          tokenOutAddress: outTok.address,
          amountInBaseUnits: amountInUnits,
        });
        const rawOut = BigInt(kq.routeSummary.amountOut || "0");
        const minOut = (rawOut * BigInt(10_000 - slippageBps)) / 10_000n;
        const dexName = kq.routeSummary.route?.[0]?.[0]?.exchange || "Aggregator";
        setQuote({
          amountOut: formatUnits(rawOut, outTok.decimals),
          minimumAmountOut: formatUnits(minOut, outTok.decimals),
          route: `KyberSwap (${dexName})`,
          network: "mainnet",
          estimatedGasUsd: kq.routeSummary.gasUsd || null,
        });
        return;
      }
      if (meta.isMainnet) {
        const inTok = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
        const outTok = resolveBalanceToken(tokenOut) || getToken(tokenOut, true);
        const amountInUnits = parseUnits(amount.trim(), inTok.decimals).toString();
        let routerV3Quote: Awaited<ReturnType<typeof fetchKyberQuote>> | null = null;
        try {
          routerV3Quote = await fetchKyberQuote({
            tokenInAddress: inTok.address,
            tokenOutAddress: outTok.address,
            amountInBaseUnits: amountInUnits,
            includedSources: "unitflow-v3",
          });
        } catch {
          try {
            routerV3Quote = await fetchKyberQuote({
              tokenInAddress: inTok.address,
              tokenOutAddress: outTok.address,
              amountInBaseUnits: amountInUnits,
            });
          } catch {
            routerV3Quote = null;
          }
        }
        if (routerV3Quote) {
          setNeedsTokenApproval(false);
          const rawOut = BigInt(routerV3Quote.routeSummary.amountOut || "0");
          const minOut = (rawOut * BigInt(10_000 - slippageBps)) / 10_000n;
          setQuote({
            amountOut: formatUnits(rawOut, outTok.decimals),
            minimumAmountOut: formatUnits(minOut, outTok.decimals),
            route: "Uniswap V3 (OrdenFiRouterV3)",
            network: "mainnet",
            estimatedGasUsd: routerV3Quote.routeSummary.gasUsd || null,
          });
          return;
        }
        const { account } = await getVerifiedMainnetProvider(walletAddress);
        const [nextQuote, requiresApprove] = await Promise.all([
          fetchMainnetQuotePayload(account),
          checkPermit2Allowance(account),
        ]);
        setNeedsTokenApproval(requiresApprove);
        setQuote(nextQuote);
      } else {
        setNeedsTokenApproval(false);
        const raw = await getArcDexSwapQuote({ amount, tokenIn, tokenOut, chain: "Arc_Testnet", slippageBps });
        setQuote({ amountOut: raw.amountOut, minimumAmountOut: raw.minimumAmountOut, route: raw.route, network: "testnet" });
      }
    } catch (e) {
      setQuote(null);
      setError(formatErrorMessage(e, "Unable to obtain a live Arc swap quote."));
    } finally {
      setQuoteBusy(false);
    }
  }

  useEffect(() => {
    if (!autoQuote) return;
    if (!walletAddress) return; // wait until wallet is available
    setAutoQuote(false);
    if (canQuote) void getQuote();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoQuote, canQuote, walletAddress]);

  useEffect(() => {
    if (!autoPilotEnabled || !walletAddress || !orders.length) return;
    const timer = window.setInterval(() => {
      if (quoteBusy || swapBusy) return;
      const liveRateNum = quote?.amountOut && Number(amount) > 0 ? Number(quote.amountOut) / Number(amount) : null;
      const dueOrder = orders.find((o) =>
        isSwapOrderReady(o, o.tokenIn === tokenIn && o.tokenOut === tokenOut ? liveRateNum : null),
      );
      if (dueOrder && (autoPilotMaxPerTx <= 0 || !/^(USDC|USDT|USDE|DAI|PYUSD)$/i.test(dueOrder.tokenIn) || Number(dueOrder.amount) <= autoPilotMaxPerTx)) {
        setNotice(`Auto-Pilot ${dueOrder.kind.toUpperCase()} order (${dueOrder.amount} ${dueOrder.tokenIn} → ${dueOrder.tokenOut}) is ready — click Run now to sign.`);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoPilotEnabled, walletAddress, orders, quoteBusy, swapBusy, quote?.amountOut, amount, tokenIn, tokenOut, autoPilotMaxPerTx]);

  // Automatic debounced live quote on both Arc Mainnet and Arc Testnet
  // whenever amount, token pair, slippage, wallet, or network changes.
  useEffect(() => {
    if (!canQuote || quote !== null || quoteBusy || swapBusy || error !== null) return;
    const timer = window.setTimeout(() => {
      void getQuote();
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canQuote, amount, tokenIn, tokenOut, slippageBps, walletAddress, meta.isMainnet, quote, quoteBusy, swapBusy, error]);

  async function approvePermit2InWallet() {
    if (!pendingApproval || !walletAddress) return;
    if (!canUseQuote()) return;
    setSwapBusy(true);
    setThinking(true, { title: "Swap", amount, token: tokenIn, tokenOut });
    setError(null);
    setNotice(null);
    try {
      const { provider, account } = await getVerifiedMainnetProvider(walletAddress);
      if (pendingApproval.from.toLowerCase() !== account.toLowerCase() || pendingApproval.chainId !== 5042) {
        throw new Error("Approval transaction does not match connected Arc Mainnet wallet.");
      }
      if (!canUseQuote()) return;
      const approveTxParams = await buildSafeApproveTxParams({
        provider,
        chainIdHex: meta.chainIdHex,
        from: account,
        tokenAddress: pendingApproval.to,
        approveData: pendingApproval.data,
        isArcChain: true,
      });
      const approveTxHash = String(
        await provider.request({
          method: "eth_sendTransaction",
          params: [approveTxParams],
        }),
      );
      setNotice(`Waiting for Permit2 approval confirmation (${approveTxHash.slice(0, 10)}…)…`);
      await arcPublicClient(true).waitForTransactionReceipt({
        hash: approveTxHash as `0x${string}`,
        timeout: 90_000,
      });
      setPendingApproval(null);
      setNeedsTokenApproval(false);
      const refreshedQuote = await fetchMainnetQuotePayload(account);
      setQuote(refreshedQuote);
      setNotice("Permit2 approval confirmed ✓ Fresh quote loaded — click 'Confirm & Swap' to finish.");
    } catch (e) {
      setError(formatErrorMessage(e, "Permit2 approval failed."));
    } finally {
      setSwapBusy(false);
      setThinking(false);
    }
  }

  async function executePreparedMainnetSwap() {
    if (!prepared || !walletAddress) return;
    if (!canUseQuote()) return;
    setSwapBusy(true);
    setThinking(true, { title: "Swap", amount, token: tokenIn, tokenOut });
    setError(null);
    setNotice(null);
    try {
      const { provider, account } = await getVerifiedMainnetProvider(walletAddress);
      if (
        prepared.transaction.chainId !== 5042 ||
        prepared.transaction.from.toLowerCase() !== account.toLowerCase() ||
        !prepared.transaction.data.startsWith("0x")
      ) {
        throw new Error("Prepared transaction no longer matches the connected Arc Mainnet account.");
      }

      const gasHex = prepared.transaction.gasLimit
        ? `0x${BigInt(prepared.transaction.gasLimit).toString(16)}`
        : undefined;
      const rawValue = prepared.transaction.value || "0";
      const valueHex = rawValue && rawValue !== "0" && rawValue !== "0x0"
        ? (rawValue.startsWith("0x") ? rawValue : `0x${BigInt(rawValue).toString(16)}`)
        : "0x0";
      const txParams: Record<string, string> = {
        chainId: meta.chainIdHex,
        from: account,
        to: prepared.transaction.to,
        data: prepared.transaction.data,
        value: valueHex,
      };
      if (gasHex) txParams.gas = gasHex;
      const rawFee = prepared.transaction.maxFeePerGas || prepared.transaction.gasPrice;
      if (rawFee) {
        try {
          txParams.maxFeePerGas = `0x${enforceArcMinBaseFee(BigInt(rawFee)).toString(16)}`;
        } catch {
          txParams.maxFeePerGas = `0x${ARC_MIN_BASE_FEE_WEI.toString(16)}`;
        }
      } else {
        txParams.maxFeePerGas = `0x${ARC_MIN_BASE_FEE_WEI.toString(16)}`;
      }
      if (!canUseQuote()) return;

      let txHash: string = await sendFundsTransaction(provider, txParams);

      setNotice(`Swap broadcast (${txHash.slice(0, 10)}…). Waiting for Arc Mainnet confirmation…`);
      const confirmation = await confirmArcTransaction(txHash, true);
      if (confirmation.status === "reverted") {
        throw new Error(`Swap transaction reverted on Arc Mainnet (${txHash}).`);
      }
      txHash = confirmation.hash;
      const pending = confirmation.status === "pending";

      if (prepared.receiptVerificationTicket && !pending) {
        const verifyRes = await fetch("/api/uniswap/receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            receiptVerificationTicket: prepared.receiptVerificationTicket,
            transactionHash: txHash,
          }),
          cache: "no-store",
        }).catch(() => null);
        if (!verifyRes?.ok) {
          console.warn("[Ordenfi] Receipt verification warning", { status: verifyRes?.status });
        }
      }

      const txId = uid("swap");
      const outUsd =
        tokenIn === "USDC"
          ? Number(amount)
          : tokenOut === "USDC" && quote?.amountOut
            ? Number(quote.amountOut)
            : undefined;
      addTransaction({
        id: txId,
        type: "swap",
        status: pending ? "retryable" : "success",
        retryable: pending,
        amount,
        token: tokenIn,
        tokenOut,
        ...(outUsd && Number.isFinite(outUsd) && outUsd > 0 ? { amountUsd: outUsd } : {}),
        fromChain: "Arc",
        toChain: "Arc",
        recipient: account,
        txHash,
        explorerUrl: explorerTxUrl(txHash, 5042),
        steps: [
          { name: "Validate Quote & Permit2", state: "success" },
          { name: "Simulate Universal Router 2.1.2", state: "success" },
          { name: "Broadcast Swap on Arc Mainnet", state: pending ? "pending" : "success", txHash },
        ],
        createdAt: new Date().toISOString(),
        message: `Swapped ${amount} ${tokenIn} for ~${prettyAmount(quote?.amountOut)} ${tokenOut} on Arc Mainnet${pending ? ` · ${PENDING_FINALITY_MESSAGE}` : ""}`,
        executionMode: "live",
      });
      setActiveTx(txId);
      onDraftSubmitted?.();
      settlePendingOrder(!pending);
      setPrepared(null);
      setAmount("");
      setQuote(null);
      setNotice(pending ? PENDING_FINALITY_MESSAGE : `Swap confirmed on Arc Mainnet! Tx: ${txHash.slice(0, 14)}…`);
    } catch (e) {
      if (e instanceof UnconfirmedSubmissionError) clearMaybeSentSwap();
      setError(formatErrorMessage(e, "Mainnet swap execution failed."));
    } finally {
      setSwapBusy(false);
      setThinking(false);
    }
  }

  async function executeGuidedMainnetSwap() {
    if (!quote?.quoteSession || !walletAddress) {
      throw new Error("Request a fresh Mainnet quote before swapping.");
    }
    const gateResponse = await fetch("/api/uniswap/swap", { method: "GET", cache: "no-store" });
    const gate: unknown = await gateResponse.json().catch(() => null);
    if (!gateResponse.ok || !isRecord(gate) || gate.enabled !== true || typeof gate.executionEnabled !== "boolean") {
      setNotice("Mainnet transaction preparation is disabled in this deployment. Quote is read-only.");
      return;
    }

    const { provider, account } = await getVerifiedMainnetProvider(walletAddress);
    let activeQuote = quote;
    if (!canUseQuote(activeQuote)) return;

    // Step 1: Upfront ERC-20 Approval to Permit2 (only when needed for non-native tokens)
    if (needsTokenApproval && tokenIn !== "USDC") {
      setFlowStep("approving");
      setNotice(`Step 1/3: Approve ${tokenIn} for Permit2 in your wallet…`);
      const tokenMeta = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
      const requiredUnits = parseUnits(amount.trim(), tokenMeta.decimals);
      const approveAmount =
        approvalMode === "unlimited"
          ? maxUint256
          : resolveApprovalAmount({
              requiredAmount: requiredUnits,
              decimals: tokenMeta.decimals,
              tokenSymbol: tokenIn,
              mode: policyMode,
            });
      const approveData = encodeFunctionData({
        abi: ERC20_APPROVE_ABI,
        functionName: "approve",
        args: [ARC_PERMIT2_CONTRACT as Address, approveAmount],
      });
      if (!canUseQuote(activeQuote)) return;
      const approveTxParams = await buildSafeApproveTxParams({
        provider,
        chainIdHex: meta.chainIdHex,
        from: account,
        tokenAddress: tokenMeta.address,
        approveData,
        isArcChain: true,
      });
      const approveTxHash = String(
        await provider.request({
          method: "eth_sendTransaction",
          params: [approveTxParams],
        }),
      );
      setNotice(`Waiting for ${tokenIn} approval confirmation (${approveTxHash.slice(0, 10)}…)…`);
      const approveReceipt = await arcPublicClient(true).waitForTransactionReceipt({
        hash: approveTxHash as `0x${string}`,
        timeout: 90_000,
      });
      if (approveReceipt.status !== "success") {
        throw new Error(`${tokenIn} approval reverted on Arc Mainnet.`);
      }
      setNeedsTokenApproval(false);
      setNotice("Approval confirmed ✓ Refreshing quote & continuing…");
      const refreshedQuote = await fetchMainnetQuotePayload(account);
      const prevMinOut = Number(activeQuote.minimumAmountOut || 0);
      const nextMinOut = Number(refreshedQuote.minimumAmountOut || 0);
      if (Number.isFinite(prevMinOut) && prevMinOut > 0 && (!Number.isFinite(nextMinOut) || nextMinOut < prevMinOut)) {
        throw new Error("Refreshed quote output dropped below your reviewed minimum output. Please re-quote.");
      }
      setQuote(refreshedQuote);
      activeQuote = refreshedQuote;
    }

    // Step 2: Permit2 EIP-712 Signature (if required by Uniswap quote)
    if (!canUseQuote(activeQuote)) return;
    let signature: string | undefined;
    if (activeQuote.permitData) {
      setFlowStep("signing");
      setNotice("Sign Permit2 authorization in your wallet (gasless)…");
      const typedData = buildArcPermit2TypedData(activeQuote.permitData);
      const signed = await provider.request({
        method: "eth_signTypedData_v4",
        params: [account, JSON.stringify(typedData)],
      });
      if (typeof signed !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signed)) {
        throw new Error("The wallet did not return a valid 65-byte Permit2 signature.");
      }
      signature = signed;
    }

    // Step 3: Prepare & validate calldata on server
    if (!canUseQuote(activeQuote)) return;
    setFlowStep("preparing");
    const response = await fetch("/api/uniswap/swap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quoteSession: activeQuote.quoteSession,
        ...(signature ? { signature } : {}),
      }),
      cache: "no-store",
    });
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(data)) {
      if (isRecord(data) && isRecord(data.approvalTransaction)) {
        const appTx = data.approvalTransaction;
        setPendingApproval({
          chainId: Number(appTx.chainId || 5042),
          from: String(appTx.from || account),
          to: String(appTx.to || ""),
          data: String(appTx.data || ""),
          value: String(appTx.value || "0"),
          spender: String(appTx.spender || ""),
          amount: String(appTx.amount || ""),
        });
        setNeedsTokenApproval(true);
        throw new Error("Permit2 ERC-20 approval is required first. Click 'Approve' below.");
      }
      const rawCode = isRecord(data) && typeof data.error === "string" ? data.error : "";
      const friendlyByCode: Record<string, string> = {
        insufficient_input_token_balance: `Insufficient ${tokenIn} balance in your connected wallet.`,
        insufficient_native_gas_reserve: "Insufficient native USDC balance to cover Arc Mainnet gas fees (need at least 0.015 USDC reserve).",
        permit2_allowance_insufficient_request_new_quote: "Permit2 allowance is insufficient or expired. Please request a fresh quote and try again.",
        permit2_nonce_changed_request_new_quote: "Permit2 nonce changed. Requesting a fresh quote is required.",
        quote_session_already_used: "This quote was already used. Please refresh the quote and try again.",
      };
      const message = isRecord(data) && typeof data.detail === "string"
        ? data.detail
        : friendlyByCode[rawCode] || rawCode || "Mainnet transaction preparation failed. Request a fresh quote.";
      throw new Error(message);
    }
    if (
      data.ok !== true ||
      typeof data.executionEnabled !== "boolean" ||
      !isRecord(data.transaction) ||
      Number(data.chainId) !== 5042 ||
      Number(data.transaction.chainId) !== 5042 ||
      String(data.transaction.from || "").toLowerCase() !== account.toLowerCase()
    ) {
      throw new Error("The server did not return a valid unsigned Arc Mainnet transaction.");
    }

    const txObj = {
      chainId: 5042,
      from: String(data.transaction.from),
      to: String(data.transaction.to),
      data: String(data.transaction.data || ""),
      value: String(data.transaction.value || "0"),
      gasLimit: String(data.transaction.gasLimit || ""),
      maxFeePerGas: typeof data.transaction.maxFeePerGas === "string" ? data.transaction.maxFeePerGas : undefined,
      maxPriorityFeePerGas: typeof data.transaction.maxPriorityFeePerGas === "string" ? data.transaction.maxPriorityFeePerGas : undefined,
      gasPrice: typeof data.transaction.gasPrice === "string" ? data.transaction.gasPrice : undefined,
    };

    if (!data.executionEnabled) {
      const validation = isRecord(data.validation) ? data.validation : undefined;
      setPrepared({
        executionEnabled: false,
        receiptVerificationTicket: typeof data.receiptVerificationTicket === "string" ? data.receiptVerificationTicket : undefined,
        transaction: txObj,
        validation: validation ? {
          estimatedGas: typeof validation.estimatedGas === "string" ? validation.estimatedGas : undefined,
          estimatedGasCost: typeof validation.estimatedGasCost === "string" ? validation.estimatedGasCost : undefined,
          minimumAmountOut: typeof validation.minimumAmountOut === "string" ? validation.minimumAmountOut : undefined,
          commandNames: Array.isArray(validation.commandNames) ? validation.commandNames.filter((v): v is string => typeof v === "string") : undefined,
        } : undefined,
      });
      setNotice("Unsigned Mainnet transaction prepared and validated (read-only mode).");
      return;
    }

    // Step 4: Immediately prompt wallet to sign & broadcast the swap!
    setFlowStep("broadcasting");
    setNotice("Confirm the swap transaction in your wallet…");
    const gasHex = txObj.gasLimit ? `0x${BigInt(txObj.gasLimit).toString(16)}` : undefined;
    const rawValue = txObj.value || "0";
    const valueHex = rawValue && rawValue !== "0" && rawValue !== "0x0"
      ? (rawValue.startsWith("0x") ? rawValue : `0x${BigInt(rawValue).toString(16)}`)
      : "0x0";
    const txParams: Record<string, string> = {
      chainId: meta.chainIdHex,
      from: account,
      to: txObj.to,
      data: txObj.data,
      value: valueHex,
    };
    if (gasHex) txParams.gas = gasHex;
    const rawFee = txObj.maxFeePerGas || txObj.gasPrice;
    const minSafeFee = (ARC_MIN_BASE_FEE_WEI * 125n) / 100n; // 25 Gwei safe floor
    let resolvedMaxFee = minSafeFee;
    if (rawFee) {
      try {
        const floored = enforceArcMinBaseFee(BigInt(rawFee));
        resolvedMaxFee = floored > minSafeFee ? floored : minSafeFee;
      } catch {
        resolvedMaxFee = minSafeFee;
      }
    }
    txParams.maxFeePerGas = `0x${resolvedMaxFee.toString(16)}`;
    if (txObj.maxPriorityFeePerGas) {
      try {
        const prio = BigInt(txObj.maxPriorityFeePerGas);
        if (prio > 0n && prio <= resolvedMaxFee) {
          txParams.maxPriorityFeePerGas = `0x${prio.toString(16)}`;
        }
      } catch {
        // Ignore malformed priority fee
      }
    }
    if (!canUseQuote(activeQuote)) return;

    let txHash: string = await sendFundsTransaction(provider, txParams);

    setNotice(`Swap broadcast (${txHash.slice(0, 10)}…). Waiting for Arc Mainnet confirmation…`);
    const confirmation = await confirmArcTransaction(txHash, true);
    if (confirmation.status === "reverted") {
      throw new Error(`Swap transaction reverted on Arc Mainnet (${txHash}).`);
    }
    txHash = confirmation.hash;
    const pending = confirmation.status === "pending";

    const receiptTicket = typeof data.receiptVerificationTicket === "string" ? data.receiptVerificationTicket : undefined;
    // The receipt already proves settlement, so a failed audit call must not report a failed swap.
    if (receiptTicket && !pending) {
      const verifyRes = await fetch("/api/uniswap/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptVerificationTicket: receiptTicket,
          transactionHash: txHash,
        }),
        cache: "no-store",
      }).catch(() => null);
      if (!verifyRes?.ok) console.warn("[Ordenfi] Receipt verification warning", { status: verifyRes?.status });
    }

    const txId = uid("tx");
    const outUsd =
      tokenIn === "USDC"
        ? Number(amount)
        : tokenOut === "USDC" && activeQuote.amountOut
          ? Number(activeQuote.amountOut)
          : undefined;
    addTransaction({
      id: txId,
      type: "swap",
      status: pending ? "retryable" : "success",
      retryable: pending,
      amount,
      token: tokenIn,
      tokenOut,
      ...(outUsd && Number.isFinite(outUsd) && outUsd > 0 ? { amountUsd: outUsd } : {}),
      fromChain: "Arc_Mainnet",
      toChain: "Arc_Mainnet",
      feeUsd: Number(activeQuote.estimatedGasUsd || 0.01),
      txHash,
      explorerUrl: explorerTxUrl(txHash, 5042),
      createdAt: new Date().toISOString(),
      message: `Swapped ${amount} ${tokenIn} → ${activeQuote.amountOut || ""} ${tokenOut} on Arc Mainnet${pending ? ` · ${PENDING_FINALITY_MESSAGE}` : ""}`,
      executionMode: "live",
      steps: [
        { name: "Quote & Permit2", state: "success" },
        { name: "Broadcast Swap", state: "success", txHash },
        { name: "Arc Mainnet Finality", state: pending ? "pending" : "success", txHash },
      ],
    });
    setActiveTx(txId);
    onDraftSubmitted?.();
    settlePendingOrder(!pending);
    setPrepared(null);
    setAmount("");
    setQuote(null);
    setNotice(pending ? PENDING_FINALITY_MESSAGE : `✅ Swap confirmed on Arc Mainnet! Tx: ${txHash.slice(0, 14)}…`);
  }

  function canUseQuote(candidate = quote) {
    if (!candidate || !quoteHasExpired(candidate.quoteSessionExpiresAt, Date.now())) return true;
    setExpiredQuote(candidate);
    setError("This quote expired. Refresh it and review the new rate.");
    return false;
  }

  async function swap() {
    if (!quote) {
      await getQuote();
      return;
    }
    if (!canUseQuote()) return;
    if (!walletAddress) {
      setError("Connect your wallet before swapping.");
      return;
    }
    if (slippageBps === null) {
      setError("Slippage must be between 0.1% and 5%.");
      return;
    }

    setSwapBusy(true);
    setThinking(true, { title: "Swap", amount, token: tokenIn, tokenOut });
    setError(null);
    setNotice(null);
    try {
      const activeEngine =
        swapEngine === "auto"
          ? quote?.resolvedEngine || (meta.isMainnet ? "kyberswap" : "native")
          : swapEngine;
      if (activeEngine === "lifi") {
        const arcChain = meta.isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
        const inMeta = resolveBalanceToken(tokenIn) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenIn.toUpperCase());
        const outMeta = resolveBalanceToken(tokenOut) || lifiTokens.find((t) => t.symbol.toUpperCase() === tokenOut.toUpperCase());
        const tx = await runLifiBridgeOrSwapFlow({
          amount,
          fromChain: arcChain,
          toChain: arcChain,
          fromToken: tokenIn,
          toToken: tokenOut,
          fromTokenAddress: inMeta?.address,
          fromTokenDecimals: inMeta?.decimals,
          toTokenAddress: outMeta?.address,
          toTokenDecimals: outMeta?.decimals,
          slippageBps,
          minReviewedAmountOut: quote?.minimumAmountOut,
          expectedWalletAddress: walletAddress,
          onStatus: (m) => setNotice(m),
        });
        const outUsd =
          tokenIn === "USDC"
            ? Number(amount)
            : tokenOut === "USDC" && quote?.amountOut
              ? Number(quote.amountOut)
              : undefined;
        addTransaction({
          ...tx,
          ...(tx.amountUsd == null && outUsd && Number.isFinite(outUsd) && outUsd > 0
            ? { amountUsd: outUsd }
            : {}),
        });
        if (tx.txHash || tx.status === "success") {
          onDraftSubmitted?.();
          settlePendingOrder(tx.status === "success");
        }
        setActiveTx(tx.id);
        setAmount("");
        setQuote(null);
        setNotice(tx.message || "LI.FI swap confirmed on-chain!");
        void inBal.refresh();
        void outBal.refresh();
        return;
      }
      if (activeEngine === "kyberswap") {
        const inTok = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
        const outTok = resolveBalanceToken(tokenOut) || getToken(tokenOut, true);
        const tx = await runKyberSwapFlow({
          amount,
          tokenIn,
          tokenOut,
          tokenInAddress: inTok.address as Address,
          tokenInDecimals: inTok.decimals,
          tokenOutAddress: outTok.address as Address,
          tokenOutDecimals: outTok.decimals,
          slippageBps,
          minReviewedAmountOut: quote?.minimumAmountOut,
          expectedWalletAddress: walletAddress,
          onStatus: (m) => setNotice(m),
        });
        addTransaction(tx);
        if (tx.txHash || tx.status === "success") {
          onDraftSubmitted?.();
          settlePendingOrder(tx.status === "success");
        }
        setActiveTx(tx.id);
        setAmount("");
        setQuote(null);
        setNotice(tx.message || "KyberSwap trade confirmed on-chain!");
        void inBal.refresh();
        void outBal.refresh();
        return;
      }
      if (meta.isMainnet) {
        if (!quote.quoteSession) {
          const inTok = resolveBalanceToken(tokenIn) || getToken(tokenIn, true);
          const outTok = resolveBalanceToken(tokenOut) || getToken(tokenOut, true);
          const tx = await runKyberSwapFlow({
            amount,
            tokenIn,
            tokenOut,
            tokenInAddress: inTok.address as Address,
            tokenInDecimals: inTok.decimals,
            tokenOutAddress: outTok.address as Address,
            tokenOutDecimals: outTok.decimals,
            slippageBps,
            minReviewedAmountOut: quote?.minimumAmountOut,
            expectedWalletAddress: walletAddress,
            includedSources: "unitflow-v3",
            routeLabel: "Uniswap V3",
            onStatus: (m) => setNotice(m),
          });
          addTransaction(tx);
          if (tx.txHash || tx.status === "success") {
          onDraftSubmitted?.();
          settlePendingOrder(tx.status === "success");
        }
          setActiveTx(tx.id);
          setAmount("");
          setQuote(null);
          setNotice(tx.message || "Uniswap V3 trade confirmed via OrdenFiRouterV3!");
          void inBal.refresh();
          void outBal.refresh();
          return;
        }
        await executeGuidedMainnetSwap();
        return;
      }
      const tx = await executeSwap({ amount, tokenIn, tokenOut, chain: "Arc_Testnet", slippageBps });
      addTransaction(tx);
      if (tx.txHash || tx.status === "success") {
        onDraftSubmitted?.();
        if (tx.status !== "error") settlePendingOrder(tx.status === "success");
      }
      setActiveTx(tx.id);
      if (tx.status === "success") {
        setAmount("");
        setQuote(null);
        setNotice(tx.message || "Swap confirmed on-chain!");
      } else if (tx.status === "retryable") {
        setAmount("");
        setQuote(null);
        setNotice(tx.message || "Swap submitted to Arc Testnet. Finality is confirming in the background.");
      } else {
        setError(tx.message || "Swap failed.");
      }
    } catch (e) {
      if (e instanceof UnconfirmedSubmissionError) clearMaybeSentSwap();
      setError(formatErrorMessage(e, "Swap failed."));
    } finally {
      setFlowStep("idle");
      setSwapBusy(false);
      setThinking(false);
    }
  }

  const minOutput = quote?.minimumAmountOut || (quote?.amountOut ? minimumReceived(quote.amountOut, slippage) : "—");
  const rate = quoteExpired ? null : formatSwapRate(amount, quote?.amountOut);
  const receiveStatus = rate ? `1 ${tokenIn} ≈ ${rate} ${tokenOut}`
    : quoteExpired ? "Quote expired"
    : quoteBusy ? "Getting quote…"
    : error ? "Quote unavailable"
    : walletAddress ? "Get a quote to see the rate"
    : "Connect wallet to get a quote";

  return (
    <div className="space-y-4 max-w-2xl">
      {initialPlan && <p className="text-xs text-muted-foreground">Assistant draft · {meta.name}. Review the token pair and quote.</p>}

      {/* Modern Horizontal Swap Board matching mockup */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#16181a] p-5 sm:p-7 space-y-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#111315] p-1 text-xs">
            {(
              [
                { id: "instant", label: "Instant" },
                { id: "dca", label: "DCA" },
                { id: "limit", label: "Limit" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={quoteBusy || swapBusy}
                onClick={() => {
                  setOrderMode(m.id);
                  if (m.id === "limit" && !limitTargetRate && rate) {
                    setLimitTargetRate(rate.replace(/,/g, ""));
                  }
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg px-2.5 py-1 max-md:min-h-10 font-medium transition-colors ${
                  orderMode === m.id ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="inline-flex flex-wrap rounded-xl border border-white/[0.08] bg-[#111315] p-1 text-xs">
            <button
              type="button"
              disabled={quoteBusy || swapBusy}
              onClick={() => {
                setSwapEngine("auto");
                setQuote(null);
                setPrepared(null);
                setPendingApproval(null);
                setNeedsTokenApproval(false);
                setFlowStep("idle");
                setError(null);
                setNotice(null);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 max-md:min-h-10 font-medium transition-colors ${
                swapEngine === "auto" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Auto (Best)
            </button>
            <button
              type="button"
              disabled={quoteBusy || swapBusy}
              onClick={() => {
                setSwapEngine("lifi");
                setQuote(null);
                setPrepared(null);
                setPendingApproval(null);
                setNeedsTokenApproval(false);
                setFlowStep("idle");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-lg px-2.5 py-1 max-md:min-h-10 font-medium transition-colors ${
                swapEngine === "lifi" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
              }`}
            >
              LI.FI
            </button>
            <button
              type="button"
              disabled={quoteBusy || swapBusy}
              onClick={() => {
                setSwapEngine("native");
                if (!meta.isMainnet) {
                  const nextIn = ARC_SWAP_TOKENS.includes(tokenIn as ArcSwapToken) ? tokenIn : "USDC";
                  const nextOut = ARC_SWAP_TOKENS.includes(tokenOut as ArcSwapToken) ? tokenOut : "EURC";
                  if (nextIn === nextOut) {
                    setTokenIn("USDC");
                    setTokenOut(nextIn === "USDC" ? "EURC" : "USDC");
                  } else {
                    setTokenIn(nextIn);
                    setTokenOut(nextOut);
                  }
                } else if (tokenIn === tokenOut) {
                  setTokenOut(tokenIn === "USDC" ? "EURC" : "USDC");
                }
                setQuote(null);
                setPrepared(null);
                setPendingApproval(null);
                setNeedsTokenApproval(false);
                setFlowStep("idle");
                setError(null);
                setNotice(null);
              }}
              className={`rounded-lg px-2.5 py-1 max-md:min-h-10 font-medium transition-colors ${
                swapEngine === "native" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
              }`}
            >
              {meta.isMainnet ? "Uniswap V3" : "ApexiSwap"}
            </button>
            {meta.isMainnet && (
              <button
                type="button"
                disabled={quoteBusy || swapBusy}
                onClick={() => {
                  setSwapEngine("kyberswap");
                  if (tokenIn === tokenOut) {
                    setTokenOut(tokenIn === "USDC" ? "EURC" : "USDC");
                  }
                  setQuote(null);
                  setPrepared(null);
                  setPendingApproval(null);
                  setNeedsTokenApproval(false);
                  setFlowStep("idle");
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-lg px-2.5 py-1 max-md:min-h-10 font-medium transition-colors ${
                  swapEngine === "kyberswap" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
                }`}
              >
                KyberSwap
              </button>
            )}
          </div>
        </div>
        {/* Top 2-Column Grid */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-6">
          {/* Left: You pay */}
          <div className="space-y-3 min-w-0">
            <div className="text-xs font-medium text-muted-foreground">You pay</div>
            <div>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={amount}
                disabled={quoteBusy || swapBusy}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setQuote(null);
                  setPrepared(null);
                  setError(null);
                  setNotice(null);
                }}
                placeholder="0.00"
                className="swap-amount w-full bg-transparent font-sans text-4xl sm:text-5xl font-bold tracking-tight text-white outline-none placeholder:text-muted-foreground/30 tabular-nums"
                aria-label="Amount to pay"
              />
              <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {inBal.loading ? "Loading…" : `${formatBalance(displayBalance)} ${tokenIn} available`}
                </span>
                {Number(displayBalance) > 0 && (
                  <button
                    type="button"
                    disabled={quoteBusy || swapBusy}
                    onClick={() => {
                      const bal = Number(displayBalance);
                      const maxVal = tokenIn === "USDC" ? Math.max(0, bal - 0.005).toFixed(6).replace(/\.?0+$/, "") : displayBalance;
                      setAmount(maxVal);
                      setQuote(null);
                      setPrepared(null);
                      setError(null);
                      setNotice(null);
                    }}
                    className="font-semibold text-accent hover:underline text-[11px] ml-1 max-md:min-h-10 max-md:px-2"
                  >
                    Max
                  </button>
                )}
              </div>
            </div>

            {/* Token Selector Pill */}
            <div className="pt-1">
              <TokenPicker
                token={tokenIn}
                tokens={availableSwapTokens}
                logoMap={Object.keys(lifiLogoMap).length > 0 ? lifiLogoMap : undefined}
                disabled={quoteBusy || swapBusy}
                onImportAddress={(addr) => importCustomToken(addr, "in")}
                onChange={(t) => {
                  if (t === tokenOut) setTokenOut(tokenIn);
                  setTokenIn(t);
                  setQuote(null);
                  setPrepared(null);
                  setError(null);
                  setNotice(null);
                }}
              />
            </div>
          </div>

          {/* Middle: Connector with Flip Button */}
          <div className="relative flex md:flex-col items-center justify-center my-2 md:my-0">
            <div className="hidden md:block h-6 w-px bg-white/[0.08]" />
            <div className="md:hidden absolute inset-x-0 h-px bg-white/[0.08]" />
            <button
              type="button"
              disabled={quoteBusy || swapBusy}
              onClick={flip}
              className="relative z-10 size-10 rounded-xl border border-white/[0.14] bg-[#1e2226] hover:bg-[#282e35] hover:border-accent/50 text-muted-foreground hover:text-accent flex items-center justify-center transition-all shadow-sm"
              aria-label="Reverse swap direction"
            >
              <ArrowLeftRight className="size-4" />
            </button>
            <div className="hidden md:block h-6 w-px bg-white/[0.08]" />
          </div>

          {/* Right: You receive */}
          <div className="space-y-3 min-w-0">
            <div className="text-xs font-medium text-muted-foreground">You receive</div>
            <div>
              <div className={`h-[48px] sm:h-[60px] flex items-center font-sans ${(quote?.amountOut?.length ?? 0) > 6 ? "text-2xl sm:text-[22px] xl:text-3xl" : "text-4xl sm:text-5xl"} font-bold tracking-tight text-white tabular-nums truncate`}>
                {quoteBusy ? (
                  <Loader2 className="size-7 animate-spin text-accent" />
                ) : (
                  <span className="truncate">{quoteExpired ? "—" : quote?.amountOut || "—"}</span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground truncate">
                <span>{rate ? `1 ${tokenIn} ≈ ${rate} ${tokenOut}` : "Estimated receive"}</span>
                <span>·</span>
                <span className="tabular-nums">
                  Balance: {outBal.loading ? "…" : formatBalance(outBal.balance)} {tokenOut}
                </span>
              </div>
            </div>

            {/* Token Selector Pill */}
            <div className="pt-1">
              <TokenPicker
                token={tokenOut}
                tokens={availableSwapTokens}
                logoMap={Object.keys(lifiLogoMap).length > 0 ? lifiLogoMap : undefined}
                disabled={quoteBusy || swapBusy}
                onImportAddress={(addr) => importCustomToken(addr, "out")}
                onChange={(t) => {
                  if (t === tokenIn) setTokenIn(tokenOut);
                  setTokenOut(t);
                  setQuote(null);
                  setPrepared(null);
                  setError(null);
                  setNotice(null);
                }}
              />
            </div>
          </div>
        </div>

        {/* Bottom Bar: Slippage + Approval Mode on Left, Big Lime Button on Right */}
        <div className="pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <SlippagePicker
              slippage={slippage}
              disabled={quoteBusy || swapBusy}
              onChange={updateSlippage}
            />
            <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-[#111315] p-0.5 text-[11px]">
              <button
                type="button"
                disabled={quoteBusy || swapBusy}
                onClick={() => {
                  setPolicyMode("capped");
                  setApprovalPolicyMode("capped");
                }}
                className={`rounded-lg px-2 py-1 max-md:min-h-10 font-medium transition-colors ${
                  policyMode === "capped" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
                }`}
                title="Reuse a safe 1,000-unit stablecoin approval to skip repeat approval signatures"
              >
                1-Sign Cap
              </button>
              <button
                type="button"
                disabled={quoteBusy || swapBusy}
                onClick={() => {
                  setPolicyMode("exact");
                  setApprovalPolicyMode("exact");
                }}
                className={`rounded-lg px-2 py-1 max-md:min-h-10 font-medium transition-colors ${
                  policyMode === "exact" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-white"
                }`}
                title="Approve exact swap amount every time"
              >
                Exact
              </button>
            </div>
          </div>

          {orderMode !== "instant" ? (
            <div className="flex flex-wrap items-center gap-2">
              {orderMode === "dca" ? (
                <>
                  <select
                    value={dcaIntervalHours}
                    onChange={(e) => setDcaIntervalHours(Number(e.target.value))}
                    className="rounded-xl border border-white/[0.12] bg-[#111315] px-2.5 py-2 text-xs text-white"
                    aria-label="DCA frequency"
                  >
                    <option value={1}>Every 1h</option>
                    <option value={24}>Daily</option>
                    <option value={168}>Weekly</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    data-keep-value
                    value={dcaMaxRuns}
                    onChange={(e) => setDcaMaxRuns(e.target.value)}
                    className="w-16 rounded-xl border border-white/[0.12] bg-[#111315] px-2.5 py-2 text-xs text-white tabular-nums"
                    placeholder="Runs"
                    aria-label="Max DCA runs"
                  />
                </>
              ) : (
                <input
                  type="number"
                  step="any"
                  min="0"
                  data-keep-value
                  value={limitTargetRate}
                  onChange={(e) => setLimitTargetRate(e.target.value)}
                  className="w-36 rounded-xl border border-white/[0.12] bg-[#111315] px-3 py-2 text-xs text-white tabular-nums"
                  placeholder={rate ? `Target ≥ ${rate}` : `1 ${tokenIn} in ${tokenOut}`}
                  aria-label="Limit target rate"
                />
              )}
              <Button
                type="button"
                size="lg"
                disabled={!walletAddress || !canQuote || swapBusy}
                onClick={() => {
                  const amt = Number(amount);
                  if (!Number.isFinite(amt) || amt <= 0) {
                    setError("Enter a valid positive amount for this order.");
                    return;
                  }
                  const isUsdIn = /^(USDC|USDT|USDE|DAI|PYUSD)$/i.test(tokenIn);
                  const usdEstimate = isUsdIn
                    ? amt
                    : tokenOut === "USDC" && quote?.amountOut
                      ? Number(quote.amountOut)
                      : null;
                  if (autoPilotMaxPerTx > 0 && usdEstimate !== null && Number.isFinite(usdEstimate) && usdEstimate > autoPilotMaxPerTx) {
                    setError(`Order value (~${usdEstimate.toFixed(2)} USDC) exceeds Auto-Pilot per-tx cap (${autoPilotMaxPerTx} USDC).`);
                    return;
                  }
                  if (orderMode === "limit") {
                    const tr = Number(limitTargetRate);
                    if (!Number.isFinite(tr) || tr <= 0) {
                      setError(`Enter a valid target rate (1 ${tokenIn} in ${tokenOut}).`);
                      return;
                    }
                  }
                  const now = new Date();
                  const nextRunAt =
                    orderMode === "dca"
                      ? new Date(now.getTime() + dcaIntervalHours * 3600_000).toISOString()
                      : undefined;
                  const newOrder: SwapAutomationOrder = {
                    id: uid("ord"),
                    kind: orderMode,
                    tokenIn,
                    tokenOut,
                    amount,
                    ...(orderMode === "dca"
                      ? { intervalHours: dcaIntervalHours, maxRuns: Math.max(1, Number(dcaMaxRuns) || 5) }
                      : { targetRate: Number(limitTargetRate) }),
                    runsCompleted: 0,
                    status: "active",
                    createdAt: now.toISOString(),
                    nextRunAt,
                  };
                  updateOrders([newOrder, ...orders]);
                  setError(null);
                  setNotice(
                    orderMode === "dca"
                      ? `Auto-Pilot DCA created: ${amount} ${tokenIn} → ${tokenOut} every ${dcaIntervalHours}h. It is listed below and marked Ready when due; you sign each run.`
                      : `Auto-Pilot Limit Order created: ${amount} ${tokenIn} → ${tokenOut} at ≥ ${limitTargetRate}. It is listed below; press Run now when the rate is right and sign.`,
                  );
                }}
                className="min-h-12 px-6 rounded-2xl bg-accent text-accent-foreground font-bold hover:bg-accent/90 transition-all text-sm gap-2 shadow-lg"
              >
                <Clock className="h-4 w-4" />
                Create {orderMode.toUpperCase()}
              </Button>
            </div>
          ) : !walletAddress ? (
            <Button
              type="button"
              size="lg"
              onClick={openConnectModal}
              className="min-h-12 px-7 rounded-2xl bg-accent text-accent-foreground font-bold hover:bg-accent/90 transition-all text-sm gap-2 shadow-lg"
            >
              Connect wallet →
            </Button>
          ) : quote && !quoteExpired ? (
            <Button
              type="button"
              size="lg"
              disabled={swapBusy || !!prepared}
              onClick={() => void swap()}
              className="min-h-12 px-8 rounded-2xl bg-accent text-accent-foreground font-bold hover:bg-accent/90 transition-all text-sm gap-2 shadow-lg"
            >
              {swapBusy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {flowStep === "approving"
                    ? `Approving ${tokenIn}…`
                    : flowStep === "signing"
                      ? "Signing Permit2…"
                      : flowStep === "preparing"
                        ? "Validating route…"
                        : flowStep === "broadcasting"
                          ? "Confirming swap…"
                          : "Confirming in wallet…"}
                </>
              ) : meta.isMainnet ? (
                needsTokenApproval ? `Approve ${tokenIn} →` : "Swap →"
              ) : (
                "Swap →"
              )}
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              disabled={!canQuote || quoteBusy || swapBusy}
              onClick={() => void getQuote()}
              className="min-h-12 px-8 rounded-2xl bg-accent text-accent-foreground font-bold hover:bg-accent/90 transition-all text-sm gap-2 shadow-lg"
            >
              {quoteBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin mr-1.5" />
                  Getting quote…
                </>
              ) : (
                <>
                  Get quote →
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {tokenWarnings.map((warning) => (
        <div key={warning} role="note" className="break-words rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5 text-xs leading-relaxed text-amber-200">{warning}</div>
      ))}
      {notice && <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2.5 text-xs leading-relaxed text-cyan-200">{notice}</div>}
      {error && (
        <div className="rounded-xl border border-red-400/15 bg-red-400/[0.04] px-3 py-2.5 text-xs leading-relaxed text-red-200 whitespace-pre-wrap space-y-2">
          <div>{error}</div>
          <div className="flex flex-wrap gap-2">
            {/insufficient.*(usdc|gas|reserve|balance)/i.test(error) && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("ordenfi:switch-tab", { detail: "bridge" }))}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-400/20 transition-colors"
              >
                Bridge USDC to Arc (CCTP) →
              </button>
            )}
            {/expired|slippage|revert|fresh quote/i.test(error) && canQuote && (
              <button
                type="button"
                onClick={() => void getQuote()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-white/10 transition-colors"
              >
                <RefreshCw className="h-3 w-3" /> Refresh quote
              </button>
            )}
          </div>
        </div>
      )}

      {quote && !quoteExpired && (
        <SwapQuoteSummaryCard
          quote={quote}
          tokenIn={tokenIn as ArcSwapToken}
          tokenOut={tokenOut as ArcSwapToken}
          minOutput={minOutput}
          slippage={slippage}
          isMainnet={meta.isMainnet}
          needsTokenApproval={needsTokenApproval}
          approvalMode={approvalMode}
          swapBusy={swapBusy}
          onApprovalModeChange={setApprovalMode}
        />
      )}

      {pendingApproval && !quoteExpired && (
        <SwapPendingApprovalCard
          pendingApproval={pendingApproval}
          swapBusy={swapBusy}
          onApprove={() => void approvePermit2InWallet()}
        />
      )}

      {prepared && !quoteExpired && (
        <SwapPreparedTxCard
          prepared={prepared}
          swapBusy={swapBusy}
          onExecute={() => void executePreparedMainnetSwap()}
        />
      )}

      {quoteExpired && (
        <div className="space-y-2">
          <p role="status" className="text-sm text-warning">This quote expired. Refresh to get the current rate.</p>
          <Button data-assistant-refresh-quote type="button" className="w-full" disabled={quoteBusy || swapBusy || !canQuote} onClick={() => void getQuote()}>
            <RefreshCw aria-hidden="true" className="h-4 w-4" /> Refresh quote
          </Button>
        </div>
      )}
      {orders.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#16181a] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent">
              Auto-Pilot Orders ({orders.length})
            </span>
            <span className="text-[11px] text-muted-foreground">
              Policy cap: {autoPilotMaxPerTx} USDC / tx
            </span>
          </div>
          <div className="space-y-2">
            {orders.map((ord) => {
              const liveRateNum = rate ? Number(rate.replace(/,/g, "")) : null;
              const samePair = ord.tokenIn === tokenIn && ord.tokenOut === tokenOut;
              const ready = isSwapOrderReady(ord, samePair && Number.isFinite(liveRateNum) ? liveRateNum : null);
              return (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111315] px-3 py-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent">
                        {ord.kind}
                      </span>
                      <span>
                        {ord.amount} {ord.tokenIn} → {ord.tokenOut}
                      </span>
                      {ready && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                          Ready
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {ord.kind === "dca"
                        ? `Every ${ord.intervalHours}h · Runs ${ord.runsCompleted}/${ord.maxRuns ?? "∞"}`
                        : `Target ≥ ${ord.targetRate} ${ord.tokenOut}/${ord.tokenIn}`}
                      {` · ${ord.status}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ord.status !== "completed" && (
                      <button
                        type="button"
                        disabled={swapBusy}
                        onClick={() => {
                          setQuote(null);
                          setPrepared(null);
                          setPendingApproval(null);
                          setPendingOrderId(ord.id);
                          setTokenIn(ord.tokenIn);
                          setTokenOut(ord.tokenOut);
                          setAmount(ord.amount);
                          setOrderMode("instant");
                          setAutoQuote(true);
                          setNotice(`Loaded ${ord.kind.toUpperCase()} order into Instant Swap — click Swap to sign.`);
                        }}
                        className="rounded-lg border border-accent/30 bg-accent/10 px-2 py-1 max-md:min-h-10 text-[11px] font-medium text-accent hover:bg-accent/20"
                      >
                        Run now
                      </button>
                    )}
                    {ord.status !== "completed" && (
                    <button
                      type="button"
                      onClick={() =>
                        updateOrders(
                          orders.map((o) =>
                            o.id === ord.id
                              ? { ...o, status: o.status === "paused" ? "active" : "paused" }
                              : o,
                          ),
                        )
                      }
                      className="rounded-lg border border-white/10 p-1 max-md:min-h-10 max-md:min-w-10 inline-flex items-center justify-center text-muted-foreground hover:text-white"
                      title={ord.status === "paused" ? "Resume order" : "Pause order"}
                      aria-label={ord.status === "paused" ? "Resume order" : "Pause order"}
                    >
                      {ord.status === "paused" ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateOrders(orders.filter((o) => o.id !== ord.id))}
                      className="rounded-lg border border-white/10 p-1 max-md:min-h-10 max-md:min-w-10 inline-flex items-center justify-center text-muted-foreground hover:text-red-400"
                      title="Delete order"
                      aria-label="Delete order"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
