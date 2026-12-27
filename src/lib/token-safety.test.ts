import { describe, expect, it } from "vitest";
import { resolveLifiChainAndToken } from "@/blockchain/lifi-service";
import { isLookalikeToken, pickTokenBySymbol, unverifiedTokenWarning } from "./token-safety";

const FAKE = "0x8e98a62a995a50eca9979bfa016f91bf36a8f9d9" as const;
const USDC = "0x3600000000000000000000000000000000000000";
const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";

describe("token safety", () => {
  it("resolves Circle tokens to the official address even when handed a lookalike", () => {
    expect(resolveLifiChainAndToken("Arc_Mainnet", "USDC", { address: FAKE, decimals: 18 })).toMatchObject({ tokenAddress: USDC, decimals: 6 });
    expect(resolveLifiChainAndToken("Arc_Mainnet", "eurc", { address: FAKE, decimals: 18 })).toMatchObject({ tokenAddress: EURC, decimals: 6 });
    expect(resolveLifiChainAndToken("Arc_Mainnet", "cirBTC", { address: FAKE, decimals: 18 })).toMatchObject({ decimals: 8 });
    expect(resolveLifiChainAndToken("Base", "USDC", { address: FAKE, decimals: 18 })).toMatchObject({ decimals: 6 });
  });

  it("recognises lookalikes without touching official or unknown tokens", () => {
    expect(isLookalikeToken(5042, { symbol: "usdc", address: FAKE })).toBe(true);
    expect(isLookalikeToken(5042, { symbol: "USDC", address: USDC })).toBe(false);
    expect(isLookalikeToken(5042, { symbol: "ARCLIGHT", address: FAKE })).toBe(false);
  });

  it("prefers the verified token and refuses to guess between unverified ones", () => {
    const a = { symbol: "ARCLIGHT", address: "0x1" };
    const b = { symbol: "ARCLIGHT", address: "0x2" };
    expect(pickTokenBySymbol([a, { ...b, verificationStatus: "verified" }], "arclight")?.address).toBe("0x2");
    expect(pickTokenBySymbol([a], "ARCLIGHT")).toBe(a);
    expect(() => pickTokenBySymbol([a, b], "ARCLIGHT")).toThrow("contract address");
  });

  it("warns only about tokens that are neither official nor verified", () => {
    expect(unverifiedTokenWarning(480, { symbol: "USDC", address: "0x79A02482A880bCE3F13e09Da970dC34db4CD24d1", verificationStatus: "unverified" })).toBeNull();
    expect(unverifiedTokenWarning(5042, { symbol: "ARCLIGHT", address: FAKE })).toContain(FAKE);
    expect(unverifiedTokenWarning(5042, { symbol: "WETH", address: FAKE, verificationStatus: "verified" })).toBeNull();
  });
});
