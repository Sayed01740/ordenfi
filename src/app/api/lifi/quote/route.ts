import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIFI_QUOTE_URL = "https://li.quest/v1/quote";

const quoteSchema = z.object({
  fromChain: z.number().int().positive(),
  toChain: z.number().int().positive(),
  fromToken: z.string().trim().min(1),
  toToken: z.string().trim().min(1),
  fromAmount: z.string().trim().regex(/^\d+$/, "fromAmount must be an integer in base units"),
  fromAddress: z.string().refine((v) => isAddress(v), "Invalid fromAddress"),
  toAddress: z.string().refine((v) => isAddress(v), "Invalid toAddress").optional(),
  slippage: z.number().min(0.0005).max(0.1).optional(),
});

export async function POST(req: Request) {
  const rl = rateLimit(`lifi-quote:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const bodyResult = await readLimitedJson(req, 8 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_json" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = quoteSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid LI.FI quote request." },
      { status: 400 },
    );
  }

  const { fromChain, toChain, fromToken, toToken, fromAmount, fromAddress, toAddress, slippage } =
    parsed.data;

  const qs = new URLSearchParams({
    fromChain: String(fromChain),
    toChain: String(toChain),
    fromToken,
    toToken,
    fromAmount,
    fromAddress,
    toAddress: toAddress || fromAddress,
    integrator: "ordenfi",
    slippage: String(slippage ?? 0.005),
  });

  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.LIFI_API_KEY?.trim();
  if (apiKey) headers["x-lifi-api-key"] = apiKey;

  try {
    const res = await fetch(`${LIFI_QUOTE_URL}?${qs.toString()}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data) {
      const message =
        (data && typeof data.message === "string" && data.message) ||
        `LI.FI quote failed (HTTP ${res.status})`;
      return NextResponse.json({ error: message }, { status: res.status >= 400 ? res.status : 502 });
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "LI.FI quote request failed.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
