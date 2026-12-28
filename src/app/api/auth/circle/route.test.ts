import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  getCircleApiKey: vi.fn(),
  isValidEthereumAddress: vi.fn(),
  isValidUserToken: vi.fn(),
  upsertUser: vi.fn(),
  createSession: vi.fn(),
  setSessionCookie: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "circle-auth-test",
  rateLimit: () => ({ ok: true }),
}));
vi.mock("@/lib/circle-pw-server", () => ({
  getCircleApiKey: mocks.getCircleApiKey,
  isValidEthereumAddress: mocks.isValidEthereumAddress,
  isValidUserToken: mocks.isValidUserToken,
}));
vi.mock("@/lib/siwe", () => ({ upsertUser: mocks.upsertUser }));
vi.mock("@/lib/session", () => ({
  createSession: mocks.createSession,
  setSessionCookie: mocks.setSessionCookie,
}));

afterEach(() => vi.clearAllMocks());

it("does not turn a Circle user token into a session, as anyone can get one with an email", async () => {
  mocks.isValidUserToken.mockReturnValue(true);
  mocks.getCircleApiKey.mockReturnValue("key");
  const response = await POST(new Request("http://localhost/api/auth/circle", {
    method: "POST",
    body: JSON.stringify({ userToken: "token-for-someone", walletId: "wallet-1" }),
  }));
  expect(response.status).toBe(403);
  expect(mocks.createSession).not.toHaveBeenCalled();
  expect(mocks.setSessionCookie).not.toHaveBeenCalled();
});

describe("POST /api/auth/circle body limit", () => {
  it("rejects oversized streamed JSON before Circle auth or session work", async () => {
    const request = new Request("http://localhost/api/auth/circle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userToken: "x".repeat(17 * 1024), walletId: "wallet-1" }),
    });

    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "request_too_large" });
    expect(mocks.upsertUser).not.toHaveBeenCalled();
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("rejects non-object JSON without destructuring it", async () => {
    const response = await POST(new Request("http://localhost/api/auth/circle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(null),
    }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_request" });
  });
});
