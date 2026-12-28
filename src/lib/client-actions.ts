/** Client-safe action runners with API-first + local fallback. */
import { IS_ARC_MAINNET } from "@/lib/arc-chain";
import { orchestrateUserMessage } from "@/ai/orchestrator";
import { runCctpxBridgeFlow, runSendFlow, runUnifiedDeposit, runUnifiedGetBalances, runUnifiedSpend } from "@/blockchain/appkit-service";
import { liveSendUsdcOnArc } from "@/blockchain/live-send";
import { runCircleSafeSwapFlow } from "@/blockchain/circle-safe-swap";
import { executeCircleCctpBridge } from "@/blockchain/circle-cctp-bridge";
import { runBridgeKitRecovery } from "@/blockchain/bridge-kit-service";
import { runLifiBridgeOrSwapFlow } from "@/blockchain/lifi-service";
import { assertSameNetworkType } from "@/lib/bridge-route";
import { finalizeVerifiedTransaction } from "@/lib/financial-receipt";
import { getActiveWalletMeta } from "@/sdk/active-wallet";
import { recordBridgeDebug, startBridgeDebugSession } from "@/lib/bridge-debug";
import type { ActionPreview, ChainId, ChatMessage, TransactionRecord } from "@/types";
function withTimeout(ms: number): AbortSignal | undefined { try { if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) return AbortSignal.timeout(ms); } catch {} return undefined; }
async function assertAgentPolicy(_amount: string, _action: "bridge" | "swap" | "send" | "route", _recipient?: string): Promise<void> {
  // Manual UI actions are approved directly by the user in their wallet and are not restricted by autonomous agent background spending caps.
  return;
}
async function screenBridgeRecipientCompliance(recipient?: string, chain?: ChainId): Promise<void> {
  if (typeof window === "undefined" || !recipient || !/^0x[a-fA-F0-9]{40}$/.test(recipient.trim())) return;
  let deniedReason: string | null = null;
  try {
    const chainId = chain === "Arc_Mainnet" || chain === "Arc" ? 5042 : chain === "Base" ? 8453 : 5042002;
    const res = await fetch("/api/circle/compliance/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: recipient, chainId }),
      cache: "no-store",
    });
    if (res.status === 403) {
      const data = (await res.json().catch(() => null)) as { allowed?: boolean; reason?: string } | null;
      if (data?.allowed === false) {
        deniedReason = data.reason || "Recipient address flagged by Circle Compliance Engine.";
      }
    }
  } catch {
    // Best-effort network call; explicit 403 denial handled below.
  }
  if (deniedReason) {
    throw new Error(deniedReason);
  }
}
export async function chatWithAI(message: string, execute = false, wallet?: { address?: string | null; chainId?: number | null; liveBalanceUsdc?: string | null; forceDemo?: boolean }): Promise<{ message: ChatMessage; transaction?: TransactionRecord }> { const meta = getActiveWalletMeta(); const requestWallet = { ...(wallet || {}), smartAccountAddress: meta?.smartAccountAddress || meta?.address || null }; try { const res = await fetch("/api/ai/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, execute, confirmed: execute, wallet: requestWallet, stream: false }), signal: withTimeout(120_000) }); if (res.ok) { const data = await res.json(); if (data?.message) return data; } } catch {} try { const res = await fetch("/api/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, execute }), signal: withTimeout(120_000) }); if (res.ok) { const data = await res.json(); if (data?.message) return data; } } catch {} return orchestrateUserMessage(message, { execute }); }
export async function executeBridge(params: { amount: string; fromChain: ChainId; toChain: ChainId; token?: string; toToken?: string; fromTokenAddress?: `0x${string}`; fromTokenDecimals?: number; toTokenAddress?: `0x${string}`; toTokenDecimals?: number; preferLive?: boolean; txId?: string; recipient?: string; bridgeMode?: "fast-direct" | "auto-relayer"; routeProvider?: "circle" | "lifi"; transferSpeed?: "FAST" | "SLOW"; onStatus?: (message: string) => void }): Promise<TransactionRecord> { const token = params.token || "USDC"; const sessionId = startBridgeDebugSession(params.txId, { action: "bridge", amount: params.amount, token, fromChain: params.fromChain, toChain: params.toChain, recipient: params.recipient, walletMeta: getActiveWalletMeta(), architecture: params.routeProvider === "lifi" ? "LIFI-Aggregator" : token === "USDC" ? "Circle-App-Kit-CCTPv2-Forwarding-Service" : "Circle-App-Kit-CCTPx", bridgeMode: params.bridgeMode || "fast-direct" }); recordBridgeDebug("bridge.action.entered", params, sessionId, "Bridge action handler entered"); try { assertSameNetworkType(params.fromChain, params.toChain); await assertAgentPolicy(params.amount, "bridge", params.recipient); await screenBridgeRecipientCompliance(params.recipient, params.toChain); if (params.routeProvider === "lifi") { recordBridgeDebug("bridge.route.selected", { implementation: "lifi", token, toToken: params.toToken || token }, sessionId, `Using LI.FI aggregator (${token} -> ${params.toToken || token})`); const result = await runLifiBridgeOrSwapFlow({ amount: params.amount, fromChain: params.fromChain, toChain: params.toChain, fromToken: token, toToken: params.toToken || token, fromTokenAddress: params.fromTokenAddress, fromTokenDecimals: params.fromTokenDecimals, toTokenAddress: params.toTokenAddress, toTokenDecimals: params.toTokenDecimals, recipient: params.recipient, txId: sessionId, onStatus: params.onStatus }); recordBridgeDebug(result.status === "success" ? "bridge.action.completed" : "bridge.action.waiting", result, sessionId, result.message, { txHash: result.txHash }); return result; } if (token === "EURC" || token === "cirBTC" || token === "wETH") { params.onStatus?.(`Executing Circle CCTPx bridge (${token})…`); recordBridgeDebug("bridge.route.selected", { implementation: "circle-cctpx", token, transferSpeed: params.transferSpeed || "FAST" }, sessionId, `Using Circle CCTPx (${token})`); const result = await runCctpxBridgeFlow({ amount: params.amount, token, fromChain: params.fromChain, toChain: params.toChain, recipient: params.recipient, transferSpeed: params.transferSpeed || "FAST" }); recordBridgeDebug(result.status === "success" ? "bridge.action.completed" : "bridge.action.waiting", result, sessionId, result.message, { txHash: result.txHash }); return finalizeVerifiedTransaction(result, params.fromChain); } if (token !== "USDC") throw new Error("CCTP bridge supports USDC, EURC, cirBTC, and wETH."); recordBridgeDebug("bridge.route.selected", { implementation: "official-circle-app-kit", bridgeMode: params.bridgeMode || "fast-direct" }, sessionId, `Using Circle CCTP v2 (${params.bridgeMode || "fast-direct"})`); const result = await executeCircleCctpBridge({ amount: params.amount, fromChain: params.fromChain, toChain: params.toChain, recipient: params.recipient, bridgeMode: params.bridgeMode, txId: sessionId, onStatus: params.onStatus }); recordBridgeDebug(result.status === "success" ? "bridge.action.completed" : "bridge.action.waiting", result, sessionId, result.message, { txHash: result.txHash }); return result; } catch (error) { recordBridgeDebug("bridge.action.failed", { params }, sessionId, error instanceof Error ? error.message : String(error), { error }); throw error; } }
export async function executeBridgeRecovery(params: { amount: string; fromChain: ChainId; toChain: ChainId; token?: string; recipient?: string; failedTx?: TransactionRecord; txId?: string; bridgeMode?: "fast-direct" | "auto-relayer" }): Promise<TransactionRecord> { const token = params.token || "USDC"; const sessionId = params.txId || params.failedTx?.id || undefined; recordBridgeDebug("bridge.recovery.entered", { ...params, failedTxStatus: params.failedTx?.status }, sessionId, "Bridge recovery handler entered — will resume without re-burning"); try { if (token !== "USDC") throw new Error("Manual attestation recovery applies to USDC CCTP transfers; CCTPx routes auto-relay."); const result = await runBridgeKitRecovery({ amount: params.amount, fromChain: params.fromChain, toChain: params.toChain, recipient: params.recipient, failedTx: params.failedTx, bridgeMode: params.bridgeMode, txId: sessionId }); recordBridgeDebug(result.status === "success" ? "bridge.recovery.completed" : "bridge.recovery.waiting", result, sessionId, result.message, { txHash: result.txHash }); return result; } catch (error) { recordBridgeDebug("bridge.recovery.failed", { params }, sessionId, error instanceof Error ? error.message : String(error), { error }); throw error; } }
/** The step being worked on now: later steps are listed as pending from the start. */
export function currentStep(steps: TransactionRecord["steps"]) {
  return (
    steps.find((s) => s.state === "active") ??
    steps.find((s) => s.state === "pending") ??
    steps[steps.length - 1]
  );
}
export async function executeSwap(params: {
  amount: string;
  tokenIn?: string;
  tokenOut?: string;
  chain?: ChainId;
  slippageBps?: number;
  onStatus?: (message: string) => void;
}): Promise<TransactionRecord> {
  const tokenIn = params.tokenIn || "USDC";
  const tokenOut = params.tokenOut || "EURC";
  const tIn = tokenIn.toUpperCase();
  const tOut = tokenOut.toUpperCase();
  if ((tIn === "NATIVE" && tOut === "USDC") || (tIn === "USDC" && tOut === "NATIVE")) {
    throw new Error("On Arc Network, NATIVE and USDC are the same gas asset — no swap needed.");
  }
  const chain = params.chain || (IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet");
  await assertAgentPolicy(params.amount, "swap");
  const result = await runCircleSafeSwapFlow({
    amount: params.amount,
    tokenIn,
    tokenOut,
    chain,
    slippageBps: params.slippageBps,
    onStep: params.onStatus
      ? (steps) => {
          const active = currentStep(steps);
          if (active?.name) params.onStatus?.(`Swap: ${active.name}${active.state === "success" ? " ✓" : "…"}`);
        }
      : undefined,
  });
  params.onStatus?.("Verifying swap receipt on-chain…");
  return finalizeVerifiedTransaction(result, chain);
}
export async function executeSend(params: { amount: string; token?: string; deliverToken?: string; chain?: ChainId; recipient: string; recipientLabel?: string; preferLive?: boolean; fromAddress?: string; onStatus?: (message: string) => void }): Promise<TransactionRecord> {
  const chain = params.chain || (IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet");
  const fromToken = params.token || "USDC";
  const toToken = params.deliverToken || fromToken;
  await assertAgentPolicy(params.amount, "send", params.recipient);
  if (toToken.toUpperCase() !== fromToken.toUpperCase()) {
    await screenBridgeRecipientCompliance(params.recipient, chain);
    params.onStatus?.(`Swapping ${fromToken} → ${toToken} and delivering to recipient…`);
    return runLifiBridgeOrSwapFlow({
      amount: params.amount,
      fromChain: chain,
      toChain: chain,
      fromToken,
      toToken,
      recipient: params.recipient,
      onStatus: params.onStatus,
    });
  }
  return runSendFlow({
    ...params,
    token: fromToken,
    chain,
    preferLive: params.preferLive ?? true,
    onStep: params.onStatus
      ? (steps) => {
          const active = currentStep(steps);
          if (active?.name) params.onStatus?.(`${active.name}${active.state === "success" ? " ✓" : "…"}`);
        }
      : undefined,
  });
}

/** A USDC send on Arc Mainnet that carries an invoice's on-chain code. */
export async function executeInvoicePayment(params: { amount: string; recipient: string; label: string; tag: string; fromAddress: string; onStatus?: (message: string) => void }): Promise<TransactionRecord> {
  return liveSendUsdcOnArc({
    amount: params.amount,
    recipient: params.recipient,
    recipientLabel: params.label,
    fromAddress: params.fromAddress as `0x${string}`,
    expectedChainId: 5042,
    tag: params.tag,
    onStep: (steps) => { const active = currentStep(steps); if (active?.name) params.onStatus?.(`${active.name}${active.state === "success" ? " ✓" : "…"}`); },
  });
}

export async function executeUnifiedDeposit(params: { amount: string; fromChain: ChainId }): Promise<TransactionRecord> { const result = await runUnifiedDeposit(params); return finalizeVerifiedTransaction(result, result.fromChain || params.fromChain); }
export async function executeUnifiedSpend(params: { amount: string; recipient: string; recipientLabel?: string; toChain?: ChainId; useForwarder?: boolean }): Promise<TransactionRecord> { await assertAgentPolicy(params.amount, "route", params.recipient); const result = await runUnifiedSpend(params); return finalizeVerifiedTransaction(result, result.toChain || result.fromChain || (IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet")); }
export async function fetchUnifiedGatewayBalances(address: string) { return runUnifiedGetBalances(address); }
export function commandFromPreview(preview: ActionPreview): string { const amount = preview.amount || "50", token = preview.token || "USDC"; switch (preview.type) { case "route": return preview.recipient ? `Move $${amount} to Arc and pay ${preview.recipient}` : `Move $${amount} to Arc — need 0x recipient`; case "bridge": return `Bridge $${amount} from ${preview.fromChain || "Arc_Testnet"} to ${preview.toChain || "Base_Sepolia"}`; case "swap": return `Swap ${amount} ${token} to ${preview.tokenOut || "EURC"}`; case "send": return preview.recipient ? `Send $${amount} ${token} to ${preview.recipient}` : `Send $${amount} ${token} — paste 0x address`; default: return `Show my balances`; } }
