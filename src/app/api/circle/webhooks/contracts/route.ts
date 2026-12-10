import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  getRecentMonitoredContractEvents,
  recordMonitoredContractEvent,
  verifyCircleWebhookSignature,
} from "@/lib/circle-scp-monitor";
import { readLimitedText } from "@/lib/read-limited-text";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = rateLimit(`circle-webhook-get:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") || 25);
  const events = getRecentMonitoredContractEvents(Number.isFinite(limit) ? limit : 25);
  return NextResponse.json(
    {
      ok: true,
      count: events.length,
      events,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const rl = rateLimit(`circle-webhook-post:${clientIp(req)}`, { windowMs: 60_000, max: 120 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const rawResult = await readLimitedText(req, 128 * 1024);
  if (!rawResult.ok) {
    return NextResponse.json(
      { error: rawResult.reason === "too_large" ? "payload_too_large" : "invalid_body" },
      { status: rawResult.reason === "too_large" ? 413 : 400 },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawResult.value);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const signature = req.headers.get("x-circle-signature");
  const keyId = req.headers.get("x-circle-key-id");
  const requireStrictSig =
    process.env.ORDENFI_REQUIRE_CIRCLE_WEBHOOK_SIGNATURE === "true" ||
    (process.env.NODE_ENV === "production" &&
      process.env.ORDENFI_REQUIRE_CIRCLE_WEBHOOK_SIGNATURE !== "false");

  const signatureVerified = await verifyCircleWebhookSignature({
    rawBody: rawResult.value,
    signature,
    keyId,
  });

  if (requireStrictSig && !signatureVerified) {
    return NextResponse.json({ error: "invalid_circle_webhook_signature" }, { status: 401 });
  }

  const recorded = recordMonitoredContractEvent(
    payload as Record<string, unknown>,
    signatureVerified,
  );
  if (recorded) {
    console.info("[OrdenFi] Circle SCP contract event recorded", {
      blockchain: recorded.blockchain,
      contractAddress: recorded.contractAddress,
      eventName: recorded.eventName,
      txHash: recorded.txHash,
      signatureVerified: recorded.signatureVerified,
    });
  }

  return NextResponse.json(
    { ok: true, recorded: Boolean(recorded), signatureVerified },
    { headers: { "Cache-Control": "no-store" } },
  );
}
