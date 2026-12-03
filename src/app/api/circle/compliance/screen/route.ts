import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { screenAddressWithCircleCompliance } from "@/lib/circle-compliance";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const rl = rateLimit(`circle-compliance:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const parsed = await readLimitedJson(req, 4 * 1024);
  if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const body = parsed.value as Record<string, unknown>;
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const chainId = typeof body.chainId === "number" ? body.chainId : Number(body.chainId || 5042);

  if (!isAddress(address)) {
    return NextResponse.json({ error: "invalid_address" }, { status: 400 });
  }

  const result = await screenAddressWithCircleCompliance({
    address,
    chainId: Number.isFinite(chainId) ? chainId : 5042,
  });

  return NextResponse.json(result, {
    status: result.allowed ? 200 : 403,
    headers: { "Cache-Control": "no-store" },
  });
}
