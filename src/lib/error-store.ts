import { createHash } from "node:crypto";
import { getPrisma, isDbConfigured } from "@/lib/db";
import { cleanErrorText, isExpectedError } from "@/lib/error-text";
import { withTable } from "@/lib/shared-table";

const WAIT_MS = 2_000;
const KEEP_DAYS = 30;
const KEEP_ROWS = 1_000;

export type StoredError = {
  id: string;
  source: string;
  message: string;
  stack: string | null;
  path: string | null;
  release: string | null;
  count: number;
  firstSeen: Date;
  lastSeen: Date;
};

type ErrorInput = { source: string; message: unknown; stack?: unknown; path?: string };

async function write(input: ErrorInput): Promise<void> {
  const source = input.source.slice(0, 60);
  const message = cleanErrorText(input.message, 500) || "Unknown error";
  const stack = input.stack ? cleanErrorText(input.stack, 2_000) : null;
  const path = input.path ? cleanErrorText(input.path, 200) : null;
  const release = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;
  console.warn("[ordenfi-error]", JSON.stringify({ source, message, path, release }));
  if (!isDbConfigured()) return;

  // The same fault with different numbers in it is one row with a count.
  const id = createHash("sha256").update(`${source}|${message.replace(/\d+/g, "#")}`).digest("hex").slice(0, 32);
  const now = new Date();
  const db = getPrisma();
  await withTable("AppError", () => db.$executeRaw`
    INSERT INTO "AppError" ("id", "source", "message", "stack", "path", "release", "count", "firstSeen", "lastSeen")
    VALUES (${id}, ${source}, ${message}, ${stack}, ${path}, ${release}, 1, ${now}, ${now})
    ON CONFLICT ("id") DO UPDATE SET
      "count" = "AppError"."count" + 1, "message" = EXCLUDED."message", "stack" = EXCLUDED."stack",
      "path" = EXCLUDED."path", "release" = EXCLUDED."release", "lastSeen" = EXCLUDED."lastSeen"
  `);
  if (Math.random() < 0.02) {
    await db.$executeRaw`
      DELETE FROM "AppError" WHERE "lastSeen" < ${new Date(now.getTime() - KEEP_DAYS * 86_400_000)}
        OR "id" IN (SELECT "id" FROM "AppError" ORDER BY "lastSeen" DESC OFFSET ${KEEP_ROWS})
    `;
  }
}

/** Stores a failure. Never throws, and gives up after two seconds so it cannot hold up a response. */
export async function saveError(input: ErrorInput): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([write(input), new Promise((resolve) => { timer = setTimeout(resolve, WAIT_MS); })]);
  } catch (error) {
    console.warn("[ordenfi-error] could not be stored", error instanceof Error ? error.name : "");
  } finally {
    clearTimeout(timer);
  }
}

export async function saveServerError(source: string, error: unknown, path?: string): Promise<void> {
  if (isExpectedError(error)) return;
  await saveError({ source: `server:${source}`, message: error, stack: error instanceof Error ? error.stack : undefined, path });
}

export async function listErrors(limit = 200): Promise<StoredError[]> {
  return withTable("AppError", () => getPrisma().$queryRaw<StoredError[]>`
    SELECT "id", "source", "message", "stack", "path", "release", "count", "firstSeen", "lastSeen"
    FROM "AppError" ORDER BY "lastSeen" DESC LIMIT ${limit}
  `);
}

/** Wallets allowed to read the error list. Nobody can until ORDENFI_ADMIN_WALLETS is set. */
export function isAdminWallet(address: string): boolean {
  const allowed = (process.env.ORDENFI_ADMIN_WALLETS ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  return allowed.includes(address.toLowerCase());
}
