import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearComplianceCacheForTest,
  mapChainIdToCircleComplianceChain,
  screenAddressWithCircleCompliance,
} from "@/lib/circle-compliance";

describe("Circle Compliance Engine screening", () => {
  const originalKey = process.env.CIRCLE_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearComplianceCacheForTest();
  });

  afterEach(() => {
    process.env.CIRCLE_API_KEY = originalKey;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("maps Arc Mainnet and Testnet chain IDs correctly", () => {
    expect(mapChainIdToCircleComplianceChain(5042)).toBe("ARC");
    expect(mapChainIdToCircleComplianceChain(5042002)).toBe("ARC-TESTNET");
    expect(mapChainIdToCircleComplianceChain(8453)).toBe("BASE");
  });

  it("fails open when CIRCLE_API_KEY is not configured", async () => {
    delete process.env.CIRCLE_API_KEY;
    const res = await screenAddressWithCircleCompliance({
      address: "0x1111111111111111111111111111111111111111",
      chainId: 5042,
    });
    expect(res.allowed).toBe(true);
    expect(res.status).toBe("skipped");
  });

  it("approves clean addresses returned by Circle Compliance", async () => {
    process.env.CIRCLE_API_KEY = "LIVE_API_KEY:abc:def";
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ data: { result: "APPROVED", decision: { actions: ["APPROVE"] } } }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const res = await screenAddressWithCircleCompliance({
      address: "0x2222222222222222222222222222222222222222",
      chainId: 5042,
    });
    expect(res.allowed).toBe(true);
    expect(res.status).toBe("approved");
  });

  it("blocks sanctioned/high-risk addresses flagged with DENY", async () => {
    process.env.CIRCLE_API_KEY = "LIVE_API_KEY:abc:def";
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            result: "DENIED",
            decision: {
              actions: ["DENY"],
              ruleName: "OFAC Sanctions List",
              reasons: [{ riskCategories: ["SANCTIONS"] }],
            },
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const res = await screenAddressWithCircleCompliance({
      address: "0x3333333333333333333333333333333333333333",
      chainId: 5042,
    });
    expect(res.allowed).toBe(false);
    expect(res.status).toBe("denied");
    expect(res.reason).toContain("OFAC");
    expect(res.riskCategories).toEqual(["SANCTIONS"]);
  });

  it("fails open gracefully when Circle Compliance API returns HTTP 403/503", async () => {
    process.env.CIRCLE_API_KEY = "LIVE_API_KEY:abc:def";
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("Forbidden", { status: 403 }),
    ) as unknown as typeof fetch;

    const res = await screenAddressWithCircleCompliance({
      address: "0x4444444444444444444444444444444444444444",
      chainId: 5042,
    });
    expect(res.allowed).toBe(true);
    expect(res.status).toBe("unavailable");
  });
});
