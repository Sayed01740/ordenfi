"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, ChevronDown, X } from "lucide-react";
import { ASSISTANT_PLAN_EVENT, type AssistantPlan } from "@/lib/assistant-plan";
import { assistantNetworkConflict, assistantReceipt, getKonaDockView, guideTo, type AssistantGuide, type KonaView } from "@/lib/assistant-tools";
import type { PaymentChain } from "@/lib/payment-tools";
import { usePilotStore } from "@/store/pilot-store";
import { AssistantRobot, type AssistantMood } from "./assistant-robot";
import { AssistantNetworkNotice, AssistantQuoteNotice, AssistantTransactionCard, transactionStatus } from "./assistant-toolbelt";
import { useAssistantWorkspace } from "./assistant-workspace-context";
import { KonaViewToggle } from "./kona-view-toggle";
import styles from "./assistant-robot.module.css";
import identity from "./kona-identity.json";

/** Kona's chat comes after the page itself, so the money tools are ready first. */
const ChatPanel = dynamic(
  () => import("@/components/ai/chat-panel").then((m) => m.ChatPanel).catch(() => ChatMissing),
  { ssr: false, loading: () => <p role="status" className="p-5 text-sm text-muted-foreground">Opening Kona…</p> },
);

function ChatMissing() {
  return <p role="alert" className="p-5 text-sm text-warning">Kona could not load. Check your connection and reload the page.</p>;
}

const launcherDescription: Record<AssistantMood, string> = {
  idle: "AI assistant",
  thinking: "Working on your request…",
  reply: "Reply ready",
  error: "Check the conversation",
};

export function WorkspaceAssistant({ view, onViewChange, onBack, requestChain, onSwitchNetwork, switchingNetwork, switchError }: {
  view: KonaView;
  onViewChange: (view: KonaView) => void;
  onBack: () => void;
  requestChain?: PaymentChain;
  onSwitchNetwork: (target: "mainnet" | "testnet") => void;
  switchingNetwork: boolean;
  switchError?: string | null;
}) {
  const visible = view !== "closed";
  const [mood, setMood] = useState<AssistantMood>("idle");
  const [unreadReply, setUnreadReply] = useState(false);
  const [revealReply, setRevealReply] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const guideTimer = useRef<number | undefined>(undefined);
  const latestVisibility = useRef(false);
  const surfaceRef = useRef<HTMLElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const { planChain, quoteExpired } = useAssistantWorkspace() ?? {};
  const walletAddress = usePilotStore(state => state.walletAddress);
  const walletChainId = usePilotStore(state => state.walletChainId);
  const networkMode = usePilotStore(state => state.networkMode);
  const busy = usePilotStore(state => state.isThinking);
  const tx = usePilotStore(state => state.transactions.find(item => item.id === state.konaTxId));
  const planConflict = assistantNetworkConflict(planChain, Boolean(walletAddress), walletChainId, networkMode);
  const requestConflict = assistantNetworkConflict(requestChain, Boolean(walletAddress), walletChainId, networkMode);
  const networkConflict = planConflict ?? requestConflict;
  const requiredChain = planConflict ? planChain : requestChain;
  const status = tx ? transactionStatus(tx) : undefined;
  const pending = Boolean(tx && tx.executionMode !== "demo" && tx.status !== "success" && tx.status !== "error" && tx.status !== "retryable");
  const signal = networkConflict ? "network" : quoteExpired ? "expired" : pending ? "pending" : undefined;
  const receipt = tx?.status === "success" ? assistantReceipt(tx) : null;
  const receiptReady = Boolean(receipt && (tx?.type !== "bridge" || receipt.scope === "Destination receipt"));

  function showGuide(guide: AssistantGuide) {
    revealWorkspace();
    setGuiding(true);
    window.clearTimeout(guideTimer.current);
    guideTimer.current = window.setTimeout(() => setGuiding(false), 500);
    guideTo(guide);
  }

  useEffect(() => () => window.clearTimeout(guideTimer.current), []);

  function revealWorkspace() {
    if (view === "full" || window.matchMedia("(max-width: 1023px)").matches) {
      latestVisibility.current = false;
      onViewChange("closed");
    }
  }

  function changeView(next: KonaView) {
    const opening = next !== "closed";
    moveFocus.current = true;
    latestVisibility.current = opening;
    setRevealReply(opening && !visible && unreadReply);
    if (opening) setUnreadReply(false);
    onViewChange(next);
  }

  const updateMood = useCallback((next: AssistantMood) => {
    setMood(next);
    if (next === "reply" && !latestVisibility.current) setUnreadReply(true);
  }, []);

  function trackPointer(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const launcher = event.currentTarget;
    const face = launcher.firstElementChild?.getBoundingClientRect();
    if (!face) return;
    const clamp = (n: number) => Math.max(-4, Math.min(4, n));
    launcher.style.setProperty("--gaze-x", `${clamp((event.clientX - face.left - face.width / 2) / 8)}px`);
    launcher.style.setProperty("--gaze-y", `${clamp((event.clientY - face.top - face.height / 2) / 9)}px`);
  }

  function resetGaze(event: PointerEvent<HTMLButtonElement>) {
    event.currentTarget.style.removeProperty("--gaze-x");
    event.currentTarget.style.removeProperty("--gaze-y");
  }

  const launcherMood = mood === "reply" && !unreadReply ? "idle" : mood;
  const launcherStatus = launcherMood !== "idle" ? launcherDescription[launcherMood] :
    networkConflict ? "Network mismatch" : quoteExpired ? "Swap quote expired" : status ?? launcherDescription.idle;
  const launcherTone = unreadReply ? "reply" : launcherMood === "idle" && (networkConflict || quoteExpired) ? "warning" : undefined;
  useEffect(() => {
    latestVisibility.current = visible;
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (visible ? surfaceRef.current : restoreRef.current)?.focus({ preventScroll: true });
    if (view === "full") window.scrollTo({ top: 0, behavior: "instant" });
  }, [view, visible]);

  return (
    <aside className="operations-assistant-column" data-workspace-assistant aria-label="AI assistant">
      {(view === "closed" || view === "popup") && (
        <button
          ref={restoreRef}
          data-assistant-restore
          type="button"
          className={styles.launcher}
          onClick={() => changeView(visible ? "closed" : "popup")}
          onPointerMove={trackPointer}
          onPointerLeave={resetGaze}
          aria-label={visible ? "Hide Kona" : "Ask Kona"}
          aria-describedby="assistant-launcher-status"
          aria-expanded={visible}
          aria-controls="workspace-assistant"
        >
          <AssistantRobot mood={launcherMood === "idle" && receiptReady ? "reply" : launcherMood} unread={unreadReply} docked={visible} guiding={guiding} receipt={receiptReady} signal={unreadReply ? undefined : signal} />
          <span className={styles.launcherCopy} data-tone={launcherTone}>
            <strong>{identity.name}</strong>
            <span id="assistant-launcher-status" aria-live="polite">{launcherStatus}</span>
          </span>
          <ChevronDown aria-hidden="true" size={16} />
        </button>
      )}
      <section
        id="workspace-assistant"
        ref={surfaceRef}
        hidden={!visible}
        tabIndex={-1}
        className="kona-surface"
        aria-labelledby="kona-chat-heading"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing) {
            event.preventDefault();
            changeView("closed");
          }
        }}
      >
        <ChatPanel
          assistantName={identity.name}
          workspaceHeader={
            <header className="kona-chat-header">
              <div className="kona-chat-identity">
                {(view === "full" || view === "docked") && (
                  <AssistantRobot mood={mood === "idle" && receiptReady ? "reply" : mood} docked guiding={guiding} receipt={receiptReady} signal={signal} />
                )}
                <h2 id="kona-chat-heading">{identity.name}</h2>
              </div>
              <div role="group" aria-label="Kona view controls" className="kona-view-controls">
                {view === "full" ? (
                  <button type="button" className="kona-back-control" onClick={() => { moveFocus.current = true; onBack(); }}>
                    <ArrowLeft size={16} aria-hidden="true" /> <span>Back to workspace</span>
                  </button>
                ) : (
                  <KonaViewToggle docked={view === "docked"} onDockChange={docked => onViewChange(getKonaDockView(docked))} />
                )}
                <button type="button" title="Close chat" aria-label="Close chat" onClick={() => changeView("closed")}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            </header>
          }
          tools={visible && (networkConflict || quoteExpired || tx) ? (
            <div role="region" aria-label="Assistant tools and live status" className="kona-live-status scrollbar-thin">
              {networkConflict && (
                <AssistantNetworkNotice
                  {...networkConflict}
                  busy={switchingNetwork || busy}
                  error={switchError}
                  onSwitch={() => onSwitchNetwork(requiredChain === "Arc_Mainnet" ? "mainnet" : "testnet")}
                />
              )}
              {quoteExpired && <AssistantQuoteNotice onGuide={showGuide} />}
              {tx && (
                <details key={tx.id}>
                  <summary>Transaction status</summary>
                  <AssistantTransactionCard tx={tx} onGuide={showGuide} disabled={busy} />
                </details>
              )}
            </div>
          ) : undefined}
          onAssistantMoodChange={updateMood}
          onReviewPlan={(plan: AssistantPlan) => {
            revealWorkspace();
            window.dispatchEvent(new CustomEvent(ASSISTANT_PLAN_EVENT, { detail: plan }));
          }}
          onGuide={showGuide}
          revealReply={revealReply}
          visible={visible}
        />
      </section>
    </aside>
  );
}
