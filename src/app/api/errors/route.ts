import { NextResponse } from "next/server";
import { z } from "zod";
import { isDbConfigured } from "@/lib/db";
import { isAdminWallet, listErrors, saveError } from "@/lib/error-store";
import { clientIp } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import { getSessionUser } from "@/lib/session";
import { sharedRateLimit } from "@/lib/shared-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reportSchema = z.object({
  source: z.string().regex(/^[a-z-]{1,30}$/),
  message: z.string().min(1).max(500),
  stack: z.string().max(2_000).optional(),
  path: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const mine = await sharedRateLimit(`errors:${clientIp(req)}`, { windowMs: 60_000, max: 20 });
  if (!mine.ok) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const body = await readLimitedJson(req, 12 * 1024);
  const report = body.ok ? reportSchema.safeParse(body.value) : null;
  if (!report?.success) return NextResponse.json({ error: "invalid_report" }, { status: 400 });

  const everyone = await sharedRateLimit("errors:all", { windowMs: 60_000, max: 300 });
  if (everyone.ok) await saveError(report.data);
  return new NextResponse(null, { status: 204 });
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "authentication_required" }, { status: 401 });
  if (!isAdminWallet(user.address)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!isDbConfigured()) return NextResponse.json({ error: "database_unavailable" }, { status: 503 });
  try {
    return NextResponse.json({ errors: await listErrors() });
  } catch {
    return NextResponse.json({ error: "database_unavailable" }, { status: 503 });
  }
}
