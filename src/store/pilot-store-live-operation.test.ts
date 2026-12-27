import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TransactionRecord } from "@/types";
import { usePilotStore } from "./pilot-store";

const previous: TransactionRecord = {
  id: "tx_previous",
  type: "swap",
  status: "success",
  amount: "50",
  token: "USDC",
  steps: [],
  createdAt: "2026-12-27T00:00:00.000Z",
};

describe("live operation", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
    usePilotStore.setState({ transactions: [previous], activeTxId: previous.id, isThinking: false, liveOperation: null });
  });

  it("stops showing the previous transaction as soon as a new one starts", () => {
    usePilotStore.getState().setThinking(true, { title: "Send", amount: "2", token: "USDC" });
    const state = usePilotStore.getState();
    expect(state.isThinking).toBe(true);
    expect(state.activeTxId).toBeNull();
    expect(state.liveOperation).toMatchObject({ title: "Send", amount: "2" });
  });

  it("tracks progress and clears when the operation ends", () => {
    const { setThinking, updateLiveOperation } = usePilotStore.getState();
    setThinking(true, { title: "Swap", amount: "3", token: "USDC", tokenOut: "EURC" });
    updateLiveOperation("Confirm in your wallet");
    expect(usePilotStore.getState().liveOperation).toMatchObject({ title: "Swap", detail: "Confirm in your wallet" });
    setThinking(false);
    expect(usePilotStore.getState().liveOperation).toBeNull();
    updateLiveOperation("late message");
    expect(usePilotStore.getState().liveOperation).toBeNull();
  });

  it("keeps the record in view when an existing transaction is resumed", () => {
    usePilotStore.getState().setThinking(true, { title: "Bridge recovery", txId: previous.id });
    expect(usePilotStore.getState().activeTxId).toBe(previous.id);
  });

  it("does not treat a chat question as a money operation", () => {
    usePilotStore.getState().setThinking(true);
    expect(usePilotStore.getState().liveOperation).toBeNull();
    expect(usePilotStore.getState().activeTxId).toBe(previous.id);
  });
});

describe("currentStep", () => {
  it("names the step in progress, not the last one still waiting", async () => {
    const { currentStep } = await import("@/lib/client-actions");
    const steps = (states: string[]) => states.map((state, i) => ({ name: `step ${i}`, state })) as TransactionRecord["steps"];
    expect(currentStep(steps(["success", "active", "pending"]))?.name).toBe("step 1");
    expect(currentStep(steps(["success", "pending", "pending"]))?.name).toBe("step 1");
    expect(currentStep(steps(["success", "success"]))?.name).toBe("step 1");
  });
});
