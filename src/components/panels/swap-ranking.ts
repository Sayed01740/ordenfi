/** Kyber source names for Uniswap's own pools. */
export const UNISWAP_SOURCES = "uniswap-v3,uniswap-v4";
/** At this loss the user must accept it before swapping. */
export const HIGH_LOSS_PCT = 5;
/** Used when no provider reports gas: a little above a typical Arc swap. */
const DEFAULT_GAS_USD = 0.02;

const positive = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** How much less the output is worth than the input, in percent. Null when either value is unknown. */
export function priceImpact(inUsd: unknown, outUsd: unknown): number | null {
  const from = positive(inUsd);
  const to = positive(outUsd);
  return from === null || to === null ? null : Math.max(0, ((from - to) / from) * 100);
}

type Rankable = { outNum: number; outUsd?: unknown; gasUsd?: unknown };

/**
 * Best first, by output left after gas. Gas is turned into output tokens at one shared price,
 * so providers that price the same token differently are still compared fairly.
 */
export function rankByNetOutput<T extends Rankable>(candidates: readonly T[], tokenOut: string): Array<T & { netOut: number }> {
  const priced = [...candidates].sort((a, b) => b.outNum - a.outNum).find((c) => positive(c.outUsd) !== null);
  const price = tokenOut.toUpperCase() === "USDC" ? 1 : priced ? Number(priced.outUsd) / priced.outNum : null;
  const knownGas = candidates.map((c) => positive(c.gasUsd)).filter((gas) => gas !== null);
  const missingGas = knownGas.length ? Math.max(...knownGas) : DEFAULT_GAS_USD;
  return candidates
    .map((c) => ({ ...c, netOut: price ? Math.max(0, c.outNum - (positive(c.gasUsd) ?? missingGas) / price) : c.outNum }))
    .sort((a, b) => b.netOut - a.netOut || b.outNum - a.outNum);
}

/** How much more the best route leaves than the next one, in percent. */
export function savingsPct(ranked: ReadonlyArray<{ netOut: number }>): number {
  const [best, next] = ranked;
  return best && next && next.netOut > 0 ? ((best.netOut - next.netOut) / next.netOut) * 100 : 0;
}
