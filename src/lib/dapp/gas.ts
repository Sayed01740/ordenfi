/**
 * Shared dynamic gas estimation helper for Arc & EVM transactions.
 *
 * Uses eth_estimateGas + a conservative buffer (default 15%) so wallets display
 * realistic max-fee previews instead of inflated hardcoded gasLimits, while
 * falling back cleanly to `fallbackGas` if estimation is unavailable.
 */

type GasEstimatingProvider = {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
};

export async function estimateGasWithBuffer(
  provider: GasEstimatingProvider,
  tx: { from: string; to: string; data?: string; value?: string },
  fallbackGas: bigint,
  bufferPct = 15n,
): Promise<string> {
  try {
    const raw = await provider.request({
      method: "eth_estimateGas",
      params: [tx],
    });
    const estimated = typeof raw === "string" ? BigInt(raw) : 0n;
    if (estimated >= 21_000n) {
      const buffered = (estimated * (100n + bufferPct) + 99n) / 100n;
      return `0x${buffered.toString(16)}`;
    }
  } catch {
    // Fall back to conservative default when RPC estimation fails or is mocked
  }
  return `0x${fallbackGas.toString(16)}`;
}
