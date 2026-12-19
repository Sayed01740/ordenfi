import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`protocol-volume:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  try {
    const fast = new URL(req.url).searchParams.get("fast") === "1";
    const summary = await getArcMainnetProtocolVolume({ fast });
    if (!summary) {
      return NextResponse.json({ configured: false, data: null }, { status: 200 });
    }
    const headers = fast
      ? { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" }
      : { "Cache-Control": "no-store" };
    return NextResponse.json({ configured: true, data: summary }, { status: 200, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load protocol volume.";
    return NextResponse.json({ configured: true, data: null, error: message }, { status: 200 });
  }
}
