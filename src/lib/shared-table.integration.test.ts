import { beforeAll, describe, expect, it } from "vitest";
import { getPrisma } from "./db";
import { listErrors, saveError } from "./error-store";
import { sharedRateLimit } from "./shared-rate-limit";

/** Needs a throwaway PostgreSQL. CI starts one; elsewhere this is skipped. */
describe.skipIf(process.env.POSTGRES_INTEGRATION !== "1")("shared tables on real PostgreSQL", () => {
  beforeAll(async () => {
    await getPrisma().$executeRawUnsafe('DROP TABLE IF EXISTS "RateLimitBucket"');
    await getPrisma().$executeRawUnsafe('DROP TABLE IF EXISTS "AppError"');
  });

  it("creates the table when missing and counts what other servers already used", async () => {
    const key = `test:${Date.now()}`;
    const window = { windowMs: 3_600_000, max: 3 };
    expect(await sharedRateLimit(key, window)).toMatchObject({ ok: true, remaining: 2 });

    // Another server has used the rest of the allowance.
    await getPrisma().$executeRaw`UPDATE "RateLimitBucket" SET "count" = 3`;
    expect(await sharedRateLimit(key, window)).toMatchObject({ ok: false, remaining: 0 });
  });

  it("stores a hash, not the visitor's address", async () => {
    await sharedRateLimit("ai:203.0.113.7", { windowMs: 3_600_000, max: 5 });
    const rows = await getPrisma().$queryRaw<Array<{ keyHash: string }>>`SELECT "keyHash" FROM "RateLimitBucket"`;
    expect(rows.every((row) => /^[0-9a-f]{64}$/.test(row.keyHash))).toBe(true);
  });

  it("keeps one row for a repeated fault and counts it", async () => {
    await saveError({ source: "swap", message: "Reverted after 12 seconds", path: "/app" });
    await saveError({ source: "swap", message: "Reverted after 47 seconds", path: "/app" });
    const rows = await listErrors();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "swap", count: 2, message: "Reverted after 47 seconds" });
  });
});
