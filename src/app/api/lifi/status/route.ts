import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIFI_STATUS_URL = "https://li.quest/v1/status";

export async function GET(req: NextRequest) {
  const rl = rateLimit(`lifi-status:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const txHash = req.nextUrl.searchParams.get("txHash")?.trim() || "";
  const fromChain = req.nextUrl.searchParams.get("fromChain")?.trim();
  const toChain = req.nextUrl.searchParams.get("toChain")?.trim();

  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return NextResponse.json({ error: "Invalid txHash parameter." }, { status: 400 });
  }

  const qs = new URLSearchParams({ txHash });
  if (fromChain) qs.set("fromChain", fromChain);
  if (toChain) qs.set("toChain", toChain);

  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.LIFI_API_KEY?.trim();
  if (apiKey) headers["x-lifi-api-key"] = apiKey;

  try {
    const res = await fetch(`${LIFI_STATUS_URL}?${qs.toString()}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data) {
      return NextResponse.json(
        { error: (data && typeof data.message === "string" && data.message) || "LI.FI status unavailable" },
        { status: res.status >= 400 ? res.status : 502 },
      );
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "LI.FI status check failed.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
