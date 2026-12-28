import { describe, expect, it } from "vitest";
import { runBridgeFlow, runBridgeWithRecovery } from "@/blockchain/appkit-service";
import { runAgentLoop } from "./agent-loop";
import { processAutopilotTurn } from "./autopilot-slots";
import { orchestrateUserMessage } from "./orchestrator";
import { executeTool } from "./tools";

const mainnet = { chainId: 5042 };
const testnet = { chainId: 5042002 };
const ask = (message: string, wallet: { chainId: number } = mainnet) => runAgentLoop({ message, wallet });

describe("Kona bridge plans", () => {
  it.each([
    ["Bridge 5 USDC from Arc to Polygon", "Arc_Mainnet", "Polygon"],
    ["Bridge 5 USDC from Avalanche to Arc", "Avalanche", "Arc_Mainnet"],
    ["Bridge 5 USDC from Arc to Linea", "Arc_Mainnet", "Linea"],
    ["Bridge 5 USDC from Arc to World Chain", "Arc_Mainnet", "World_Chain"],
    ["Bridge 5 USDC from Arc to Base", "Arc_Mainnet", "Base"],
  ])("%s stays on mainnet", async (message, fromChain, toChain) => {
    const { message: reply } = await ask(message);
    expect(reply.actionPreview).toMatchObject({ type: "bridge", amount: "5", token: "USDC", fromChain, toChain, canExecute: true });
  });

  it("stays on testnet when the wallet is on testnet", async () => {
    const { message } = await ask("Bridge 5 USDC from Arc to Polygon", testnet);
    expect(message.actionPreview).toMatchObject({ fromChain: "Arc_Testnet", toChain: "Polygon_Amoy_Testnet" });
  });

  it("keeps the token the user asked for", async () => {
    const { message } = await ask("Bridge 5 EURC from Arc to Base");
    expect(message.actionPreview).toMatchObject({ token: "EURC", summary: "Move 5 EURC from Arc Mainnet to Base" });
    expect(message.content).toContain("5 EURC plus gas");
  });

  it.each([
    ["Bridge 5 USDC from Arc to Polygon Amoy", /testnet/],
    ["Bridge 5 USDC from Arc to Base Sepolia", /testnet/],
    ["Bridge 5 USDT from Arc to Base", /can't bridge USDT/],
    ["Bridge 5 USDC from Arc to Solana", /can't bridge with Solana/],
  ])("%s is refused without a plan", async (message, reason) => {
    const result = await ask(message);
    expect(result.refused).toBe(true);
    expect(result.message.actionPreview).toBeUndefined();
    expect(result.message.content).toMatch(reason);
  });

  it("bridge and pay lands on the wallet's Arc network, in USDC only", async () => {
    const to = "0x1234567890abcdef1234567890abcdef12345678";
    const plan = await ask(`Bridge 5 USDC from Base to Arc and pay ${to}`);
    expect(plan.message.actionPreview).toMatchObject({ type: "route", fromChain: "Base", toChain: "Arc_Mainnet" });
    expect((await ask(`Bridge 5 EURC from Base to Arc and pay ${to}`)).refused).toBe(true);
  });

  it("the model's tool cannot plan an unknown or mixed network either", async () => {
    const plan = (args: object) => executeTool("prepare_payment", { kind: "bridge", amount: "5", ...args }, { wallet: mainnet });
    expect((await plan({ fromChain: "Tron", toChain: "Arc" })).summary).toMatch(/don't know the network "Tron"/);
    expect((await plan({ fromChain: "Arc", toChain: "Polygon_Amoy_Testnet" })).ok).toBe(false);
    expect((await plan({ fromChain: "Arc_Testnet", toChain: "Base_Sepolia" })).preview).toMatchObject({ fromChain: "Arc_Mainnet", toChain: "Base" });
  });

  it("the fallback chat agrees", async () => {
    const ok = await orchestrateUserMessage("Bridge 5 EURC from Arc to Polygon", { networkMode: "mainnet" });
    expect(ok.message.actionPreview).toMatchObject({ token: "EURC", toChain: "Polygon", title: "Transfer EURC", canExecute: true });
    const no = await orchestrateUserMessage("Bridge 5 USDC from Arc to Polygon Amoy", { networkMode: "mainnet" });
    expect(no.message.actionPreview?.canExecute).toBe(false);
    expect(no.message.content).toMatch(/testnet/);
  });

  it("Auto-Pilot follows the network and stops on anything else", () => {
    const ready = processAutopilotTurn("bridge 5 USDC from arc to polygon", null, true);
    expect(ready).toMatchObject({ status: "ready", preview: { fromChain: "Arc_Mainnet", toChain: "Polygon", token: "USDC" } });
    expect(processAutopilotTurn("bridge 5 EURC from arc to base", null, true).status).toBe("cancelled");
    expect(processAutopilotTurn("bridge 5 USDC from arc to polygon amoy", null, true).status).toBe("cancelled");
  });

  it("the USDC-only engine refuses other tokens", async () => {
    const route = { amount: "5", token: "EURC", fromChain: "Arc_Mainnet", toChain: "Base" } as const;
    await expect(runBridgeFlow(route)).rejects.toThrow(/USDC only/);
    await expect(runBridgeWithRecovery(route)).rejects.toThrow(/USDC bridges only/);
  });
});
