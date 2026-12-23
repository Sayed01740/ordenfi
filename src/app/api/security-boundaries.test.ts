import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));
import { GET as getTransactions, POST as postTransactions } from "./transactions/route";
import { POST as postCircleProxy } from "./circle/proxy/route";

describe("API Security Boundaries", () => {
  it("rejects unauthenticated GET /api/transactions with 401", async () => {
    const req = new Request("https://ordenfi.xyz/api/transactions");
    const res = await getTransactions(req);
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("authentication_required");
  });

  it("rejects invalid live txHash on Arc_Mainnet in POST /api/transactions with 400", async () => {
    const req = new Request("https://ordenfi.xyz/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "swap",
        status: "success",
        amount: "100",
        token: "USDC",
        tokenOut: "EURC",
        fromChain: "Arc_Mainnet",
        toChain: "Arc_Mainnet",
        executionMode: "live",
        txHash: "not-a-valid-hash",
        walletAddress: "0x1111111111111111111111111111111111111111",
      }),
    });
    const res = await postTransactions(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("invalid_live_tx_hash");
  });

  it("blocks arbitrary Circle API paths in POST /api/circle/proxy with 403", async () => {
    const req = new Request("https://ordenfi.xyz/api/circle/proxy?path=/v1/w3s/developer/wallets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await postCircleProxy(req);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("endpoint_not_allowed");
  });
});
