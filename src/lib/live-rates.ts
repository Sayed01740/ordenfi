import { unstable_cache } from "next/cache";
import { rankByNetOutput, UNISWAP_SOURCES } from "@/components/panels/swap-ranking";
import { kyberBaseUrl } from "@/lib/kyberswap-api";

export const RATE_AMOUNTS = ["10", "100", "1000"] as const;
export type RateAmount = (typeof RATE_AMOUNTS)[number];
export type LiveRates = {
  amount: RateAmount;
  /** Best first by `net`, which is `out` less gas. A source that gave no price is left out. */
  quotes: { name: string; out: number; net: number }[];
  checkedAt: string;
};

const USDC = "0x3600000000000000000000000000000000000000";
const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";
/** LI.FI prices a quote for an address. This one is only a placeholder: nothing is ever signed with it. */
const NO_WALLET = "0x000000000000000000000000000000000000dEaD";
/** LI.FI allows about 75 quotes in two hours without a key, and real swaps need them. */
export const RATE_WINDOW_MS = 15 * 60_000;

type Candidate = { name: string; outNum: number; outUsd?: unknown; gasUsd?: unknown };

const units = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) && value !== "0" ? Number(value) / 1e6 : null);

async function readJson(url: string, headers: HeadersInit): Promise<unknown> {
  const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function kyber(name: string, amountIn: string, sources?: string): Promise<Candidate> {
  const { base, headers } = kyberBaseUrl();
  const query = new URLSearchParams({ tokenIn: USDC, tokenOut: EURC, amountIn, ...(sources ? { includedSources: sources } : {}) });
  const json = (await readJson(`${base}/routes?${query}`, headers)) as { data?: { routeSummary?: Record<string, unknown> } };
  const route = json.data?.routeSummary;
  const outNum = units(route?.amountOut);
  if (outNum === null) throw new Error("No price");
  return { name, outNum, outUsd: route?.amountOutUsd, gasUsd: route?.gasUsd };
}

async function lifi(amountIn: string): Promise<Candidate> {
  const query = new URLSearchParams({ fromChain: "5042", toChain: "5042", fromToken: USDC, toToken: EURC, fromAmount: amountIn, fromAddress: NO_WALLET, integrator: "ordenfi", slippage: "0.005" });
  const key = process.env.LIFI_API_KEY?.trim();
  const json = (await readJson(`https://li.quest/v1/quote?${query}`, { Accept: "application/json", ...(key ? { "x-lifi-api-key": key } : {}) })) as {
    estimate?: { toAmount?: unknown; toAmountUSD?: unknown; gasCosts?: { amountUSD?: unknown }[] };
  };
  const outNum = units(json.estimate?.toAmount);
  if (outNum === null) throw new Error("No price");
  const gasUsd = (json.estimate?.gasCosts ?? []).reduce((sum, cost) => sum + (Number(cost.amountUSD) || 0), 0);
  return { name: "LI.FI", outNum, outUsd: json.estimate?.toAmountUSD, gasUsd };
}

export async function fetchLiveRates(amount: RateAmount): Promise<LiveRates> {
  const amountIn = `${amount}000000`;
  const settled = await Promise.allSettled([kyber("KyberSwap", amountIn), lifi(amountIn), kyber("Uniswap", amountIn, UNISWAP_SOURCES)]);
  const found = settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  if (!found.length) throw new Error("No source returned a price");
  return {
    amount,
    quotes: rankByNetOutput(found, "EURC").map(({ name, outNum, netOut }) => ({ name, out: outNum, net: netOut })),
    checkedAt: new Date().toISOString(),
  };
}

const pending = new Map<string, Promise<LiveRates>>();

/** One lookup per amount and quarter of an hour, shared by every visitor. A failed lookup is not kept. */
export function getLiveRates(amount: RateAmount): Promise<LiveRates> {
  const key = `${amount}:${Math.floor(Date.now() / RATE_WINDOW_MS)}`;
  const running = pending.get(key);
  if (running) return running;
  const lookup = unstable_cache(() => fetchLiveRates(amount), ["live-rates", key], { revalidate: 3_600 })().finally(() => pending.delete(key));
  pending.set(key, lookup);
  return lookup;
}
