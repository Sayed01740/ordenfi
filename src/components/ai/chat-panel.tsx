"use client";

import { motionIsOn, useMotionOn } from "@/components/theme/motion";
import { reportError } from "@/lib/report-error";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import {
  ArrowUp,
  Bot,
  Loader2,
  Square,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { uid, transactionStatusLabel } from "@/lib/utils";
import { formatErrorMessage } from "@/lib/format-error";
import { bridgeChainForWallet } from "@/lib/bridge-route";
import type { ActionPreview, ChainId, ChatMessage, TransactionRecord } from "@/types";
import { ActionPreviewCard } from "@/components/ai/action-preview";
import {
  executeBridge,
  executeSend,
  executeSwap,
} from "@/lib/client-actions";
import { runAgentStream } from "@/lib/agent-client";
import { toChatHistory } from "@/ai/chat-history";
import { toolLabel } from "@/ai/status-labels";
import { StreamingText } from "@/components/ai/streaming-text";
import { runUnifiedRouteFlow } from "@/blockchain/appkit-service";
import { requireSafeRecipient } from "@/lib/balances-empty";
import { sanitizeAgentText } from "@/lib/sanitize";
import { UnconfirmedSubmissionError } from "@/lib/dapp/arc-confirmation";
import { publishSwapHandoff } from "@/lib/swap-handoff";
import type { Address } from "viem";
import { runMainnetUniswapSwap } from "@/blockchain/uniswap-mainnet-flow";
import { runKyberSwapFlow } from "@/blockchain/kyberswap-service";
import { runLifiBridgeOrSwapFlow } from "@/blockchain/lifi-service";
import { getToken } from "@/lib/dapp/tokens";
import { processAutopilotTurn, type AutopilotDraft } from "@/ai/autopilot-slots";
import {
  createAgentVaultProvider,
  executeAgentVaultSend,
  getStoredAgentVault,
} from "@/sdk/agent-autopilot";
import {
  createCircleVaultProvider,
  executeCircleVaultSend,
  fetchCircleVaultStatus,
  getCachedCircleVault,
} from "@/sdk/circle-autopilot";
import type { AssistantMood } from "@/components/workspace/assistant-robot";
import type { AssistantPlan } from "@/lib/assistant-plan";
import { getKonaSwapContext, type AssistantGuide } from "@/lib/assistant-tools";

function getSuggestions(
  networkMode: "mainnet" | "testnet",
  inputText = "",
  messages: ChatMessage[] = [],
): string[] {
  const isTestnet = networkMode === "testnet";
  const typed = inputText.trim().toLowerCase();
  const lastMsg = messages.length > 1 ? messages[messages.length - 1]?.content?.toLowerCase() || "" : "";
  const ctx = typed || lastMsg;

  if (/\b(swap|convert|exchange|eurc|cirbtc)\b/i.test(ctx)) {
    return [
      "Swap 1 USDC to EURC",
      "Swap 5 USDC to cirBTC",
      "Swap 10 EURC to USDC",
      "Show my balances",
    ];
  }

  if (/\b(bridge|cctp|cross-?chain|base|arbitrum|optimism|ethereum|solana)\b/i.test(ctx)) {
    return isTestnet
      ? [
          "Bridge 5 USDC from Arc Testnet to Base Sepolia",
          "Bridge 5 USDC from Base Sepolia to Arc Testnet",
          "Bridge 5 USDC from Arc Testnet to Ethereum Sepolia",
          "Check transaction status",
        ]
      : [
          "Bridge 5 USDC from Arc to Base",
          "Bridge 10 USDC from Base to Arc",
          "Bridge 5 USDC from Arc to Arbitrum",
          "Check transaction status",
        ];
  }

  if (/\b(send|pay|transfer|batch)\b|0x[a-f0-9]{4,}/i.test(ctx)) {
    return [
      "Send 1 USDC to 0x…",
      "Show my balances",
      "Check transaction status",
      "How do I send USDC?",
    ];
  }

  if (/\b(agent|8004|8183|escrow|register)\b/i.test(ctx)) {
    return [
      "Register an ERC-8004 Agent",
      "Show my balances",
      "What can you do?",
    ];
  }

  return [
    "Show my balances",
    "Swap 1 USDC to EURC",
    isTestnet
      ? "Bridge 5 USDC from Arc Testnet to Base Sepolia"
      : "Bridge 5 USDC from Arc to Base",
    "Send 1 USDC to 0x…",
    "What can you do?",
  ];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderMarkdownish(text: string) {
  // Defense in depth: escape all HTML special characters before applying
  // constrained markdown formatting so payloads like <svg/onload=...> cannot execute.
  const safeText = escapeHtml(sanitizeAgentText(text));
  return safeText.split("\n").map((rawLine, i) => {
    const line = rawLine.trimStart();
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) return <hr key={i} className="my-2 border-border" />;
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    let html = (heading ? `**${heading[1].replace(/\*\*/g, "")}**` : line)
      .replace(/\*\*(.+?)\*\*/g, "<strong class=\"text-foreground font-semibold\">$1</strong>")
      .replace(
        /`([^`]+)`/g,
        '<code class="rounded bg-muted border border-border/60 px-1.5 py-0.5 text-[12px] font-mono text-accent">$1</code>',
      )
      .replace(/(^|[\s(])\*([^*\s](?:[^*]*[^*\s])?)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
    if (/^[•*-] /.test(line)) {
      html = `<span class="text-accent font-medium mr-1.5">•</span>${html.slice(2)}`;
    }
    return (
      <p
        key={i}
        className="min-h-[1.1em] leading-relaxed text-foreground"
        dangerouslySetInnerHTML={{ __html: html || "&nbsp;" }}
      />
    );
  });
}


function isUserWalletRejection(err: unknown): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? (err as { code?: number }).code
      : undefined;
  if (code === 4001) return true;
  const msg = formatErrorMessage(err, "");
  return /user rejected|user denied|rejected the request|cancelled in wallet/i.test(msg);
}

async function executeKonaMainnetSwap(params: {
  amount: string;
  tokenIn: string;
  tokenOut: string;
  walletAddress: string;
  onStatus: (msg: string) => void;
}): Promise<TransactionRecord> {
  const { amount, tokenIn, tokenOut, walletAddress, onStatus } = params;
  const inTok = getToken(tokenIn, true);
  const outTok = getToken(tokenOut, true);
  const hasKnownAddresses =
    inTok.symbol.toUpperCase() === tokenIn.trim().toUpperCase() &&
    outTok.symbol.toUpperCase() === tokenOut.trim().toUpperCase();

  if (hasKnownAddresses) {
    try {
      return await runKyberSwapFlow({
        amount,
        tokenIn,
        tokenOut,
        tokenInAddress: inTok.address as Address,
        tokenInDecimals: inTok.decimals,
        tokenOutAddress: outTok.address as Address,
        tokenOutDecimals: outTok.decimals,
        slippageBps: 50,
        expectedWalletAddress: walletAddress,
        routeLabel: "OrdenFiRouterV3",
        onStatus,
      });
    } catch (err) {
      // Another route would be a second swap if this one may already be on its way.
      if (isUserWalletRejection(err) || err instanceof UnconfirmedSubmissionError) throw err;
    }
  }

  try {
    onStatus("Routing swap via OrdenFiRouterV3 (LI.FI)…");
    return await runLifiBridgeOrSwapFlow({
      amount,
      fromChain: "Arc_Mainnet",
      toChain: "Arc_Mainnet",
      fromToken: tokenIn,
      toToken: tokenOut,
      expectedWalletAddress: walletAddress,
      onStatus,
    });
  } catch (lifiErr) {
    if (isUserWalletRejection(lifiErr) || lifiErr instanceof UnconfirmedSubmissionError) throw lifiErr;
    const uniswapSupported = new Set(["USDC", "EURC", "CIRBTC"]);
    const isUniswapPair =
      uniswapSupported.has(tokenIn.toUpperCase()) &&
      uniswapSupported.has(tokenOut.toUpperCase());
    if (!isUniswapPair) throw lifiErr;
    onStatus("Falling back to Uniswap Universal Router…");
    return await runMainnetUniswapSwap({
      amount,
      tokenIn,
      tokenOut,
      walletAddress,
      onStatus,
    });
  }
}

const OPERATION_TITLES: Record<string, string> = { send: "Send", swap: "Swap", bridge: "Bridge", route: "Bridge & send", deploy: "Agent registration" };

export function ChatPanel({ avatar, assistantName = "Ordenfi assistant", workspaceHeader, tools, onAssistantMoodChange, onTypingChange, onReviewPlan, onGuide, revealReply = false, visible = true }: {
  avatar?: ReactNode;
  assistantName?: string;
  workspaceHeader?: ReactNode;
  tools?: ReactNode;
  onAssistantMoodChange?: (mood: AssistantMood) => void;
  onTypingChange?: (typing: boolean) => void;
  onReviewPlan?: (plan: AssistantPlan) => void;
  onGuide?: (guide: AssistantGuide) => void;
  revealReply?: boolean;
  visible?: boolean;
}) {
  const {
    messages,
    isThinking,
    addMessage,
    setThinking,
    updateLiveOperation,
    addKonaTransaction,
    clearKonaTransaction,
    markPreviewExecuted,
    walletAddress,
    walletChainId,
    networkMode,
    liveBalanceUsdc,
    forceDemo,
    autoPilotEnabled,
    autoPilotMaxPerTx,
    activeSwapDraft,
  } = usePilotStore(useShallow((state) => ({
    messages: state.messages,
    isThinking: state.isThinking,
    addMessage: state.addMessage,
    setThinking: state.setThinking,
    updateLiveOperation: state.updateLiveOperation,
    addKonaTransaction: state.addKonaTransaction,
    clearKonaTransaction: state.clearKonaTransaction,
    markPreviewExecuted: state.markPreviewExecuted,
    walletAddress: state.walletAddress,
    walletChainId: state.walletChainId,
    networkMode: state.networkMode,
    liveBalanceUsdc: state.liveBalanceUsdc,
    forceDemo: state.forceDemo,
    autoPilotEnabled: state.autoPilotEnabled,
    autoPilotMaxPerTx: state.autoPilotMaxPerTx,
    activeSwapDraft: state.activeSwapDraft,
  })));
  const motionOn = useMotionOn();
  const [input, setInput] = useState("");
  const messageInputId = useId();
  const workspace = Boolean(workspaceHeader);
  const swapContext = workspace ? getKonaSwapContext(activeSwapDraft) : null;
  const firstMessage = messages[0];
  const thread = workspace && firstMessage?.role === "assistant" && firstMessage.intent === "unknown"
    ? messages.slice(1)
    : messages;
  const showConversation = !workspace || thread.length > 0 || isThinking;
  const suggestions = useMemo(
    () => getSuggestions(networkMode, input, messages),
    [networkMode, input, messages],
  );
  const [statusLine, setStatusLine] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [replyId, setReplyId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  /** The reply being written right now; null when nothing is streaming. */
  const [partial, setPartial] = useState<string | null>(null);
  /** Set only while a chat reply can be stopped, never during a wallet action. */
  const [stopReply, setStopReply] = useState<(() => void) | null>(null);
  const conversationRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLDivElement>(null);
  const wasVisible = useRef(visible);
  const sendingRef = useRef(false);
  const autopilotDraftRef = useRef<AutopilotDraft | null>(null);
  const mood = chatError ? "error" : statusLine !== null ? "thinking" : replyId ? "reply" : "idle";

  useEffect(() => {
    onAssistantMoodChange?.(mood);
  }, [mood, onAssistantMoodChange]);

  const typing = input.trim().length > 0;
  useEffect(() => {
    onTypingChange?.(typing);
  }, [typing, onTypingChange]);

  useEffect(() => {
    const opened = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!visible) return;
    const conversation = conversationRef.current;
    if (!conversation) return;
    const reply = opened && revealReply ? replyRef.current : null;
    const top = reply ? conversation.scrollTop + reply.getBoundingClientRect().top - conversation.getBoundingClientRect().top - 16 : conversation.scrollHeight;
    conversation.scrollTo({ top, behavior: opened || !motionIsOn() ? "instant" : "smooth" });
  }, [messages, isThinking, statusLine, visible, revealReply]);

  // Follow the reply as it is written, unless the user has scrolled up to read.
  function followReply() {
    const el = conversationRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }

  function explainSwap() {
    if (!swapContext || isThinking || sendingRef.current) return;
    const id = uid("msg");
    const createdAt = new Date().toISOString();
    setChatError(null);
    addMessage({ id: uid("msg"), role: "user", content: "Explain this swap", createdAt });
    addMessage({ id, role: "assistant", content: swapContext.explanation, createdAt });
    setReplyId(id);
  }

  async function executeViaAutoPilotVault(
    preview: ActionPreview,
    isMainnetActive: boolean,
  ): Promise<TransactionRecord> {
    const amt = Number(preview.amount || 0);
    let circleVault = walletAddress
      ? getCachedCircleVault(walletAddress, isMainnetActive)
      : null;
    if (walletAddress && !circleVault) {
      try {
        circleVault = await fetchCircleVaultStatus(walletAddress, isMainnetActive);
      } catch {
        circleVault = null;
      }
    }
    const useCircleDevVault = Boolean(
      walletAddress && circleVault?.configured && circleVault.address,
    );
    const localVault = !useCircleDevVault ? getStoredAgentVault(walletAddress) : null;
    const activeVaultAddress = useCircleDevVault
      ? circleVault!.address!
      : localVault?.address;

    if (!activeVaultAddress) {
      throw new Error(
        "Auto-Pilot Vault is not initialized. Fund your Auto-Pilot Vault in the Auto-Pilot tab first.",
      );
    }
    if (!Number.isFinite(amt) || amt <= 0 || amt > autoPilotMaxPerTx) {
      throw new Error(
        `Amount exceeds Auto-Pilot limit ($${autoPilotMaxPerTx} USDC max/tx). Increase your Auto-Pilot limit or turn Auto-Pilot OFF to use your main wallet.`,
      );
    }

    setStatusLine(
      useCircleDevVault
        ? "Auto-Pilot executing from Circle Vault (no popup)…"
        : "Auto-Pilot executing from Agent Vault (no popup)…",
    );

    const defaultArcChain = isMainnetActive ? "Arc_Mainnet" : "Arc_Testnet";
    const defaultPeerChain = isMainnetActive ? "Base" : "Base_Sepolia";
    const isArcId = (c?: string) => c === "Arc" || c === "Arc_Mainnet" || c === "Arc_Testnet";
    const arcOr = (c: string | undefined, fallback: string) =>
      isArcId(c) ? defaultArcChain : c || fallback;
    const peerOr = (c: string | undefined) => {
      return c ? bridgeChainForWallet(c as ChainId, isMainnetActive) : defaultPeerChain;
    };

    if (
      preview.type === "send" &&
      (!preview.tokenOut || preview.tokenOut.toUpperCase() === (preview.token || "USDC").toUpperCase()) &&
      (preview.token || "USDC").toUpperCase() === "USDC"
    ) {
      const recipient = requireSafeRecipient(preview.recipient, preview.recipientLabel);
      const res = useCircleDevVault
        ? await executeCircleVaultSend({
            ownerAddress: walletAddress!,
            recipient: recipient as `0x${string}`,
            amount: preview.amount || "0",
            isMainnet: isMainnetActive,
          })
        : await executeAgentVaultSend({
            ownerAddress: walletAddress,
            recipient: recipient as `0x${string}`,
            amount: preview.amount || "0",
            isMainnet: isMainnetActive,
          });
      return {
        id: `tx_${Math.random().toString(36).slice(2, 11)}`,
        type: "send",
        status: "success",
        amount: preview.amount || "0",
        token: "USDC",
        fromChain: defaultArcChain,
        toChain: defaultArcChain,
        recipient,
        feeUsd: 0.001,
        txHash: res.txHash,
        explorerUrl: res.explorerUrl,
        createdAt: new Date().toISOString(),
        message: `Auto-Pilot sent ${preview.amount} USDC from ${useCircleDevVault ? "Circle Vault" : "Agent Vault"}`,
        executionMode: "live",
        steps: [
          {
            name: useCircleDevVault ? "Circle Vault Send" : "Agent Vault Send",
            state: "success",
            txHash: res.txHash,
          },
        ],
      };
    }

    const activeMod = await import("@/sdk/active-wallet");
    const prevProvider = activeMod.getActiveProvider();
    const prevMeta = activeMod.getActiveWalletMeta();
    const vaultProvider = useCircleDevVault
      ? createCircleVaultProvider(walletAddress!, activeVaultAddress, isMainnetActive)
      : createAgentVaultProvider(walletAddress, isMainnetActive);
    activeMod.setActiveProvider(vaultProvider, {
      uuid: useCircleDevVault ? "circle-dev-vault" : "agent-vault",
      name: useCircleDevVault ? "Circle Auto-Pilot Vault" : "Kona Agent Vault",
      address: activeVaultAddress.toLowerCase(),
    });

    try {
      if (preview.type === "send") {
        const recipient = requireSafeRecipient(preview.recipient, preview.recipientLabel);
        return await executeSend({
          amount: preview.amount || "0",
          token: preview.token || "USDC",
          deliverToken: preview.tokenOut,
          chain: arcOr(preview.toChain, defaultArcChain) as never,
          recipient,
          recipientLabel: preview.recipientLabel,
          preferLive: true,
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
        });
      }
      if (preview.type === "swap") {
        const tokenIn = preview.token || "USDC";
        const tokenOut = preview.tokenOut || "EURC";
        if (isMainnetActive) {
          return await executeKonaMainnetSwap({
            amount: preview.amount || "1",
            tokenIn,
            tokenOut,
            walletAddress: activeVaultAddress,
            onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
          });
        }
        return await executeSwap({
          amount: preview.amount || "1",
          tokenIn,
          tokenOut,
          chain: "Arc_Testnet",
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
        });
      }
      if (preview.type === "bridge") {
        // The spending limit is counted in USDC, so it cannot cap another token.
        if ((preview.token || "USDC") !== "USDC") {
          throw new Error("Auto-Pilot bridges USDC only. Turn Auto-Pilot off to bridge " + preview.token + " from your own wallet.");
        }
        return await executeBridge({
          amount: preview.amount || "1",
          fromChain: (preview.fromChain ? (isArcId(preview.fromChain) ? defaultArcChain : peerOr(preview.fromChain)) : defaultArcChain) as never,
          toChain: (preview.toChain ? (isArcId(preview.toChain) ? defaultArcChain : peerOr(preview.toChain)) : defaultPeerChain) as never,
          token: preview.token || "USDC",
          bridgeMode: "auto-relayer",
          preferLive: true,
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
        });
      }
      throw new Error(`Auto-Pilot does not support action type "${preview.type}". Turn Auto-Pilot OFF to confirm manually.`);
    } finally {
      if (prevProvider && prevMeta) {
        activeMod.setActiveProvider(prevProvider, prevMeta);
      }
    }
  }

  async function send(text: string, execute = false) {
    const content = text.trim();
    if (!content || isThinking || sendingRef.current) return;

    sendingRef.current = true;
    setChatError(null);
    setReplyId(null);
    const userMsg: ChatMessage = {
      id: uid("msg"),
      role: "user",
      content,
      createdAt: new Date().toISOString(),
    };
    addMessage(userMsg);
    setInput("");
    setThinking(true);

    // Opt-in Auto-Pilot mode: ONLY runs when explicitly enabled by the user
    if (autoPilotEnabled && !execute) {
      const isMainnetActive =
        walletChainId === 5042
          ? true
          : walletChainId === 5042002
            ? false
            : networkMode === "mainnet";
      const turn = processAutopilotTurn(content, autopilotDraftRef.current, isMainnetActive);

      if (turn.status === "cancelled") {
        autopilotDraftRef.current = null;
        const msgId = uid("msg");
        addMessage({
          id: msgId,
          role: "assistant",
          content: turn.reply,
          createdAt: new Date().toISOString(),
        });
        setReplyId(msgId);
        setThinking(false);
        sendingRef.current = false;
        return;
      }

      if (turn.status === "ask") {
        autopilotDraftRef.current = turn.draft;
        const msgId = uid("msg");
        addMessage({
          id: msgId,
          role: "assistant",
          content: turn.reply,
          createdAt: new Date().toISOString(),
        });
        setReplyId(msgId);
        setThinking(false);
        sendingRef.current = false;
        return;
      }

      if (turn.status === "ready") {
        autopilotDraftRef.current = null;
        try {
          const tx = await executeViaAutoPilotVault(turn.preview, isMainnetActive);

          addKonaTransaction(tx);
          const msgId = uid("msg");
          addMessage({
            id: msgId,
            role: "assistant",
            content: [
              `${tx.status === "success" ? "✅ **Auto-Pilot Executed" : "⏳ **Auto-Pilot sent, waiting for confirmation"} (${isMainnetActive ? "Arc Mainnet" : "Arc Testnet"})**`,
              "",
              `• **Action:** ${turn.preview.title}`,
              `• **Amount:** ${tx.amount} ${tx.token}${tx.tokenOut ? ` → ${tx.tokenOut}` : ""}`,
              tx.txHash ? `• **Tx Hash:** \`${tx.txHash}\`` : "",
              tx.explorerUrl ? `• **Explorer:** ${tx.explorerUrl}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
            createdAt: new Date().toISOString(),
            transactionId: tx.id,
          });
          setReplyId(msgId);
        } catch (err) {
          reportError("vault", err);
          const msg = formatErrorMessage(err, "Auto-Pilot could not complete.");
          setChatError(`Auto-Pilot could not complete: ${msg}`);
          const msgId = uid("msg");
          addMessage({
            id: msgId,
            role: "assistant",
            content: `**Auto-Pilot could not complete (no wallet popup sent)**\n\n${msg}`,
            createdAt: new Date().toISOString(),
          });
          setReplyId(msgId);
        } finally {
          setThinking(false);
          setStatusLine(null);
          sendingRef.current = false;
        }
        return;
      }
    }
    setStatusLine("Thinking…");
    const aborter = new AbortController();
    if (!execute) setStopReply(() => () => aborter.abort());

    const wallet = {
      address: walletAddress,
      chainId: walletChainId,
      liveBalanceUsdc,
      forceDemo,
      networkMode,
    };

    try {
      let finalMsg: ChatMessage | undefined;
      let pendingPreview: ActionPreview | undefined;
      let lastContent = "";
      const trace: Array<{ name: string; summary: string; ok: boolean }> = [];
      let sawError = false;

      const result = await runAgentStream({
        message: content,
        execute,
        history: toChatHistory(messages),
        signal: aborter.signal,
        confirmed: execute, // confirm gate: only true after UI Confirm & execute
        wallet,
        handlers: {
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
          onTool: (name, summary, ok) => {
            trace.push({ name, summary: summary || "", ok });
          },
          onPartial: (text) => {
            if (aborter.signal.aborted) return;
            lastContent = text;
            setPartial(text);
          },
          onConfirm: (preview) => {
            pendingPreview = preview;
          },
          onMessage: (text, preview) => {
            lastContent = text;
            if (preview) pendingPreview = preview;
          },
          onTransaction: (tx) => {
            // Prefer store write once in onDone; keep latest for fallback
            void tx;
          },
          onDone: (message, transaction) => {
            finalMsg = {
              ...message,
              content: message.content || lastContent,
              actionPreview: message.actionPreview || pendingPreview,
              toolTrace: trace.length ? trace : message.toolTrace,
            };
            if (transaction) {
              // Always surface activity — live preferred; allow demo in UI if live fails policy
              try {
                addKonaTransaction(transaction);
              } catch {
                /* store may reject demo in live-only mode */
              }
            }
          },
          onError: (err) => {
            sawError = true;
            setChatError(`Agent error: ${err}`);
            addMessage({
              id: uid("msg"),
              role: "assistant",
              content: `**Agent error:** ${err}\n\nTip: Connect your wallet first, then try again. For payments, confirm the plan before executing.`,
              createdAt: new Date().toISOString(),
            });
          },
        },
      });

      setPartial(null);
      setStopReply(null);

      if (aborter.signal.aborted && !finalMsg) {
        const id = uid("msg");
        addMessage({ id, role: "assistant", content: lastContent || "Stopped.", createdAt: new Date().toISOString() });
        setReplyId(id);
        return;
      }

      if (!finalMsg && result.message) {
        finalMsg = {
          ...result.message,
          actionPreview: result.message.actionPreview || pendingPreview,
          toolTrace: trace.length ? trace : result.message.toolTrace,
        };
        if (result.transaction) {
          try {
            addKonaTransaction(result.transaction);
          } catch {
            /* ignore */
          }
        }
      }

      if (finalMsg) {
        addMessage(finalMsg);
        if (!sawError) setReplyId(finalMsg.id);
      } else if (!sawError) {
        const id = uid("msg");
        if (lastContent) setReplyId(id);
        if (!lastContent) setChatError("The assistant could not complete that request. Try asking again.");
        finalMsg = {
          id,
          role: "assistant",
          content:
            lastContent ||
            "I could not complete that request. Try: **Show my balances**, **Swap 1 USDC to EURC**, or **Bridge 5 USDC from Arc to Base**.",
          createdAt: new Date().toISOString(),
          toolTrace: trace,
          actionPreview: pendingPreview,
        };
        addMessage(finalMsg);
      }

      // Auto-trigger wallet signature only when the user's prompt was explicit and the plan is complete
      const parsedPrompt = (await import("@/ai/intent")).parseIntent(content);
      const explicitMoneyPrompt =
        parsedPrompt.type === "swap" ||
        parsedPrompt.type === "bridge" ||
        parsedPrompt.type === "send" ||
        parsedPrompt.type === "route";
      const autoPreview =
        !sawError && !execute && !autoPilotEnabled && explicitMoneyPrompt
          ? finalMsg?.actionPreview
          : undefined;
      if (autoPreview?.canExecute && !autoPreview.executed && autoPreview.requiresWallet !== false && finalMsg) {
        const activeMeta = (await import("@/sdk/active-wallet")).getActiveWalletMeta();
        if (walletAddress || activeMeta?.address) {
          sendingRef.current = false;
          setThinking(false);
          void executePreview(finalMsg.id, autoPreview, { bypassBusyCheck: true });
          return;
        }
      }
    } catch (e) {
      reportError("kona", e);
      setChatError(`Agent failed: ${e instanceof Error ? e.message : "unknown error"}. See the conversation for retry guidance.`);
      addMessage({
        id: uid("msg"),
        role: "assistant",
        content: `Agent failed: ${e instanceof Error ? e.message : "unknown error"}. Retry with a short command like **Show my balances**.`,
        createdAt: new Date().toISOString(),
      });
    } finally {
      setThinking(false);
      setStatusLine(null);
      setPartial(null);
      setStopReply(null);
      sendingRef.current = false;
    }
  }

  /**
   * Run the planned action directly (do NOT re-chat).
   * Re-parsing "Swap 5 USDC…" often failed to open the wallet; execute* hits App Kit / viem.
   */
  async function executePreview(
    messageId: string,
    preview: ActionPreview,
    opts?: { bypassBusyCheck?: boolean },
  ) {
    if (preview.executed || !preview.canExecute) return;
    if (!opts?.bypassBusyCheck && (isThinking || sendingRef.current)) return;

    setChatError(null);
    setReplyId(null);
    const activeMeta = (await import("@/sdk/active-wallet")).getActiveWalletMeta();
    const effectiveAddress = walletAddress || activeMeta?.address;
    const isMainnetActive =
      walletChainId === 5042
        ? true
        : walletChainId === 5042002
          ? false
          : networkMode === "mainnet";
    const defaultArcChain = isMainnetActive ? "Arc_Mainnet" : "Arc_Testnet";
    const defaultPeerChain = isMainnetActive ? "Base" : "Base_Sepolia";
    const defaultArcLabel = isMainnetActive ? "Arc Mainnet" : "Arc Testnet";

    if (!effectiveAddress && preview.requiresWallet !== false) {
      setChatError(`Connect your wallet, switch to ${defaultArcLabel}, then confirm the action again.`);
      addMessage({
        id: uid("msg"),
        role: "assistant",
        content:
          `**Connect your wallet first**, switch to **${defaultArcLabel}**, then press **Confirm & open wallet** again.`,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    const movesMoney = ["send", "swap", "bridge", "route"].includes(preview.type);
    if (movesMoney && !(Number(preview.amount) > 0)) {
      setChatError("This action has no amount. Tell Kona how much you want to move.");
      return;
    }

    sendingRef.current = true;
    clearKonaTransaction();
    setThinking(true, {
      title: OPERATION_TITLES[preview.type] ?? preview.title,
      ...(movesMoney ? { amount: preview.amount, token: preview.token || "USDC", tokenOut: preview.tokenOut } : {}),
    });
    setStatusLine(
      preview.type === "swap"
        ? "Executing swap — check your wallet…"
        : "Requesting wallet signature…"
    );

    try {
      let tx;
      const amount = preview.amount || "0";

      if (autoPilotEnabled && ["send", "swap", "bridge"].includes(preview.type)) {
        tx = await executeViaAutoPilotVault(preview, isMainnetActive);
      } else {

      // The connected wallet network is the source of truth: if the model/LLM
      // picked the "other" Arc network, snap it to the one the wallet is on.
      const isArcId = (c?: string) => c === "Arc" || c === "Arc_Mainnet" || c === "Arc_Testnet";
      const arcOr = (c: string | undefined, fallback: string) =>
        isArcId(c) ? defaultArcChain : c || fallback;
      const peerOr = (c: string | undefined) => {
        return c ? bridgeChainForWallet(c as ChainId, isMainnetActive) : defaultPeerChain;
      };

      if (preview.type === "swap") {
        if (defaultArcChain === "Arc_Mainnet") {
          const tokenIn = preview.token || "USDC";
          const tokenOut = preview.tokenOut || "EURC";
          try {
            tx = await executeKonaMainnetSwap({
              amount,
              tokenIn,
              tokenOut,
              walletAddress: effectiveAddress as string,
              onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
            });
          } catch (swapErr) {
            if (swapErr instanceof UnconfirmedSubmissionError) throw swapErr;
            // Fall back to the Swap tab (pre-filled + live quote) so the user can finish manually.
            publishSwapHandoff({
              amount,
              tokenIn,
              tokenOut,
              autoQuote: true,
            });
            const msg = formatErrorMessage(swapErr, "Swap failed.");
            throw new Error(
              `${msg}\n\nI also opened the Swap tab with your swap pre-filled so you can retry there.`,
            );
          }
        } else {
          tx = await executeSwap({
            amount,
            tokenIn: preview.token || "USDC",
            tokenOut: preview.tokenOut || "EURC",
            chain: defaultArcChain,
            onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
          });
        }
      } else if (preview.type === "send") {
        const recipient = requireSafeRecipient(
          preview.recipient,
          preview.recipientLabel,
        );
        tx = await executeSend({
          amount,
          token: preview.token || "USDC",
          deliverToken: preview.tokenOut,
          chain: arcOr(preview.toChain, defaultArcChain) as never,
          recipient,
          recipientLabel: preview.recipientLabel,
          preferLive: true,
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
        });
      } else if (preview.type === "bridge") {
        tx = await executeBridge({
          amount,
          fromChain: (preview.fromChain ? (isArcId(preview.fromChain) ? defaultArcChain : peerOr(preview.fromChain)) : defaultArcChain) as never,
          toChain: (preview.toChain ? (isArcId(preview.toChain) ? defaultArcChain : peerOr(preview.toChain)) : defaultPeerChain) as never,
          token: preview.token || "USDC",
          bridgeMode: "auto-relayer",
          preferLive: true,
          onStatus: (m) => { setStatusLine(m); updateLiveOperation(m); },
        });
      } else if (preview.type === "route") {
        const recipient = requireSafeRecipient(
          preview.recipient,
          preview.recipientLabel,
        );
        tx = await runUnifiedRouteFlow({
          amount,
          token: "USDC",
          fromChain: peerOr(preview.fromChain) as never,
          recipient,
          recipientLabel: preview.recipientLabel,
        });
      } else if (preview.type === "deploy") {
        // Real ERC-8004 registration on active Arc network — never fabricate a hash.
        const { registerErc8004Agent } = await import("@/lib/erc8004");
        const result = await registerErc8004Agent();
        const deployTx: TransactionRecord = {
          id: `tx_${Math.random().toString(36).slice(2, 11)}`,
          type: "deploy" as TransactionRecord["type"],
          status: "success",
          amount: "0",
          token: "USDC",
          fromChain: defaultArcChain,
          toChain: defaultArcChain,
          feeUsd: 0.05,
          steps: [
            { name: "Prepare Payload", state: "success" },
            {
              name: "Sign & Execute",
              state: "success",
              txHash: result.txHash,
            },
          ],
          txHash: result.txHash,
          explorerUrl: result.explorerUrl,
          createdAt: new Date().toISOString(),
          message: preview.summary || `Agent registered successfully`,
          executionMode: "live",
        };
        tx = deployTx;
      } else {
        throw new Error(`Unsupported action type: ${preview.type}`);
      }
      }

      if (tx.status !== "error") {
        markPreviewExecuted(messageId);
      }
      addKonaTransaction(tx);
      if (tx.status === "error") setChatError(`${preview.title} failed. See the conversation and activity timeline for details.`);
      addMessage({
        id: uid("msg"),
        role: "assistant",
        content: [
          tx.status === "success"
            ? `✅ **${preview.title} completed**`
            : `**${preview.title}** status: ${transactionStatusLabel(tx.status)}`,
          "",
          `${tx.amount} ${tx.token}${tx.tokenOut ? ` → ${tx.tokenOut}` : ""}`,
          tx.txHash ? `Tx: \`${tx.txHash}\`` : "",
          tx.explorerUrl ? `Explorer: ${tx.explorerUrl}` : "",
          tx.message || "",
        ]
          .filter(Boolean)
          .join("\n"),
        createdAt: new Date().toISOString(),
        transactionId: tx.id,
      });
    } catch (e) {
      reportError("kona-action", e);
      const err = formatErrorMessage(e, "Transaction failed.");
      setChatError(`Could not complete ${preview.title}: ${err}`);
      addMessage({
        id: uid("msg"),
        role: "assistant",
        content: [
          `**Could not complete ${preview.title}**`,
          "",
          err,
          "",
          preview.type === "swap"
            ? `Swap needs: ${defaultArcLabel} selected in your wallet and sufficient token balance for the trade & USDC gas.`
            : `Check wallet connection, ${defaultArcLabel} network, and funds.`,
        ].join("\n"),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setThinking(false);
      setStatusLine(null);
      sendingRef.current = false;
    }
  }

  return (
    <MotionConfig reducedMotion={motionOn ? "never" : "always"}><div
      className={workspace ? "kona-chat flex min-h-0 flex-col overflow-hidden" : "ordenfi-chat flex h-full min-h-0 flex-col overflow-hidden"}
    >

      <p role="status" aria-atomic="true" className="sr-only">
        {isThinking ? "Agent working. Please wait." : !chatError && thread.at(-1)?.role === "assistant" ? `Agent message ${thread.length} is available in the conversation.` : ""}
      </p>
      <p role="alert" aria-atomic="true" className="sr-only">{chatError}</p>
      {workspaceHeader ?? <div className="ordenfi-chat-header flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {avatar}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2>{!avatar && <Bot aria-hidden="true" className="h-4 w-4" />} {assistantName}</h2>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-medium leading-none ${
                (walletChainId === 5042 || (walletChainId !== 5042002 && networkMode === "mainnet"))
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
              }`}>
                {(walletChainId === 5042 || (walletChainId !== 5042002 && networkMode === "mainnet")) ? "Arc Mainnet" : "Arc Testnet"}
              </span>
            </div>
            <p className="truncate">
              {mood === "thinking"
                ? "Working on your request…"
                : autoPilotEnabled
                  ? `Auto-Pilot active · $${autoPilotMaxPerTx} USDC/tx cap`
                  : "Plan first. Confirm in your wallet."}
            </p>
          </div>
        </div>
      </div>}

      {tools}

      {swapContext && (
        <div className="kona-swap-context">
          <span>Current swap</span>
          <span>{swapContext.label}</span>
        </div>
      )}

      <div ref={conversationRef} role="region" aria-label="Agent conversation" hidden={!showConversation} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin p-4 space-y-4 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset">
        {!workspace && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center space-y-3.5 px-4 py-12 animate-fade-in">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/15 ring-1 ring-accent/30  shadow-accent/10">
              <Zap className="h-6 w-6 text-accent" />
            </div>

            <div className="space-y-1 max-w-sm">
              <h3 className="text-base font-semibold text-foreground tracking-tight">AI Financial Operator</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Manage transfers, swaps, and cross-chain operations with natural language. Every transaction requires your wallet confirmation before execution.
              </p>
            </div>
          </div>
        )}

        <AnimatePresence initial={false}>
          {thread.map((m) => (
            <motion.div
              key={m.id}
              ref={m.id === replyId ? replyRef : undefined}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex w-full min-w-0 ${m.role === "user" ? "justify-end" : "justify-start"
                }`}
            >
              <div
                className={
                  m.role === "user"
                    ? "max-w-[90%] min-w-0 rounded-2xl rounded-br-md bg-accent/15 border border-accent/30 px-4 py-3 text-sm text-foreground shadow-sm"
                    : "max-w-[95%] min-w-0 rounded-2xl rounded-bl-md bg-card border border-border px-4 py-3 text-sm space-y-3 text-foreground shadow-md"
                }
              >
                <div className="text-foreground break-words [overflow-wrap:anywhere]">{renderMarkdownish(m.content)}</div>

                {m.toolTrace && m.toolTrace.length > 0 && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none py-1 hover:text-foreground">Details</summary>
                    <ul className="mt-1 space-y-1">
                      {m.toolTrace.slice(0, 8).map((t, i) => (
                        <li key={`${t.name}-${i}`} className={t.ok ? undefined : "text-red-400"}>
                          {toolLabel(t.name)}
                          {t.summary ? `: ${t.summary}` : t.ok ? "" : ": did not work"}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {m.codeBlocks?.map((block, i) => (
                  <div
                    key={i}
                    className="overflow-hidden rounded-xl border border-border bg-background"
                  >
                    <div className="flex items-center justify-between border-b border-border px-3 py-1.5 text-xs text-muted-foreground">
                      <span>{block.filename || block.language}</span>
                      <span className="text-xs font-mono lowercase">
                        {block.language}
                      </span>
                    </div>
                    <pre className="overflow-x-auto p-3 text-[12px] leading-relaxed text-foreground font-mono">
                      <code>{block.code}</code>
                    </pre>
                  </div>
                ))}

                {m.actionPreview && (
                  <ActionPreviewCard
                    preview={m.actionPreview}
                    busy={isThinking}
                    onReviewPlan={onReviewPlan}
                    onGuide={onGuide}
                    onExecute={() => executePreview(m.id, m.actionPreview!)}
                  />
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {isThinking && partial && (
          <div className="flex w-full min-w-0 justify-start">
            <div className="max-w-[95%] min-w-0 rounded-2xl rounded-bl-md bg-card border border-border px-4 py-3 text-sm text-foreground shadow-md break-words [overflow-wrap:anywhere]">
              <StreamingText text={partial} instant={Boolean(reduceMotion)} render={renderMarkdownish} onGrow={followReply} />
            </div>
          </div>
        )}

        {isThinking && !partial && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="flex items-center gap-2 px-1 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            {statusLine || "Thinking…"}
          </motion.div>
        )}
      </div>

      <div className={workspace ? "kona-composer" : "border-t border-white/[0.06] bg-white/[0.015] p-2.5 sm:p-3.5 space-y-2 shrink-0"}>
        {workspace ? !showConversation && (
          <Button type="button" variant="outline" size="sm" onClick={swapContext ? explainSwap : () => void send("Show my balances")}>
            {swapContext ? "Explain this swap" : "Show my balances"}
          </Button>
        ) : <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={isThinking}
              onClick={() => send(s)}
              className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 min-h-8 flex items-center justify-center text-xs font-medium text-foreground/90 hover:text-accent hover:border-accent/40 hover:bg-accent/10 transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className={workspace ? "kona-message-form" : "flex items-end gap-2 rounded-2xl border border-white/[0.1] bg-muted/70 px-3 py-2 focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/30 transition-colors"}
        >
          <div className="relative flex-1">
            <label htmlFor={messageInputId} className="sr-only">{workspace ? "Message Kona" : "Message the AI Operator"}</label>
            <textarea
              id={messageInputId}
              aria-describedby={`${messageInputId}-hint`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              }}
              rows={workspace ? 1 : 2}
              placeholder={workspace ? "Message Kona…" : autoPilotEnabled ? "Tell Kona what to swap, send, or bridge…" : "Ask Kona to swap, send, or bridge…"}
              className="w-full resize-none bg-transparent px-1 py-1.5 text-base sm:text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
            />
          </div>
          {stopReply ? <Button
            type="button"
            aria-label="Stop reply"
            size="icon"
            variant={workspace ? "secondary" : "default"}
            onClick={stopReply}
            className="h-9 w-9 shrink-0 rounded-xl"
          >
            <Square aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
          </Button> : <Button
            type="submit"
            aria-label="Send message"
            size="icon"
            variant={workspace ? "secondary" : "default"}
            disabled={!input.trim() || isThinking}
            className="h-9 w-9 shrink-0 rounded-xl"
          >
            {isThinking ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <ArrowUp aria-hidden="true" className="h-4 w-4" />
            )}
          </Button>}
        </form>
        <p id={`${messageInputId}-hint`} className="sr-only">Enter to send. Shift+Enter for a new line.</p>
        {workspace ? (
          <div className="kona-chat-status">
            <span data-active={autoPilotEnabled}>Auto-Pilot {autoPilotEnabled ? "on" : "off"}</span>
            <span>{autoPilotEnabled ? `${autoPilotMaxPerTx} USDC per transaction` : "Confirm in wallet"}</span>
          </div>
        ) : <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-1">
          <Zap className={`h-3 w-3 ${autoPilotEnabled ? "text-emerald-400" : "text-accent"}`} />
          {autoPilotEnabled ? (
            <span className="text-emerald-300/90">Auto-Pilot active · Agent Vault (up to ${autoPilotMaxPerTx} USDC/tx)</span>
          ) : (
            <span>Manual confirm · Wallet signs every move</span>
          )}
        </div>}
      </div>

    </div></MotionConfig>
  );
}
