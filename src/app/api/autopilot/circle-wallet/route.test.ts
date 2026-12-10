import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Blockchain } from "@circle-fin/developer-controlled-wallets";

const sessionMocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  getSessionUser: sessionMocks.getSessionUser,
}));
import {
  circleBlockchainForArc,
  circleBlockchainForChainId,
  isCircleDevWalletConfigured,
  ownerRefId,
} from "@/lib/circle-dev-wallet";
import { createCircleVaultProvider } from "@/sdk/circle-autopilot";
import { GET, POST } from "./route";

describe("Circle Developer-Controlled Auto-Pilot Wallet", () => {
  const originalApiKey = process.env.CIRCLE_API_KEY;
  const originalCircleEntity = process.env.CIRCLE_ENTITY_SECRET;
  const originalEntity = process.env.ENTITY_SECRET;

  beforeEach(() => {
    delete process.env.CIRCLE_API_KEY;
    delete process.env.CIRCLE_ENTITY_SECRET;
    delete process.env.ENTITY_SECRET;
    sessionMocks.getSessionUser.mockResolvedValue({
      id: "signed",
      address: "0x1111111111111111111111111111111111111111",
    });
  });

  afterEach(() => {
    if (originalApiKey !== undefined) process.env.CIRCLE_API_KEY = originalApiKey;
    else delete process.env.CIRCLE_API_KEY;

    if (originalCircleEntity !== undefined) process.env.CIRCLE_ENTITY_SECRET = originalCircleEntity;
    else delete process.env.CIRCLE_ENTITY_SECRET;

    if (originalEntity !== undefined) process.env.ENTITY_SECRET = originalEntity;
    else delete process.env.ENTITY_SECRET;
  });

  it("maps Arc mainnet/testnet and normalizes owner refId", () => {
    expect(circleBlockchainForArc(true)).toBe(Blockchain.Arc);
    expect(circleBlockchainForArc(false)).toBe(Blockchain.ArcTestnet);
    expect(circleBlockchainForChainId(8453)).toBe(Blockchain.Base);
    expect(circleBlockchainForChainId(84532)).toBe(Blockchain.BaseSepolia);
    expect(circleBlockchainForChainId(42161)).toBe(Blockchain.Arb);
    expect(ownerRefId("0xAbCdEf0123456789AbCdEf0123456789AbCdEf01")).toBe(
      "ordenfi-ap:0xabcdef0123456789abcdef0123456789abcdef01",
    );
  });

  it("reports unconfigured when credentials are missing", async () => {
    expect(isCircleDevWalletConfigured()).toBe(false);
    const req = new NextRequest("http://localhost:3000/api/autopilot/circle-wallet?network=testnet");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { configured: boolean };
    expect(json.configured).toBe(false);
  });

  it("rejects POST with 503 when credentials are missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/autopilot/circle-wallet", {
      method: "POST",
      body: JSON.stringify({
        action: "init",
        ownerAddress: "0x1111111111111111111111111111111111111111",
        isMainnet: false,
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
  });

  it("validates ownerAddress on GET and POST when configured", async () => {
    process.env.CIRCLE_API_KEY = "TEST_API_KEY:abc:def";
    process.env.CIRCLE_ENTITY_SECRET = "00".repeat(32);
    expect(isCircleDevWalletConfigured()).toBe(true);

    const badGet = new NextRequest(
      "http://localhost:3000/api/autopilot/circle-wallet?ownerAddress=not-an-address",
    );
    const getRes = await GET(badGet);
    expect(getRes.status).toBe(400);

    const badPost = new NextRequest("http://localhost:3000/api/autopilot/circle-wallet", {
      method: "POST",
      body: JSON.stringify({
        action: "init",
        ownerAddress: "bad",
        isMainnet: false,
      }),
    });
    const postRes = await POST(badPost);
    expect(postRes.status).toBe(400);
  });

  it("rejects unauthenticated and mismatched-owner POST requests", async () => {
    process.env.CIRCLE_API_KEY = "TEST_API_KEY:abc:def";
    process.env.CIRCLE_ENTITY_SECRET = "00".repeat(32);

    sessionMocks.getSessionUser.mockResolvedValueOnce(null);
    const unauthReq = new NextRequest("http://localhost:3000/api/autopilot/circle-wallet", {
      method: "POST",
      body: JSON.stringify({
        action: "send_tx",
        ownerAddress: "0x1111111111111111111111111111111111111111",
        isMainnet: true,
        to: "0x2222222222222222222222222222222222222222",
        valueWei: "1000",
      }),
    });
    const unauthRes = await POST(unauthReq);
    expect(unauthRes.status).toBe(401);

    sessionMocks.getSessionUser.mockResolvedValueOnce({
      id: "signed",
      address: "0x9999999999999999999999999999999999999999",
    });
    const mismatchReq = new NextRequest("http://localhost:3000/api/autopilot/circle-wallet", {
      method: "POST",
      body: JSON.stringify({
        action: "send_tx",
        ownerAddress: "0x1111111111111111111111111111111111111111",
        isMainnet: true,
        to: "0x2222222222222222222222222222222222222222",
        valueWei: "1000",
      }),
    });
    const mismatchRes = await POST(mismatchReq);
    expect(mismatchRes.status).toBe(403);
  });

  it("exposes EIP-1193 accounts and chain switching on createCircleVaultProvider", async () => {
    const owner = "0x1111111111111111111111111111111111111111";
    const vault = "0x2222222222222222222222222222222222222222";
    const provider = createCircleVaultProvider(owner, vault, false);

    expect(await provider.request({ method: "eth_accounts" })).toEqual([vault]);
    expect(await provider.request({ method: "eth_chainId" })).toBe("0x4cef52");

    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x13b2" }],
    });
    expect(await provider.request({ method: "eth_chainId" })).toBe("0x13b2");

    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x2105" }],
    });
    expect(await provider.request({ method: "eth_chainId" })).toBe("0x2105");
  });
});
