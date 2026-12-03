import { randomUUID } from "node:crypto";
import { isAddress } from "viem";

const CIRCLE_COMPLIANCE_URL = "https://api.circle.com/v1/w3s/compliance/screening/addresses";
const CACHE_TTL_MS = 5 * 60 * 1000;
const SCREEN_TIMEOUT_MS = 4_000;

const CHAIN_ID_TO_CIRCLE_CHAIN: Record<number, string> = {
  5042: "ARC",
  5042002: "ARC-TESTNET",
  8453: "BASE",
  84532: "BASE-SEPOLIA",
  1: "ETH",
  11155111: "ETH-SEPOLIA",
  42161: "ARB",
  421614: "ARB-SEPOLIA",
  10: "OP",
  11155420: "OP-SEPOLIA",
  137: "MATIC",
  80002: "MATIC-AMOY",
  43114: "AVAX",
  43113: "AVAX-FUJI",
};

export type CircleComplianceResult = {
  allowed: boolean;
  status: "approved" | "denied" | "skipped" | "unavailable";
  address: string;
  chain: string;
  reason?: string;
  riskCategories?: string[];
};

const screeningCache = new Map<string, { result: CircleComplianceResult; expiresAt: number }>();

export function mapChainIdToCircleComplianceChain(chainId?: number): string {
  if (chainId && CHAIN_ID_TO_CIRCLE_CHAIN[chainId]) {
    return CHAIN_ID_TO_CIRCLE_CHAIN[chainId];
  }
  return "ARC";
}

/**
 * Screens an EVM address via Circle Compliance Engine (`screening/addresses`).
 *
 * Fail-safe design:
 * - Blocks ONLY when Circle explicitly returns a DENY / DENIED / FREEZE_WALLET decision.
 * - If CIRCLE_API_KEY is missing, the Compliance Engine is not enabled on the
 *   account, or the upstream request times out, it fails open (`allowed: true`)
 *   so existing Swap and Bridge workflows are never disrupted.
 */
export async function screenAddressWithCircleCompliance(params: {
  address: string;
  chainId?: number;
}): Promise<CircleComplianceResult> {
  const address = String(params.address || "").trim();
  const chain = mapChainIdToCircleComplianceChain(params.chainId);

  if (!isAddress(address)) {
    return { allowed: false, status: "denied", address, chain, reason: "Invalid EVM address." };
  }

  const normalized = address.toLowerCase();
  const cacheKey = `${chain}:${normalized}`;
  const cached = screeningCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const apiKey = process.env.CIRCLE_API_KEY?.trim();
  if (!apiKey) {
    return {
      allowed: true,
      status: "skipped",
      address: normalized,
      chain,
      reason: "CIRCLE_API_KEY not configured",
    };
  }

  try {
    const res = await fetch(CIRCLE_COMPLIANCE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        idempotencyKey: randomUUID(),
        address: normalized,
        chain,
      }),
      signal: AbortSignal.timeout(SCREEN_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!res.ok) {
      console.warn("[OrdenFi] Circle Compliance screening unavailable", {
        status: res.status,
        chain,
      });
      return {
        allowed: true,
        status: "unavailable",
        address: normalized,
        chain,
        reason: `Circle Compliance HTTP ${res.status}`,
      };
    }

    const payload = (await res.json().catch(() => null)) as {
      data?: {
        result?: string;
        decision?: {
          actions?: string[];
          ruleName?: string;
          reasons?: Array<{ riskScore?: string; riskCategories?: string[]; type?: string }>;
        };
      };
    } | null;

    const data = payload?.data;
    const rawResult = String(data?.result || "").toUpperCase();
    const actions = (data?.decision?.actions ?? []).map((a) => String(a).toUpperCase());
    const riskCategories = (data?.decision?.reasons ?? [])
      .flatMap((r) => r.riskCategories ?? [])
      .map(String);

    const isDenied =
      rawResult === "DENIED" ||
      actions.includes("DENY") ||
      actions.includes("FREEZE_WALLET");

    const result: CircleComplianceResult = isDenied
      ? {
          allowed: false,
          status: "denied",
          address: normalized,
          chain,
          reason: data?.decision?.ruleName || "Address flagged by Circle Compliance Engine.",
          riskCategories,
        }
      : {
          allowed: true,
          status: "approved",
          address: normalized,
          chain,
          riskCategories,
        };

    screeningCache.set(cacheKey, { result, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch (err) {
    console.warn("[OrdenFi] Circle Compliance screening request skipped", {
      errorName: err instanceof Error ? err.name : "UnknownError",
      chain,
    });
    return {
      allowed: true,
      status: "unavailable",
      address: normalized,
      chain,
      reason: "Compliance check timed out or unreachable",
    };
  }
}

export function clearComplianceCacheForTest(): void {
  screeningCache.clear();
}
