import { NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { clientIp } from "@/lib/rate-limit";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import { getCircleApiKey, isValidEmail } from "@/lib/circle-pw-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ask Circle to email a one-time code. The reply only lets this device check that code:
 * the user token comes from Circle's own code window, never from here, because an email
 * address alone does not prove who is asking.
 */
export async function POST(req: Request) {
  const rl = await sharedRateLimit(`circle-token:${clientIp(req)}`, {
    windowMs: 60_000,
    max: 15,
  });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const fetchSite = req.headers.get("sec-fetch-site");
  if (process.env.NODE_ENV === "production" && fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site") {
    return NextResponse.json({ error: "cross_origin_forbidden" }, { status: 403 });
  }

  const bodyResult = await readLimitedJson(req, 8192);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_json" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const raw = bodyResult.value;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const body = raw as { email?: unknown; deviceId?: unknown };

  if (!isValidEmail(body.email)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }
  if (typeof body.deviceId !== "string" || !body.deviceId.trim() || body.deviceId.length > 200) {
    return NextResponse.json({ error: "invalid_device_id" }, { status: 400 });
  }

  const apiKey = getCircleApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: "CIRCLE_API_KEY is not configured" },
      { status: 500 },
    );
  }

  const email = body.email.toLowerCase();
  const hash = createHash("sha256").update(email).digest("hex");
  const emailRl = await sharedRateLimit(`circle-token-email:${hash}`, { windowMs: 300_000, max: 5 });
  if (!emailRl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const response = await fetch("https://api.circle.com/v1/w3s/users/email/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ idempotencyKey: randomUUID(), deviceId: body.deviceId, email }),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);

  const { deviceToken, deviceEncryptionKey, otpToken } = data?.data ?? {};
  if (!response?.ok || !deviceToken || !deviceEncryptionKey || !otpToken) {
    console.error("[Circle PW] Email code error:", { status: response?.status, code: data?.code });
    return NextResponse.json({ error: "Could not send the email code. Try again later." }, { status: 502 });
  }

  return NextResponse.json(
    { deviceToken, deviceEncryptionKey, otpToken },
    { headers: { "Cache-Control": "no-store" } },
  );
}
