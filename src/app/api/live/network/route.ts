import { NextResponse } from "next/server";
import { getLiveNetwork } from "@/lib/live-network";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Latest Arc block, fees paid and Ordenfi totals for the home page. */
export async function GET(req: Request) {
  if (!rateLimit(`live-network:${clientIp(req)}`, { windowMs: 60_000, max: 30 }).ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  try {
    return NextResponse.json(await getLiveNetwork());
  } catch {
    return NextResponse.json({ error: "network_unavailable" }, { status: 503 });
  }
}
