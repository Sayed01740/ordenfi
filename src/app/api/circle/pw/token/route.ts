import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { clientIp } from "@/lib/rate-limit";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import { getCircleApiKey, isValidEmail } from "@/lib/circle-pw-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const body = raw as { email?: unknown };

  if (!isValidEmail(body.email)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }

  const apiKey = getCircleApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: "CIRCLE_API_KEY is not configured" },
      { status: 500 },
    );
  }

  // userId is a deterministic *identifier* derived from the email so the same
  // person always gets the same Circle wallet. It is not a credential: Circle
  // still requires the wallet owner to approve every challenge with their PIN,
  // so deriving it from a known email grants no execution ability.
  const hash = createHash("md5").update(body.email.toLowerCase()).digest("hex");
  const emailRl = await sharedRateLimit(`circle-token-email:${hash}`, { windowMs: 300_000, max: 5 });
  if (!emailRl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const userId = [
    hash.substring(0, 8),
    hash.substring(8, 12),
    hash.substring(12, 16),
    hash.substring(16, 20),
    hash.substring(20, 32),
  ].join("-");

  let response = await fetch("https://api.circle.com/v1/w3s/users/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ userId }),
  });

  let data = await response.json();

  // If user doesn't exist, create the user and try again
  if (!response.ok && data?.message?.includes("Cannot find the userId")) {
    const createRes = await fetch("https://api.circle.com/v1/w3s/users", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ userId }),
    });

    if (!createRes.ok) {
      const createData = await createRes.json();
      console.error("[Circle PW] Create User Error:", createData);
      return NextResponse.json(
        { error: createData.message || "Failed to create Circle user" },
        { status: createRes.status },
      );
    }

    // Retry token generation
    response = await fetch("https://api.circle.com/v1/w3s/users/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ userId }),
    });
    data = await response.json();
  }

  if (!response.ok) {
    console.error("[Circle PW] Token Error:", data);
    return NextResponse.json(
      { error: data.message || "Failed to generate Circle user token" },
      { status: response.status },
    );
  }

  return NextResponse.json({
    userToken: data.data.userToken,
    encryptionKey: data.data.encryptionKey,
    userId,
  });
}
