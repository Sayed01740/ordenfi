import { getPrisma } from "@/lib/db";

const DDL = {
  RateLimitBucket: [
    `CREATE TABLE IF NOT EXISTS "RateLimitBucket" ("keyHash" TEXT NOT NULL, "windowStart" TIMESTAMP(3) NOT NULL, "count" INTEGER NOT NULL DEFAULT 0, "expiresAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("keyHash", "windowStart"))`,
    `CREATE INDEX IF NOT EXISTS "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket" ("expiresAt")`,
  ],
  AppError: [
    `CREATE TABLE IF NOT EXISTS "AppError" ("id" TEXT NOT NULL, "source" TEXT NOT NULL, "message" TEXT NOT NULL, "stack" TEXT, "path" TEXT, "release" TEXT, "count" INTEGER NOT NULL DEFAULT 1, "firstSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AppError_pkey" PRIMARY KEY ("id"))`,
    `CREATE INDEX IF NOT EXISTS "AppError_lastSeen_idx" ON "AppError" ("lastSeen")`,
  ],
} as const;

function isMissingTable(error: unknown): boolean {
  const e = error as { meta?: { code?: string }; message?: string };
  return e?.meta?.code === "42P01" || /relation .* does not exist|42P01/i.test(e?.message ?? "");
}

/**
 * Runs a query, creating its table first if this database does not have it yet.
 * The schema is not pushed on deploy. Keep DDL above the same as prisma/schema.prisma.
 */
export async function withTable<T>(table: keyof typeof DDL, query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    // Two servers creating it at the same moment: one gets an error, and the table is there for both.
    for (const statement of DDL[table]) await getPrisma().$executeRawUnsafe(statement).catch(() => {});
    return query();
  }
}
