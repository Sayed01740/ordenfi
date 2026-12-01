import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIFI_TOKENS_URL = "https://li.quest/v1/tokens";

export async function GET(req: NextRequest) {
  const rl = rateLimit(`lifi-tokens:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const chainsParam = req.nextUrl.searchParams.get("chains")?.trim() || "5042,8453";
  if (!/^\d+(,\d+)*$/.test(chainsParam)) {
    return NextResponse.json({ error: "Invalid chains parameter." }, { status: 400 });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.LIFI_API_KEY?.trim();
  if (apiKey) headers["x-lifi-api-key"] = apiKey;

  try {
    const res = await fetch(`${LIFI_TOKENS_URL}?chains=${encodeURIComponent(chainsParam)}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data) {
      return NextResponse.json(
        { error: "Failed to load LI.FI tokens." },
        { status: res.status >= 400 ? res.status : 502 },
      );
    }
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "LI.FI token fetch failed.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
