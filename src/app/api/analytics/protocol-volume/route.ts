import { saveServerError } from "@/lib/error-store";
import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getArcMainnetProtocolVolume, syncProtocolVolume } from "@/lib/protocol-volume";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Leaves room for one last scan before the function limit. */
const SYNC_BUDGET_MS = 40_000;

export async function GET(req: Request) {
  const rl = rateLimit(`protocol-volume:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  try {
    const params = new URL(req.url).searchParams;
    const sync = params.get("sync") === "1";
    if (sync && !rateLimit("protocol-volume-sync", { windowMs: 60_000, max: 2 }).ok) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    // The daily job in vercel.json uses sync=1 so history stays warm without visitors.
    const summary = sync
      ? await syncProtocolVolume(SYNC_BUDGET_MS)
      : await getArcMainnetProtocolVolume({ fast: params.get("fast") === "1" });
    if (!summary) {
      return NextResponse.json({ configured: false, data: null }, { status: 200 });
    }
    const headers = { "Cache-Control": "private, no-cache, no-store, max-age=0" };
    return NextResponse.json({ configured: true, data: summary }, { status: 200, headers });
  } catch (err) {
    await saveServerError("analytics", err);
    return NextResponse.json(
      { configured: true, data: null, error: "protocol_volume_unavailable" },
      { status: 503 },
    );
  }
}
