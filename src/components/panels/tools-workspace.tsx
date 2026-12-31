"use client";

import { motionIsOn } from "@/components/theme/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeftRight,
  Bot,
  CreditCard,
  Loader2,
  QrCode,
  Send,
  ShieldCheck,
  Users,
  Wallet,
  Waypoints,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { canLoadAhead, whenIdle } from "@/lib/idle";
import { usePilotStore } from "@/store/pilot-store";
import {
  BridgePanelBody,
  SendPanelBody,
} from "@/components/panels/action-panels";
import { SwapCard } from "@/components/dapp/swap-card";
import { AutopilotFundPanel } from "@/components/panels/autopilot-fund-panel";
import { SWAP_HANDOFF_EVENT } from "@/lib/swap-handoff";
import { ASSISTANT_PLAN_EVENT, type AssistantPlan } from "@/lib/assistant-plan";
import { parseDraftHash, type BatchDraft, type EscrowDraft, type InvoiceFormDraft, type PayrollListDraft } from "@/lib/action-draft";
import { ASSISTANT_GUIDE_EVENT, assistantGuides, assistantNetworkConflict, type AssistantGuide } from "@/lib/assistant-tools";
import { useAssistantWorkspace } from "@/components/workspace/assistant-workspace-context";
import { Button } from "@/components/ui/button";

function ToolPanelLoading() {
  return (
    <p role="status" className="money-tool-empty money-tool-note flex items-center gap-2">
      <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
      Loading tool…
    </p>
  );
}

const RecoveryPanelBody = dynamic(
  () => import("@/components/panels/action-panels").then((m) => m.RecoveryPanelBody),
  { ssr: false },
);
const ReceivePanel = dynamic(
  () => import("@/components/pay/receive-panel").then((m) => m.ReceivePanel),
  { ssr: false, loading: ToolPanelLoading },
);
const BatchPayrollCard = dynamic(
  () => import("@/components/pay/batch-payroll").then((m) => m.BatchPayrollCard),
  { ssr: false, loading: ToolPanelLoading },
);
const OnrampCard = dynamic(
  () => import("@/components/pay/onramp-card").then((m) => m.OnrampCard),
  { ssr: false, loading: ToolPanelLoading },
);
const UnifiedBalanceCard = dynamic(
  () => import("@/components/balance/unified-balance").then((m) => m.UnifiedBalanceCard),
  { ssr: false, loading: ToolPanelLoading },
);
const EscrowCard = dynamic(
  () => import("@/components/pay/escrow-card").then((m) => m.EscrowCard),
  { ssr: false, loading: ToolPanelLoading },
);

/** Fetches the other tools while the page is quiet, so a tab opens at once. A tab that is asked for first still loads itself. */
function loadToolsAhead() {
  for (const load of [
    () => import("@/components/pay/receive-panel"),
    () => import("@/components/pay/batch-payroll"),
    () => import("@/components/pay/escrow-card"),
    () => import("@/components/pay/onramp-card"),
    () => import("@/components/balance/unified-balance"),
  ]) void load().catch(() => {});
}

type TabId = "send" | "swap" | "autopilot" | "bridge" | "receive" | "batch" | "escrow" | "buy-usdc" | "unified-balance";

/**
 * Reset every transaction amount field rendered inside the money-tools workspace
 * after a newly completed transaction. The transaction components remain the
 * source of truth for validation and execution; this only clears their local
 * form values after a confirmed success.
 */
function TransactionAmountResetter() {
  const transactions = usePilotStore((s) => s.transactions);
  const initialized = useRef(false);
  const seenSuccessIds = useRef(new Set<string>());
  const mountedAt = useRef(Date.now());

  useEffect(() => {
    const successfulIds = transactions
      .filter((tx) => tx.status === "success")
      .map((tx) => tx.id);

    if (!initialized.current) {
      successfulIds.forEach((id) => seenSuccessIds.current.add(id));
      initialized.current = true;
      return;
    }

    const newSuccess = transactions.filter((tx) => tx.status === "success" && !seenSuccessIds.current.has(tx.id));
    if (!newSuccess.length) return;
    newSuccess.forEach((tx) => seenSuccessIds.current.add(tx.id));
    // Loading saved history also adds successes; only a transaction made here clears the form.
    if (!newSuccess.some((tx) => Date.parse(tx.createdAt) >= mountedAt.current)) return;

    const root = document.getElementById("tools");
    if (!root) return;

    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="number"]'))
      .filter((input) => input.getAttribute("aria-label") !== "Custom slippage percentage" && !input.hasAttribute("data-keep-value") && !input.closest("#tools-panel-batch, #tools-panel-receive"));

    for (const input of inputs) {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }, [transactions]);

  return null;
}

/**
 * Shared action tools in the left column of the unified workspace.
 */
export function ToolsWorkspace({
  defaultTab = "send",
}: {
  defaultTab?: TabId;
}) {
  const [tab, setTab] = useState<TabId>(defaultTab);
  const [compactNavigation, setCompactNavigation] = useState(false);
  const [draft, setDraft] = useState<{ plan: AssistantPlan; revision: number } | null>(null);
  // Kept apart from `draft`: Batch Payments stays mounted, and remounting it would lose a running batch.
  const [batchDraft, setBatchDraft] = useState<{ plan: BatchDraft | PayrollListDraft; revision: number } | null>(null);
  const [escrowDraft, setEscrowDraft] = useState<{ plan: EscrowDraft; revision: number } | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState<{ plan: InvoiceFormDraft; revision: number } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [guide, setGuide] = useState<{ target: AssistantGuide } | null>(null);
  const { setPlanChain } = useAssistantWorkspace() ?? {};
  const walletAddress = usePilotStore((state) => state.walletAddress);
  const walletChainId = usePilotStore((state) => state.walletChainId);
  const networkMode = usePilotStore((state) => state.networkMode);
  const autoPilotEnabled = usePilotStore((state) => state.autoPilotEnabled);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const plan = draft?.plan;
  const planConflict = assistantNetworkConflict(plan?.chain, Boolean(walletAddress), walletChainId, networkMode);
  const needsSigning = tab === "swap" || tab === "send" || tab === "bridge" || tab === "batch" || tab === "escrow" || tab === "autopilot";

  const tabs = useMemo(() => [
    {
      id: "swap" as const,
      label: "Swap",
      short: "Exchange",
      icon: ArrowLeftRight,
    },
    ...(autoPilotEnabled
      ? [
          {
            id: "autopilot" as const,
            label: "Transfer Fund",
            short: "Auto-Pilot Vault Transfer",
            icon: Bot,
          },
        ]
      : []),
    {
      id: "send" as const,
      label: "Send",
      short: "USDC Transfer",
      icon: Send,
    },
    {
      id: "bridge" as const,
      label: "Bridge",
      short: "Cross-Chain",
      icon: Waypoints,
    },
    { id: "receive" as const, label: "Receive", short: "Payment links, QR & invoices", icon: QrCode },
    { id: "batch" as const, label: "Batch Payments", short: "Single-sig Disperse & batch USDC", icon: Users },
    { id: "escrow" as const, label: "Escrow", short: "Trustless USDC/EURC task escrow", icon: ShieldCheck },
    { id: "buy-usdc" as const, label: "Buy USDC", short: "Fiat Onramp", icon: CreditCard },
    { id: "unified-balance" as const, label: "Unified Balance", short: "Cross-chain balance", icon: Wallet },
  ], [autoPilotEnabled]);

  useEffect(() => canLoadAhead() ? whenIdle(loadToolsAhead) : undefined, []);

  const prevAutoPilot = useRef(autoPilotEnabled);
  useEffect(() => {
    if (autoPilotEnabled && !prevAutoPilot.current) {
      setTab("autopilot");
    } else if (!autoPilotEnabled && tab === "autopilot") {
      setTab("swap");
    }
    prevAutoPilot.current = autoPilotEnabled;
  }, [autoPilotEnabled, tab]);

  useEffect(() => {
    setPlanChain?.(plan?.chain);
    return () => setPlanChain?.(undefined);
  }, [plan?.chain, setPlanChain]);

  function chooseTab(next: TabId) {
    setGuide(null);
    if (next !== tab) {
      setDraft(null);
      setEscrowDraft(null);
    }
    setLinkError(null);
    setTab(next);
  }

  // Other parts of the page can open a tool, such as the swap form when gas is short.
  useEffect(() => {
    function openTool(event: Event) {
      const next = tabs.find((item) => item.id === (event as CustomEvent<string>).detail);
      if (!next) return;
      setGuide(null);
      setDraft(null);
      setEscrowDraft(null);
      setLinkError(null);
      setTab(next.id);
    }
    window.addEventListener("ordenfi:switch-tab", openTool);
    return () => window.removeEventListener("ordenfi:switch-tab", openTool);
  }, [tabs]);

  function clearSubmittedDraft() {
    setDraft(current => current === draft ? null : current);
  }

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setCompactNavigation(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  // Chat agent hands a planned swap to the Swap tab (Mainnet Permit2 flow).
  useEffect(() => {
    const onHandoff = () => {
      setGuide(null);
      setDraft(null);
      setTab("swap");
      document.getElementById("tools")?.scrollIntoView({ behavior: !motionIsOn() ? "instant" : "smooth", block: "start" });
    };
    window.addEventListener(SWAP_HANDOFF_EVENT, onHandoff);
    return () => window.removeEventListener(SWAP_HANDOFF_EVENT, onHandoff);
  }, []);

  useEffect(() => {
    function reviewPlan(event: Event) {
      const { detail } = event as CustomEvent<AssistantPlan>;
      if (detail?.type !== "send" && detail?.type !== "swap") return;
      setGuide(null);
      setDraft(current => ({ plan: detail, revision: (current?.revision ?? 0) + 1 }));
      setTab(detail.type);
    }
    window.addEventListener(ASSISTANT_PLAN_EVENT, reviewPlan);
    return () => window.removeEventListener(ASSISTANT_PLAN_EVENT, reviewPlan);
  }, []);

  // A link from an outside assistant (MCP) fills in a form. The user still reviews and signs.
  useEffect(() => {
    function openDraftLink() {
      const { hash, pathname, search } = window.location;
      if (!hash.startsWith("#draft=")) return;
      window.history.replaceState(window.history.state, "", `${pathname}${search}`);
      try {
        const next = parseDraftHash(hash);
        if (!next) return;
        if (usePilotStore.getState().isThinking) throw new Error("Wait for the current action to finish, then open the link again.");
        setLinkError(null);
        setGuide(null);
        setDraft(null);
        if (next.type === "batch" || next.type === "payroll_list") setBatchDraft(current => ({ plan: next, revision: (current?.revision ?? 0) + 1 }));
        else if (next.type === "invoice") setInvoiceDraft(current => ({ plan: next, revision: (current?.revision ?? 0) + 1 }));
        else if (next.type === "escrow") setEscrowDraft(current => ({ plan: next, revision: (current?.revision ?? 0) + 1 }));
        else setDraft(current => ({ plan: next, revision: (current?.revision ?? 0) + 1 }));
        setTab(next.type === "payroll_list" ? "batch" : next.type === "invoice" ? "receive" : next.type);
      } catch (error) {
        setLinkError(error instanceof Error ? error.message : "This link could not be opened.");
      }
      document.getElementById("tools")?.scrollIntoView({ block: "start" });
    }
    openDraftLink();
    window.addEventListener("hashchange", openDraftLink);
    return () => window.removeEventListener("hashchange", openDraftLink);
  }, []);

  useEffect(() => {
    function openGuide(event: Event) {
      const target = (event as CustomEvent<AssistantGuide>).detail;
      if (!Object.hasOwn(assistantGuides, target)) return;
      const next = assistantGuides[target].tab;
      setDraft(current => current?.plan.type === next ? current : null);
      setTab(next);
      setGuide({ target });
    }
    window.addEventListener(ASSISTANT_GUIDE_EVENT, openGuide);
    return () => window.removeEventListener(ASSISTANT_GUIDE_EVENT, openGuide);
  }, []);

  useEffect(() => {
    if (!guide) return;
    const { selector, tab: targetTab } = assistantGuides[guide.target];
    const panel = document.getElementById(`tools-panel-${targetTab}`);
    if (!panel || panel.hidden) return;
    const behavior = !motionIsOn() ? "instant" : "smooth";
    let marked: HTMLElement | null = null;
    function pointToField() {
      const field = panel?.querySelector<HTMLElement>(selector);
      if (!field?.getClientRects().length || field.matches(":disabled")) return false;
      marked = field;
      field.dataset.assistantGuided = "true";
      if (guide?.target === "bridgeRecovery" && field.parentElement instanceof HTMLDetailsElement) {
        field.parentElement.open = true;
      }
      field.focus({ preventScroll: true });
      field.scrollIntoView({ behavior, block: "center" });
      if (guide?.target === "refreshQuote" && field instanceof HTMLButtonElement) field.click();
      return true;
    }
    const observer = new MutationObserver(() => { if (pointToField()) observer.disconnect(); });
    if (!pointToField()) {
      panel.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
      panel.scrollIntoView({ behavior, block: "center" });
      observer.observe(panel, { childList: true, subtree: true });
    }
    const timeout = window.setTimeout(() => {
      observer.disconnect();
      marked?.removeAttribute("data-assistant-guided");
      setGuide(current => current === guide ? null : current);
    }, 1600);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      marked?.removeAttribute("data-assistant-guided");
    };
  }, [guide]);

  useEffect(() => {
    if (!draft) return;
    const tool = document.getElementById(`tools-panel-${draft.plan.type}`);
    tool?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    document.getElementById("tools")?.scrollIntoView({ behavior: !motionIsOn() ? "instant" : "smooth", block: "start" });
  }, [draft]);

  return (
    <section
      id="tools"
      tabIndex={-1}
      aria-labelledby="tools-heading"
      className="operations-tools-layout scroll-mt-24 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
    >
      <TransactionAmountResetter />
      <aside className="operations-actions-sidebar" aria-label="Action navigation">
        <h2 id="tools-heading">Actions</h2>

        <div role="tablist" aria-label="Money tools" aria-orientation={compactNavigation ? "horizontal" : "vertical"} className="operations-action-list">
          {tabs.map((t, index) => {
            const Icon = t.icon;
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tools-tab-${t.id}`}
                aria-controls={`tools-panel-${t.id}`}
                aria-selected={on}
                title={t.short}
                tabIndex={on ? 0 : -1}
                ref={(node) => { tabRefs.current[index] = node; }}
                onClick={() => chooseTab(t.id)}
                onKeyDown={(event) => {
                  let nextIndex: number;
                  switch (event.key) {
                    case "ArrowDown": if (compactNavigation) return; nextIndex = (index + 1) % tabs.length; break;
                    case "ArrowUp": if (compactNavigation) return; nextIndex = (index - 1 + tabs.length) % tabs.length; break;
                    case "ArrowRight": if (!compactNavigation) return; nextIndex = (index + 1) % tabs.length; break;
                    case "ArrowLeft": if (!compactNavigation) return; nextIndex = (index - 1 + tabs.length) % tabs.length; break;
                    case "Home": nextIndex = 0; break;
                    case "End": nextIndex = tabs.length - 1; break;
                    default: return;
                  }
                  event.preventDefault();
                  chooseTab(tabs[nextIndex].id);
                  tabRefs.current[nextIndex]?.focus();
                }}
                className={cn(
                  "operations-action-item transition-colors duration-150 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
                  on
                    ? "bg-accent/10 text-accent font-medium"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground font-medium",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </aside>

      <div className="trade-surface operations-tool-surface">
        <div className="operations-tools-header flex items-center justify-between gap-3">
          <h3 className="text-lg font-medium">{tabs.find(action => action.id === tab)?.label}</h3>
          {needsSigning && <span className="text-right text-xs text-muted-foreground">Review before signing</span>}
        </div>

      {linkError && <p role="alert" className="break-words px-5 pt-4 text-sm text-warning">{linkError}</p>}

      {tabs.map((t) => (
        <div key={t.id} id={`tools-panel-${t.id}`} role="tabpanel" aria-labelledby={`tools-tab-${t.id}`} hidden={tab !== t.id} tabIndex={0} className="trade-body focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset">
          {(tab === t.id || t.id === "batch" || t.id === "receive") && (
            planConflict && t.id === plan?.type ? (
              <div className="space-y-3">
                <p role="status" className="text-sm text-warning">This plan uses {planConflict.expected}. Switch to that network to review it.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)}>Discard plan</Button>
              </div>
            ) :
            t.id === "autopilot" ? <AutopilotFundPanel /> :
            t.id === "send" ? <SendPanelBody key={draft?.revision ?? 0} initialPlan={plan?.type === "send" ? plan : undefined} onDraftSubmitted={draft ? clearSubmittedDraft : undefined} /> :
            t.id === "swap" ? <SwapCard key={draft?.revision ?? 0} connected={Boolean(walletAddress)} initialPlan={plan?.type === "swap" ? plan : undefined} onDraftSubmitted={draft ? clearSubmittedDraft : undefined} /> :
            t.id === "bridge" ? <><BridgePanelBody /><RecoveryPanelBody /></> :
            t.id === "receive" ? <ReceivePanel invoiceDraft={invoiceDraft} /> :
            t.id === "batch" ? <BatchPayrollCard key={batchDraft?.revision ?? 0} initialDraft={batchDraft?.plan} /> :
            t.id === "escrow" ? <EscrowCard key={escrowDraft?.revision ?? 0} initialDraft={escrowDraft?.plan} /> :
            t.id === "buy-usdc" ? <OnrampCard embedded /> : <UnifiedBalanceCard embedded />
          )}
        </div>
      ))}
      </div>
    </section>
  );
}
