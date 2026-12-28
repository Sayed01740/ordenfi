import { describe, expect, it } from "vitest";
import { priceImpact, rankByNetOutput, savingsPct } from "./swap-ranking";

describe("swap ranking", () => {
  it("measures the loss that the UnitFlow route hid", () => {
    expect(priceImpact("500", "358.74")).toBeCloseTo(28.25, 1);
    expect(priceImpact("500", "501")).toBe(0);
    expect(priceImpact("500", undefined)).toBeNull();
    expect(priceImpact("500", "0")).toBeNull();
    expect(priceImpact("abc", "1")).toBeNull();
  });

  it("counts gas for tokens that are not dollars", () => {
    // $5 of BTC: "a" quotes $0.005 more but costs $0.02 more gas.
    const ranked = rankByNetOutput([
      { id: "a", outNum: 0.0001001, outUsd: 5.005, gasUsd: "0.03" },
      { id: "b", outNum: 0.0001, outUsd: 5, gasUsd: "0.01" },
    ], "cirBTC");
    expect(ranked.map((r) => r.id)).toEqual(["b", "a"]);
    expect(ranked[0].netOut).toBeCloseTo(0.0000998, 9);
    expect(savingsPct(ranked)).toBeGreaterThan(0);
  });

  it("converts gas dollars into euros", () => {
    const [only] = rankByNetOutput([{ outNum: 100, outUsd: 110, gasUsd: 0.11 }], "EURC");
    expect(only.netOut).toBeCloseTo(99.9, 9);
  });

  it("uses one price even when providers value the token differently", () => {
    const ranked = rankByNetOutput([
      { id: "low", outNum: 99, outUsd: 500, gasUsd: 0.01 },
      { id: "high", outNum: 100, outUsd: 100, gasUsd: 0.01 },
    ], "EURC");
    expect(ranked[0].id).toBe("high");
  });

  it("does not reward a provider for leaving gas out, and copes without prices", () => {
    expect(rankByNetOutput([{ id: "a", outNum: 10, gasUsd: 0.02 }, { id: "b", outNum: 10.001 }], "USDC")[1].netOut).toBeCloseTo(9.98, 9);
    expect(rankByNetOutput([{ id: "a", outNum: 1 }, { id: "b", outNum: 2 }], "XYZ")[0]).toMatchObject({ id: "b", netOut: 2 });
    expect(savingsPct([{ netOut: 1 }])).toBe(0);
  });
});
