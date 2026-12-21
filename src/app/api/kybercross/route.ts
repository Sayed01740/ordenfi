import { NextRequest, NextResponse } from "next/server";
import { isAddress, isHash } from "viem";
import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KYBERCROSS_BASE = "https://api.kyberswap.com/crosschain-swap/api/v1";

function getKyberCrossHeaders(): Record<string, string> | null {
  const apiKey = process.env.KYBERSWAP_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    "x-api-key": apiKey,
  };
}

const addressOrNative = z
  .string()
  .refine(
    (v) =>
      isAddress(v) ||
      v.toLowerCase() === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" ||
      v.toLowerCase() === "0x0000000000000000000000000000000000000000",
    "Invalid token address",
  );

const quoteSchema = z.object({
  action: z.enum(["quote", "quote-and-build"]).default("quote"),
  from_chain: z.string().min(1).max(64),
  from_token: addressOrNative,
  from_token_decimals: z.number().int().min(0).max(255),
  from_address: z.string().refine((v) => isAddress(v), "Invalid from_address"),
  to_chain: z.string().min(1).max(64),
  to_token: addressOrNative,
  to_token_decimals: z.number().int().min(0).max(255),
  to_address: z
    .string()
    .refine((v) => isAddress(v), "Invalid to_address")
    .optional(),
  amount: z.string().regex(/^\d+$/, "amount must be a base-unit integer string"),
  slippage_bps: z.number().int().min(0).max(10000).optional(),
  gas_drop: z.boolean().optional(),
  all_route_plans: z.boolean().optional(),
  include_bridges: z.array(z.string().min(1).max(64)).max(20).optional(),
  exclude_bridges: z.array(z.string().min(1).max(64)).max(20).optional(),
  partner_fee_bps: z.number().int().min(0).max(1000).optional(),
  partner_fee_recipient: z
    .string()
    .refine((v) => isAddress(v), "Invalid partner_fee_recipient")
    .optional(),
});

const buildSchema = z.object({
  action: z.literal("build"),
  route_plan: z.record(z.string(), z.unknown()),
});

const requestSchema = z.union([buildSchema, quoteSchema]);

export async function GET(req: NextRequest) {
  const rl = rateLimit(`kybercross-get:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const headers = getKyberCrossHeaders();
  if (!headers) {
    return NextResponse.json({ error: "kybercross_api_key_missing" }, { status: 503 });
  }

  const action = (req.nextUrl.searchParams.get("action") || "networks").trim().toLowerCase();
  let upstreamUrl: string;
  if (action === "networks") {
    upstreamUrl = `${KYBERCROSS_BASE}/supported-networks`;
  } else if (action === "providers") {
    upstreamUrl = `${KYBERCROSS_BASE}/bridge-providers`;
  } else if (action === "status") {
    const txHash = (req.nextUrl.searchParams.get("txHash") || "").trim();
    if (!isHash(txHash)) {
      return NextResponse.json({ error: "invalid_tx_hash" }, { status: 400 });
    }
    upstreamUrl = `${KYBERCROSS_BASE}/executions?source_tx_hash=${encodeURIComponent(txHash)}`;
  } else {
    return NextResponse.json({ error: "invalid_action" }, { status: 400 });
  }

  try {
    const res = await fetch(upstreamUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json) {
      const msg =
        (json && typeof json.message === "string" && json.message) ||
        `KyberCross request failed (HTTP ${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status >= 400 ? res.status : 502 });
    }
    return NextResponse.json(json, {
      headers: {
        "Cache-Control":
          action === "status" ? "no-store" : "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "KyberCross request failed." },
      { status: 502 },
    );
  }
}

export async function POST(req: Request) {
  const rl = rateLimit(`kybercross-post:${clientIp(req)}`, { windowMs: 60_000, max: 20 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const headers = getKyberCrossHeaders();
  if (!headers) {
    return NextResponse.json({ error: "kybercross_api_key_missing" }, { status: 503 });
  }

  const bodyResult = await readLimitedJson(req, 128 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_json" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = requestSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid KyberCross request." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const endpoint =
    data.action === "build"
      ? `${KYBERCROSS_BASE}/builds`
      : data.action === "quote-and-build"
        ? `${KYBERCROSS_BASE}/quote-and-build`
        : `${KYBERCROSS_BASE}/quotes`;

  const payload: Record<string, unknown> =
    data.action === "build"
      ? { route_plan: data.route_plan }
      : { ...data };
  if (data.action !== "build") {
    delete payload.action;
    if (payload.partner_fee_bps && Number(payload.partner_fee_bps) > 0 && !payload.partner_fee_recipient) {
      return NextResponse.json(
        { error: "partner_fee_recipient is required when partner_fee_bps > 0" },
        { status: 400 },
      );
    }
  }

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json) {
      const msg =
        (json && typeof json.message === "string" && json.message) ||
        `KyberCross ${data.action} failed (HTTP ${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status >= 400 ? res.status : 502 });
    }
    return NextResponse.json(json, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "KyberCross request failed." },
      { status: 502 },
    );
  }
}
