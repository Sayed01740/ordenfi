"use client";

import { ProductionSwapPanel } from "@/components/panels/production-swap-panel";
import type { AssistantSwapPlan } from "@/lib/assistant-plan";

export function SwapCard({
  connected: _connected,
  initialPlan,
  onDraftSubmitted,
}: {
  connected: boolean;
  initialPlan?: AssistantSwapPlan;
  onDraftSubmitted?: () => void;
}) {
  return (
    <ProductionSwapPanel
      embedded
      initialPlan={initialPlan}
      onDraftSubmitted={onDraftSubmitted}
    />
  );
}
