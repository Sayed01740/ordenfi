import { NextResponse } from "next/server";
import { clientIp } from "@/lib/rate-limit";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import {
  getCircleApiKey,
  isValidEthereumAddress,
  isValidUserToken,
} from "@/lib/circle-pw-server";
import { upsertUser } from "@/lib/siwe";
import { createSession, setSessionCookie } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Circle email wallets get no server session outside local development.
 * Before allowing one here, require proof from the wallet's owner, such as an approved PIN challenge.
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = await sharedRateLimit(`circle-auth:${ip}`, { windowMs: 60_000, max: 20 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const bodyResult = await readLimitedJson(req, 16 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_request" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const raw = bodyResult.value;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const body = raw as { userToken?: unknown; walletId?: unknown; address?: unknown };

  const { userToken, walletId, address } = body;
  if (!isValidUserToken(userToken)) {
    return NextResponse.json({ error: "invalid_user_token" }, { status: 400 });
  }

  if (address !== undefined && !isValidEthereumAddress(address)) {
    return NextResponse.json({ error: "invalid_address" }, { status: 400 });
  }

  if (getCircleApiKey()) {
    if (typeof walletId !== "string" || !walletId.trim()) {
      return NextResponse.json(
        { error: "wallet_id_required", message: "walletId is required to verify Circle wallet ownership." },
        { status: 400 },
      );
    }
    // Circle hands out a user token for an email alone, so it does not prove who is asking.
    return NextResponse.json(
      { error: "pin_verification_required", message: "A Circle user token alone cannot start a session." },
      { status: 403 },
    );
  }
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "circle_config_missing", message: "CIRCLE_API_KEY is not configured on the server." },
      { status: 500 },
    );
  }

  console.warn("[circle-auth] Local development mode: CIRCLE_API_KEY not configured, creating dev session for", address);
  if (typeof address !== "string" || !isValidEthereumAddress(address)) {
    return NextResponse.json({ error: "invalid_address", message: "Valid address is required for local Circle auth." }, { status: 400 });
  }
  const user = await upsertUser(address.toLowerCase());
  const token = await createSession(user.id, user.address);
  await setSessionCookie(token);

  return NextResponse.json({ ok: true, address: user.address });
}
