import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import { isSigningMethod } from "@/lib/bridge-debug";
import { getSessionUser } from "@/lib/session";
import { listBridgeDiagnosticEvents, logBridgeDiagnosticEvent } from "@/lib/tx-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BODY_BYTES = 256_000;

function redact(value: unknown): unknown {
  if (value === null || value === undefined || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 200).map(redact);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 500)) {
      if (/private|signature|secret|seed|mnemonic|password|authorization|cookie|access.?token|refresh.?token|api.?key/i.test(key)) out[key] = "[redacted]";
      else out[key] = redact(item);
    }
    return out;
  }
  return String(value);
}

/** Pages opened before the browser stopped sending signatures can still send them, so drop them here too. */
function redactEvent(event: unknown): unknown {
  const out = redact(event);
  if (out && typeof out === "object" && isSigningMethod((out as { method?: unknown }).method)) {
    return { ...out, data: "[redacted]" };
  }
  return out;
}

export async function POST(request: Request) {
  const rl = rateLimit(`bridgeDiag:${clientIp(request)}`, { windowMs: 60_000, max: 300 });
  if (!rl.ok) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const bodyResult = await readLimitedJson(request, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { ok: false, error: bodyResult.reason === "too_large" ? "payload_too_large" : "invalid_diagnostic_payload" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const raw = bodyResult.value;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ ok: false, error: "invalid_diagnostic_payload" }, { status: 400 });
  }
  try {
    const body = raw as { sessionId?: string; event?: unknown; walletAddress?: string };
    if (!body.sessionId || !body.event) return NextResponse.json({ ok: false, error: "sessionId_and_event_required" }, { status: 400 });
    const session = await getSessionUser();
    const scopedWallet = session?.address || undefined;
    const event = redactEvent(body.event);
    const saved = scopedWallet
      ? await logBridgeDiagnosticEvent(event, body.sessionId, scopedWallet)
      : false;
    console.info("[AGFUSION_BRIDGE_DIAGNOSTIC]", JSON.stringify({ sessionId: body.sessionId, event }));
    return NextResponse.json({ ok: true, saved, storage: saved ? "database" : "browser_only", receivedAt: new Date().toISOString() });
  } catch (error) {
    console.error("[AGFUSION_BRIDGE_DIAGNOSTIC_ERROR]", error);
    return NextResponse.json({ ok: false, error: "invalid_diagnostic_payload" }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const rl = rateLimit(`bridgeDiagGet:${clientIp(request)}`, { windowMs: 60_000, max: 120 });
  if (!rl.ok) return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  const user = await getSessionUser();
  if (!user || user.id === "ephemeral" || user.id.startsWith("mem_")) {
    return NextResponse.json({ ok: false, error: "authentication_required" }, { status: 401 });
  }
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId") || undefined;
  const requestedWallet = url.searchParams.get("walletAddress")?.toLowerCase();
  if (requestedWallet && requestedWallet !== user.address.toLowerCase()) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const events = await listBridgeDiagnosticEvents({
    sessionId,
    walletAddress: user.address.toLowerCase(),
    limit: Math.min(Math.max(Number(url.searchParams.get("limit") || 200), 1), 500),
  });
  return NextResponse.json({ ok: true, storage: events.length ? "database" : "empty_or_db_unavailable", eventCount: events.length, events });
}
