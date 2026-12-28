/**
 * OrdenFi final policy: LIVE ONLY.
 * Public config is intentionally minimal — no internal infra details.
 */

import { ARC_CHAIN_ID, ARC_NETWORK_NAME, IS_ARC_MAINNET } from "@/lib/arc-chain";
import { llmPublicStatus } from "@/lib/llm-config";

export type AppExecutionMode = "demo" | "live";

export function getConfiguredExecutionMode(): AppExecutionMode {
  return "live";
}

export function isDemoAllowed(): boolean {
  return false;
}

export function isLiveOnlySuccess(): boolean {
  return true;
}

export function agentRateLimitConfig() {
  return {
    windowMs: Number(process.env.AGENT_RATE_WINDOW_MS || 60_000),
    maxRequests: Number(process.env.AGENT_RATE_MAX || 40),
    maxExecute: Number(process.env.AGENT_RATE_EXECUTE_MAX || 15),
  };
}

export function maxTransferAmount(): number {
  const defaultCap = IS_ARC_MAINNET ? 500 : 10_000;
  return Number(process.env.MAX_TRANSFER_AMOUNT || defaultCap);
}

/**
 * Safe for browsers / unauthenticated clients.
 * Never return any part of a key here, or its length: anyone can read /api/config.
 * Browser uses NEXT_PUBLIC_KIT_KEY or user paste in Stablecoin FX.
 */
export function getAppConfigPublic() {
  const raw = (
    process.env.NEXT_PUBLIC_KIT_KEY ||
    process.env.KIT_KEY ||
    ""
  ).trim();

  const kitKeyConfigured = Boolean(raw);

  return {
    product: "Ordenfi",
    network: ARC_NETWORK_NAME,
    chainId: ARC_CHAIN_ID,
    liveOnly: true,
    kitKeyConfigured,
    /** @deprecated never return full key — use NEXT_PUBLIC_KIT_KEY or paste */
    kitKey: null as string | null,
    ...(() => {
      const s = llmPublicStatus();
      return {
        llmConfigured: s.configured,
        llmProvider: s.provider,
        llmModel: s.model,
        llmProvidersAvailable: s.providersAvailable,
        llmBaseHost: s.baseUrlHost,
      };
    })(),
  };
}

/** Server-only config — never return this from public APIs */
export function getAppConfigInternal() {
  return {
    executionMode: "live" as const,
    allowDemo: false,
    chainId: ARC_CHAIN_ID,
    maxTransferAmount: maxTransferAmount(),
    version: "1.0.0-final",
  };
}
