import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ configured: true, queryRaw: vi.fn(), executeRaw: vi.fn(), executeRawUnsafe: vi.fn() }));
vi.mock("@/lib/db", () => ({
  isDbConfigured: () => db.configured,
  getPrisma: () => ({ $queryRaw: db.queryRaw, $executeRaw: db.executeRaw, $executeRawUnsafe: db.executeRawUnsafe }),
}));

const window = { windowMs: 60_000, max: 2 };
let sharedRateLimit: typeof import("./shared-rate-limit").sharedRateLimit;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  db.configured = true;
  db.executeRaw.mockResolvedValue(0);
  db.executeRawUnsafe.mockResolvedValue(0);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  ({ sharedRateLimit } = await import("./shared-rate-limit"));
});
afterEach(() => vi.useRealTimers());

it("blocks when the other servers have used the allowance", async () => {
  db.queryRaw.mockResolvedValue([{ count: 3 }]);
  expect((await sharedRateLimit("a", window)).ok).toBe(false);
});

it("creates a missing table and tries again", async () => {
  db.queryRaw.mockRejectedValueOnce({ code: "P2010", meta: { code: "42P01" } }).mockResolvedValue([{ count: 1 }]);
  expect(await sharedRateLimit("b", window)).toMatchObject({ ok: true, remaining: 1 });
  expect(db.executeRawUnsafe).toHaveBeenCalledTimes(2);
});

it("uses this server's own limit when the database fails, without asking it again at once", async () => {
  db.queryRaw.mockRejectedValue(new Error("offline"));
  expect((await sharedRateLimit("c", window)).ok).toBe(true);
  expect((await sharedRateLimit("c", window)).ok).toBe(true);
  expect((await sharedRateLimit("c", window)).ok).toBe(false);
  expect(db.queryRaw).toHaveBeenCalledOnce();
});

it("does not wait for a slow database", async () => {
  vi.useFakeTimers();
  db.queryRaw.mockReturnValue(new Promise(() => {}));
  const result = sharedRateLimit("d", window);
  await vi.advanceTimersByTimeAsync(1_600);
  expect((await result).ok).toBe(true);
});

it("never touches the database when it is not configured", async () => {
  db.configured = false;
  expect((await sharedRateLimit("e", window)).ok).toBe(true);
  expect(db.queryRaw).not.toHaveBeenCalled();
});
