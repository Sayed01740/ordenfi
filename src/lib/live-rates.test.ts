import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLiveRates } from "./live-rates";

const reply = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 429, json: async () => body }) as Response;
const kyber = (amountOut: string, gasUsd = "0.01") => reply({ data: { routeSummary: { amountOut, amountOutUsd: "100", gasUsd } } });
const lifi = (toAmount: string) => reply({ estimate: { toAmount, toAmountUSD: "100", gasCosts: [{ amountUSD: "0.01" }] } });

function answer(best: Response, uniswap: Response, other: Response) {
  const call = vi.fn(async (url: string) => (url.includes("li.quest") ? other : url.includes("includedSources") ? uniswap : best));
  vi.stubGlobal("fetch", call);
  return call;
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchLiveRates", () => {
  it("asks for the chosen amount and puts the best price after gas first", async () => {
    const call = answer(kyber("94000000"), kyber("92000000"), lifi("94500000"));
    const rates = await fetchLiveRates("100");
    expect(rates.quotes.map((quote) => quote.name)).toEqual(["LI.FI", "KyberSwap", "Uniswap"]);
    expect(rates.quotes[0].out).toBe(94.5);
    expect(rates.quotes[0].net).toBeLessThan(94.5);
    expect(call.mock.calls.every(([url]) => url.includes("100000000"))).toBe(true);
  });

  it("leaves out a source that gave no price instead of inventing one", async () => {
    answer(kyber("94000000"), kyber("0"), reply({}, false));
    expect((await fetchLiveRates("100")).quotes.map((quote) => quote.name)).toEqual(["KyberSwap"]);
  });

  it("fails when no source answers", async () => {
    answer(reply({}, false), reply({}, false), reply({}, false));
    await expect(fetchLiveRates("10")).rejects.toThrow("No source");
  });
});
