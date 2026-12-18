import { describe, expect, it } from "vitest";
import { resolveApprovalAmount } from "./approval-policy";

describe("approval-policy", () => {
  it("uses 1,000-unit reusable cap for 6-decimal stablecoins in capped mode", () => {
    const fiveUsdc = 5_000_000n;
    expect(
      resolveApprovalAmount({
        requiredAmount: fiveUsdc,
        decimals: 6,
        tokenSymbol: "USDC",
        mode: "capped",
      }),
    ).toBe(1_000_000_000n);
  });

  it("raises cap to requiredAmount when trade exceeds 1,000 stablecoins", () => {
    const twoThousandUsdc = 2_000_000_000n;
    expect(
      resolveApprovalAmount({
        requiredAmount: twoThousandUsdc,
        decimals: 6,
        tokenSymbol: "EURC",
        mode: "capped",
      }),
    ).toBe(twoThousandUsdc);
  });

  it("keeps exact approval in exact mode or for non-stablecoin tokens", () => {
    expect(
      resolveApprovalAmount({
        requiredAmount: 5_000_000n,
        decimals: 6,
        tokenSymbol: "USDC",
        mode: "exact",
      }),
    ).toBe(5_000_000n);

    expect(
      resolveApprovalAmount({
        requiredAmount: 100_000n,
        decimals: 8,
        tokenSymbol: "cirBTC",
        mode: "capped",
      }),
    ).toBe(100_000n);
  });
});
