import { createPublicClient, http } from "viem";
import { unstable_cache } from "next/cache";
import { arcMainnetChain } from "@/lib/arc-chain";

const MAX_CONCURRENT = 2;
const RETRY_DELAYS_MS = [500, 1_200];

let running = 0;
const waiting: Array<() => void> = [];

export function createArcReadClient() {
  const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
  return createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl, { timeout: 8_000 }) });
}

/** The public Arc RPC rate-limits bursts, so background reads share two slots and back off. */
export async function withArcRpc<T>(read: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        return await read();
      } catch (err) {
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined) throw err;
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

/**
 * Keep an immutable chain fact in the platform cache, shared by every server
 * instance. Without a Next.js request (tests, scripts) it is read directly.
 * Failures throw and are never cached.
 */
export async function durableChainFact<T>(key: string, read: () => Promise<T>): Promise<T> {
  let readError: { err: unknown } | null = null;
  const load = async () => {
    try {
      return await read();
    } catch (err) {
      readError = { err };
      throw err;
    }
  };
  try {
    return await unstable_cache(load, ["arc-fact-v1", key], { revalidate: false })();
  } catch (err) {
    if (readError) throw (readError as { err: unknown }).err;
    if (err instanceof Error && err.message.includes("incrementalCache missing")) return read();
    throw err;
  }
}
