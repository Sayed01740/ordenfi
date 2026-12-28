import { createHmac } from "node:crypto";
import { getPrisma, isDbConfigured } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { withTable } from "@/lib/shared-table";

const DB_WAIT_MS = 1_500;
const DB_PAUSE_MS = 10_000;
let pausedUntil = 0;

type Result = ReturnType<typeof rateLimit>;

async function countInDatabase(key: string, windowMs: number, max: number, now: number): Promise<{ count: number; resetAt: number }> {
  const start = Math.floor(now / windowMs) * windowMs;
  const resetAt = start + windowMs;
  // Keys hold an IP address, so only a keyed hash is stored.
  const keyHash = createHmac("sha256", process.env.AUTH_SECRET?.trim() || "ordenfi-local").update(key).digest("hex");
  const db = getPrisma();
  const rows = await withTable("RateLimitBucket", () => db.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "RateLimitBucket" ("keyHash", "windowStart", "count", "expiresAt")
    VALUES (${keyHash}, ${new Date(start)}, 1, ${new Date(resetAt)})
    ON CONFLICT ("keyHash", "windowStart")
    DO UPDATE SET "count" = LEAST("RateLimitBucket"."count" + 1, ${max + 1})
    RETURNING "count"
  `);
  if (Math.random() < 0.01) {
    await db.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" <= ${new Date(now)}`;
  }
  const count = Number(rows[0]?.count);
  if (!Number.isSafeInteger(count)) throw new Error("Rate limit query returned no count.");
  return { count, resetAt };
}

/**
 * One limit across every server instance, for endpoints that cost money or guard sign-in.
 * If the database is slow or down, the per-instance limit decides, so the app keeps working.
 */
export async function sharedRateLimit(key: string, opts: { windowMs: number; max: number }): Promise<Result> {
  const local = rateLimit(key, opts);
  const now = Date.now();
  if (!local.ok || !isDbConfigured() || now < pausedUntil) return local;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { count, resetAt } = await Promise.race([
      countInDatabase(key, opts.windowMs, opts.max, now),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), DB_WAIT_MS);
      }),
    ]);
    return { ok: count <= opts.max, remaining: Math.max(0, opts.max - count), resetAt };
  } catch (error) {
    pausedUntil = now + DB_PAUSE_MS;
    console.warn("[rate-limit] shared limit unavailable, using this instance's limit", error instanceof Error ? error.message : error);
    return local;
  } finally {
    clearTimeout(timer);
  }
}
