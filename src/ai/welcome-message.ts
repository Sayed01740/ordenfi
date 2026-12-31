import { IS_ARC_MAINNET } from "@/lib/arc-chain";
import { uid } from "@/lib/utils";
import type { ChatMessage } from "@/types";

/** Kept apart from the orchestrator: every page loads the store, and only Kona needs the rest. */
export function welcomeMessage(networkMode?: "mainnet" | "testnet"): ChatMessage {
  const isMainnet = networkMode ? networkMode === "mainnet" : IS_ARC_MAINNET;
  const networkName = isMainnet ? "Arc Mainnet" : "Arc Testnet";
  return {
    id: uid("msg"),
    role: "assistant",
    content: [
      "**What would you like to move?**",
      "",
      `Plan a swap, send a payment, or bridge on ${networkName}. Tell me what you need in your own words.`,
      "",
      "You review the details. Your wallet confirms the move.",
      "",
      "Choose a suggestion below to get started.",
    ].join("\n"),
    createdAt: new Date().toISOString(),
    intent: "unknown",
  };
}
