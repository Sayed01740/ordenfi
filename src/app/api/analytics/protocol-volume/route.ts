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
    const headers = { "Cache-Control": "private, no-cache, no-store, max-age=0" };
    return NextResponse.json({ configured: true, data: summary }, { status: 200, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load protocol volume.";
    return NextResponse.json({ configured: true, data: null, error: message }, { status: 200 });
  }
}
