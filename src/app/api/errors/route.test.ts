import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn(), limit: vi.fn(), executeRaw: vi.fn(), queryRaw: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionUser: mocks.user }));
vi.mock("@/lib/shared-rate-limit", () => ({ sharedRateLimit: mocks.limit }));
vi.mock("@/lib/db", () => ({ isDbConfigured: () => true, getPrisma: () => ({ $executeRaw: mocks.executeRaw, $queryRaw: mocks.queryRaw }) }));

import { GET, POST } from "./route";

const ADMIN = "0x" + "a1".repeat(20);
const post = (body: unknown) => POST(new Request("http://localhost/api/errors", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ORDENFI_ADMIN_WALLETS", ADMIN.toUpperCase().replace("0X", "0x"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.limit.mockResolvedValue({ ok: true });
  mocks.executeRaw.mockResolvedValue(1);
  mocks.queryRaw.mockResolvedValue([]);
});

describe("reporting", () => {
  it("cleans a report again on the server before storing or logging it", async () => {
    const secret = "cd".repeat(32);
    expect((await post({ source: "swap", message: `failed 0x${secret}`, path: "/app" })).status).toBe(204);
    expect(JSON.stringify(mocks.executeRaw.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(secret);
  });

  it("refuses bad or too many reports", async () => {
    expect((await post({ source: "server:swap", message: "pretending" })).status).toBe(400);
    expect((await post({ source: "swap", message: "x".repeat(20_000) })).status).toBe(400);
    mocks.limit.mockResolvedValue({ ok: false });
    expect((await post({ source: "swap", message: "again" })).status).toBe(429);
    expect(mocks.executeRaw).not.toHaveBeenCalled();
  });

  it("still answers when the database is down", async () => {
    mocks.executeRaw.mockRejectedValue(new Error("offline"));
    expect((await post({ source: "swap", message: "failed" })).status).toBe(204);
  });
});

describe("reading", () => {
  it("is only for the owner's signed-in wallet", async () => {
    mocks.user.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    mocks.user.mockResolvedValue({ id: "1", address: "0x" + "b2".repeat(20) });
    expect((await GET()).status).toBe(403);
    mocks.user.mockResolvedValue({ id: "1", address: ADMIN });
    expect((await GET()).status).toBe(200);
  });

  it("is closed to everyone until an owner wallet is set", async () => {
    vi.stubEnv("ORDENFI_ADMIN_WALLETS", "");
    mocks.user.mockResolvedValue({ id: "1", address: ADMIN });
    expect((await GET()).status).toBe(403);
  });
});
