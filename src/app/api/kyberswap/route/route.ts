import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function kyberBaseUrl(): { base: string; headers: Record<string, string> } {
  const apiKey = process.env.KYBERSWAP_API_KEY?.trim();
  const clientId = process.env.KYBERSWAP_CLIENT_ID?.trim() || "ordenfi";
  if (apiKey) {
    return {
      base: "https://api.kyberswap.com/swap/arc/api/v1",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "x-client-id": clientId,
        "x-api-key": apiKey,
      },
    };
  }
  return {
    base: "https://aggregator-api.kyberswap.com/arc/api/v1",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "x-client-id": clientId,
    },
  };
}

const buildSchema = z.object({
  routeSummary: z.record(z.string(), z.unknown()),
  sender: z.string().refine((v) => isAddress(v), "Invalid sender address"),
  recipient: z.string().refine((v) => isAddress(v), "Invalid recipient address").optional(),
  slippageTolerance: z.number().int().min(10).max(500).default(100),
});

export async function GET(req: Request) {
  const rl = rateLimit(`kyberswap-quote:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const url = new URL(req.url);
  const tokenIn = (url.searchParams.get("tokenIn") || "").trim();
  const tokenOut = (url.searchParams.get("tokenOut") || "").trim();
  const amountIn = (url.searchParams.get("amountIn") || "").trim();
  const includedSources = (url.searchParams.get("includedSources") || "").trim();

  if (!isAddress(tokenIn) || !isAddress(tokenOut) || tokenIn.toLowerCase() === tokenOut.toLowerCase()) {
    return NextResponse.json({ error: "invalid_token_pair" }, { status: 400 });
  }
  if (!/^\d+$/.test(amountIn) || BigInt(amountIn) <= 0n) {
    return NextResponse.json({ error: "invalid_amount" }, { status: 400 });
  }

  const { base, headers } = kyberBaseUrl();
  const qs = new URLSearchParams({ tokenIn, tokenOut, amountIn });
  if (includedSources && /^[a-z0-9,-]{1,120}$/i.test(includedSources)) {
    qs.set("includedSources", includedSources);
  }

  try {
    const res = await fetch(`${base}/routes?${qs.toString()}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json || Number(json.code) !== 0) {
      const msg = (json && typeof json.message === "string" && json.message) || `KyberSwap quote failed (HTTP ${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status >= 400 ? res.status : 502 });
    }
    return NextResponse.json(json, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "KyberSwap route request failed." },
      { status: 502 },
    );
  }
}

export async function POST(req: Request) {
  const rl = rateLimit(`kyberswap-build:${clientIp(req)}`, { windowMs: 60_000, max: 20 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const bodyResult = await readLimitedJson(req, 64 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_json" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = buildSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid KyberSwap build request." },
      { status: 400 },
    );
  }

  const { routeSummary, sender, recipient, slippageTolerance } = parsed.data;
  const { base, headers } = kyberBaseUrl();

  try {
    const res = await fetch(`${base}/route/build`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        routeSummary,
        sender,
        recipient: recipient || sender,
        slippageTolerance,
        source: "ordenfi",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json || Number(json.code) !== 0) {
      const msg = (json && typeof json.message === "string" && json.message) || `KyberSwap build failed (HTTP ${res.status})`;
      return NextResponse.json({ error: msg }, { status: res.status >= 400 ? res.status : 502 });
    }
    return NextResponse.json(json, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "KyberSwap build request failed." },
      { status: 502 },
    );
  }
}
