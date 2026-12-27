import { NextResponse } from "next/server";
import { readInvoicePayments, type InvoicePaymentPage } from "@/lib/invoice-payments";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Viewers polling the same start share one read. */
const SHARE_MS = 3_000;
const shared = new Map<number, { at: number; page: Promise<InvoicePaymentPage> }>();

export async function GET(req: Request) {
  if (!rateLimit(`invpay:${clientIp(req)}`, { windowMs: 60_000, max: 90 }).ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const raw = new URL(req.url).searchParams.get("from") ?? "";
  if (!/^\d{1,12}$/.test(raw)) return NextResponse.json({ error: "invalid_from" }, { status: 400 });
  const from = Math.floor(Number(raw) / 10_000);

  const now = Date.now();
  for (const [key, entry] of shared) if (now - entry.at > SHARE_MS) shared.delete(key);
  let entry = shared.get(from);
  if (!entry) {
    entry = { at: now, page: readInvoicePayments(from * 10_000) };
    shared.set(from, entry);
  }
  try {
    return NextResponse.json(await entry.page);
  } catch {
    shared.delete(from);
    return NextResponse.json({ error: "chain_unavailable" }, { status: 503 });
  }
}
