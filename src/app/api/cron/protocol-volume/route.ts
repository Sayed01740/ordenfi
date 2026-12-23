import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getArcMainnetProtocolVolume } from "@/lib/protocol-volume";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  } else {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "cron_secret_not_configured" }, { status: 503 });
    }
    const rl = rateLimit(`cron-protocol-volume:${clientIp(req)}`, { windowMs: 60_000, max: 12 });
    if (!rl.ok) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
  }

  try {
    const summary = await getArcMainnetProtocolVolume({ forceRefresh: true });
    return NextResponse.json({ ok: true, data: summary }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to refresh protocol volume.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
