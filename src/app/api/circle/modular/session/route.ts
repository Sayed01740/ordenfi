import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "ordenfi_modular_cred";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function isValidCredential(value: unknown): value is { id: string; publicKey: string } {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    v.id.length > 0 &&
    typeof v.publicKey === "string" &&
    v.publicKey.startsWith("0x")
  );
}

export async function GET() {
  const store = await cookies();
  const raw = store.get(COOKIE_NAME)?.value;
  if (!raw) {
    return NextResponse.json({ ok: true, credential: null }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const parsed = JSON.parse(raw);
    if (!isValidCredential(parsed)) {
      return NextResponse.json({ ok: true, credential: null }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ ok: true, credential: parsed }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: true, credential: null }, { headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  const rl = await sharedRateLimit(`circle-modular-session:${clientIp(request)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  const body = await readLimitedJson(request, 16 * 1024);
  if (!body.ok || !body.value || typeof body.value !== "object") {
    return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 400 });
  }
  const cred = (body.value as { credential?: unknown }).credential;
  if (!isValidCredential(cred)) {
    return NextResponse.json({ ok: false, error: "invalid_credential" }, { status: 400 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, JSON.stringify(cred), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
