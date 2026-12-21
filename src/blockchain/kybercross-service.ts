"use client";

export interface KyberCrossNetwork {
  name: string;
  chain_id: number;
}

export interface KyberCrossQuoteParams {
  from_chain: string;
  from_token: string;
  from_token_decimals: number;
  from_address: string;
  to_chain: string;
  to_token: string;
  to_token_decimals: number;
  to_address?: string;
  amount: string;
  slippage_bps?: number;
  gas_drop?: boolean;
  all_route_plans?: boolean;
  include_bridges?: string[];
  exclude_bridges?: string[];
}

export async function fetchKyberCrossNetworks(): Promise<KyberCrossNetwork[]> {
  const res = await fetch("/api/kybercross?action=networks", { cache: "no-store" });
  const json = (await res.json().catch(() => null)) as {
    data?: { networks?: KyberCrossNetwork[] } | KyberCrossNetwork[];
    error?: string;
  } | null;
  if (!res.ok) throw new Error(json?.error || "Failed to load KyberCross networks.");
  const d = json?.data;
  if (Array.isArray(d)) return d;
  return Array.isArray(d?.networks) ? d.networks : [];
}

export async function fetchKyberCrossProviders(): Promise<unknown[]> {
  const res = await fetch("/api/kybercross?action=providers", { cache: "no-store" });
  const json = (await res.json().catch(() => null)) as {
    data?: { bridge_providers?: unknown[] } | unknown[];
    error?: string;
  } | null;
  if (!res.ok) throw new Error(json?.error || "Failed to load KyberCross bridge providers.");
  const d = json?.data;
  if (Array.isArray(d)) return d;
  return Array.isArray(d?.bridge_providers) ? d.bridge_providers : [];
}

export async function fetchKyberCrossQuote(
  params: KyberCrossQuoteParams,
): Promise<Record<string, unknown>> {
  const res = await fetch("/api/kybercross", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "quote", ...params }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) {
    throw new Error(
      (json && typeof json.error === "string" && json.error) ||
        "KyberCross quote request failed.",
    );
  }
  return json;
}

export async function buildKyberCrossTx(
  routePlan: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetch("/api/kybercross", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "build", route_plan: routePlan }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) {
    throw new Error(
      (json && typeof json.error === "string" && json.error) ||
        "KyberCross build request failed.",
    );
  }
  return json;
}

export async function fetchKyberCrossStatus(
  txHash: string,
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `/api/kybercross?action=status&txHash=${encodeURIComponent(txHash)}`,
    { cache: "no-store" },
  );
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !json) {
    throw new Error(
      (json && typeof json.error === "string" && json.error) ||
        "KyberCross status lookup failed.",
    );
  }
  return json;
}
