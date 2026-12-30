import { NextResponse } from "next/server";
import { getLiveRates, RATE_AMOUNTS } from "@/lib/live-rates";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Indicative USDC to EURC prices for the home page. The app asks for a fresh quote before anyone signs. */
export async function GET(req: Request) {
  if (!rateLimit(`live-rates:${clientIp(req)}`, { windowMs: 60_000, max: 30 }).ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const asked = new URL(req.url).searchParams.get("amount");
  const amount = RATE_AMOUNTS.find((value) => value === asked);
  if (!amount) return NextResponse.json({ error: "invalid_amount", allowed: RATE_AMOUNTS }, { status: 400 });
  try {
    return NextResponse.json(await getLiveRates(amount));
  } catch {
    return NextResponse.json({ error: "rates_unavailable" }, { status: 503 });
  }
}
