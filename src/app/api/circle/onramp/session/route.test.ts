import { afterEach, beforeEach, expect, it, vi } from "vitest";

const createSession = vi.hoisted(() => vi.fn());
vi.mock("@circle-fin/app-kit/server", () => ({
  createAppServerKit: () => ({ onramp: { createSession } }),
  KitError: class KitError extends Error {},
}));
// A sign-in for another account, as left behind when the user switches accounts in the wallet.
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ address: `0x${"a".repeat(40)}` }) }));

import { POST } from "@/app/api/circle/onramp/session/route";

const post = (destinationAddress: string) =>
  POST(new Request("https://ordenfi.xyz/api/circle/onramp/session", { method: "POST", body: JSON.stringify({ destinationAddress }) }));

beforeEach(() => {
  vi.stubEnv("CIRCLE_API_KEY", "test");
  createSession.mockReset().mockResolvedValue({ sessionToken: "t" });
});
afterEach(() => vi.unstubAllEnvs());

it("buys for the connected wallet even when an older sign-in is for another account", async () => {
  const wallet = `0x${"B".repeat(40)}`;
  expect((await post(wallet)).status).toBe(200);
  expect(createSession).toHaveBeenCalledWith({ appUserId: `agfusion:${wallet.toLowerCase()}`, destinationAddress: wallet });
});

it("refuses an address that is not a wallet", async () => {
  expect((await post("0x123")).status).toBe(400);
  expect(createSession).not.toHaveBeenCalled();
});
