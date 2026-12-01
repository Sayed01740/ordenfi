import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resolveLifiChainAndToken } from "@/blockchain/lifi-service";
import { POST as quotePost } from "./route";
import { GET as statusGet } from "../status/route";
import { GET as tokensGet } from "../tokens/route";

describe("LI.FI Integration", () => {
  it("resolves Arc Mainnet, Arc Testnet, and Base tokens accurately", () => {
    const arcUsdc = resolveLifiChainAndToken("Arc_Mainnet", "USDC");
    expect(arcUsdc.chainId).toBe(5042);
    expect(arcUsdc.decimals).toBe(6);
    expect(arcUsdc.tokenAddress).toBe("0x3600000000000000000000000000000000000000");

    const arcCirBtc = resolveLifiChainAndToken("Arc_Mainnet", "cirBTC");
    expect(arcCirBtc.chainId).toBe(5042);
    expect(arcCirBtc.decimals).toBe(8);

    const dynamicCustom = resolveLifiChainAndToken("Arc_Mainnet", "VIRTUAL", {
      address: "0x8C4252c87081c88c6Ad57d6dD97E1cAFebF842B7",
      decimals: 18,
    });
    expect(dynamicCustom.decimals).toBe(18);
    expect(dynamicCustom.tokenAddress).toBe("0x8C4252c87081c88c6Ad57d6dD97E1cAFebF842B7");

    const arcTestnetUsdc = resolveLifiChainAndToken("Arc_Testnet", "USDC");
    expect(arcTestnetUsdc.chainId).toBe(5042002);
    expect(arcTestnetUsdc.decimals).toBe(6);

    const baseEth = resolveLifiChainAndToken("Base", "ETH");
    expect(baseEth.chainId).toBe(8453);
    expect(baseEth.decimals).toBe(18);
    expect(baseEth.tokenAddress).toBe("0x0000000000000000000000000000000000000000");
  });

  it("rejects invalid LI.FI quote payloads with 400", async () => {
    const req = new Request("http://localhost:3000/api/lifi/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromChain: 5042,
        toChain: 8453,
        fromToken: "0x3600000000000000000000000000000000000000",
        toToken: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        fromAmount: "not-an-int",
        fromAddress: "bad-address",
      }),
    });
    const res = await quotePost(req);
    expect(res.status).toBe(400);
  });

  it("rejects invalid txHash on /api/lifi/status with 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/lifi/status?txHash=0x123");
    const res = await statusGet(req);
    expect(res.status).toBe(400);
  });

  it("rejects invalid chains on /api/lifi/tokens with 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/lifi/tokens?chains=arc,base");
    const res = await tokensGet(req);
    expect(res.status).toBe(400);
  });
});
