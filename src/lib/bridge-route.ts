import type { ChainId } from "@/types";
import { getCctpConfig, getCctpDestinationChains } from "@/lib/cctp-chains";
import { CHAINS, chainForNetwork, resolveChain } from "@/lib/chains";

export type KonaBridgeToken = "USDC" | "EURC" | "cirBTC" | "wETH";

const BRIDGE_TOKENS: Record<string, KonaBridgeToken> = {
  USDC: "USDC",
  EURC: "EURC",
  CIRBTC: "cirBTC",
  WETH: "wETH",
};

/** The bridge's own spelling of a token, or undefined when it cannot be bridged. */
export function bridgeToken(symbol: string): KonaBridgeToken | undefined {
  return BRIDGE_TOKENS[symbol.trim().toUpperCase()];
}

/**
 * The token a bridge request names. An unknown name is returned as written, so the
 * caller can refuse it instead of quietly moving USDC.
 */
export function bridgeTokenFromText(text: string): string {
  const named = text.match(/\d\s*\$?([a-z][a-z0-9.]{1,15})\s*(from|to|onto|on|→|->)(?![a-z])/i);
  if (named) {
    const word = named[1];
    // In "5 base to arc" the word is a network, in "5 eth from arc" it is a token.
    const isNetwork = named[2].toLowerCase() !== "from" && Boolean(resolveChain(word));
    if (/^(usd|dollars?|bucks?)$/i.test(word)) return "USDC";
    if (/^euros?$|^eur$/i.test(word)) return "EURC";
    if (!isNetwork && !/^(from|to|onto|on)$/i.test(word)) return bridgeToken(word) ?? word;
  }
  const known = text.match(/\b(usdc|eurc|cirbtc|weth)\b/i);
  if (known) return bridgeToken(known[1])!;
  return /\beur\b|\beuros?\b/i.test(text) ? "EURC" : "USDC";
}

/** Arc follows the wallet's network. Everything else moves only between its own pair. */
export function bridgeChainForWallet(chain: ChainId, isMainnet: boolean): ChainId {
  if (chain === "Arc" || chain === "Arc_Mainnet" || chain === "Arc_Testnet") {
    return isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
  }
  // A mainnet wallet asking for a named testnet is refused by bridgeRouteProblem, except
  // Base Sepolia, which has always meant Base here.
  if (isMainnet && chain !== "Base_Sepolia") return chain;
  return chainForNetwork(chain, isMainnet);
}

/** The Arc network that money from this chain can reach. */
export function arcOnSameNetwork(from: ChainId): ChainId {
  return CHAINS[from]?.testnet ? "Arc_Testnet" : "Arc_Mainnet";
}

/** True when one side is a testnet and the other is not. Money sent that way gets stuck. */
export function mixesNetworks(from: ChainId, to: ChainId): boolean {
  const a = CHAINS[from];
  const b = CHAINS[to];
  return Boolean(a && b && a.testnet !== b.testnet);
}

export function assertSameNetworkType(from: ChainId, to: ChainId): void {
  if (mixesNetworks(from, to)) {
    throw new Error(
      `${CHAINS[from].label} and ${CHAINS[to].label} cannot be bridged: one is a testnet and the other is a mainnet.`,
    );
  }
}

/** Why this bridge cannot be prepared, in words for the user, or null when it can. */
export function bridgeRouteProblem(from: ChainId, to: ChainId, token: string): string | null {
  const label = (c: ChainId) => CHAINS[c]?.label ?? c;
  for (const chain of [from, to]) {
    if (!getCctpConfig(chain)) {
      const isMainnet = CHAINS[from]?.testnet === false || CHAINS[to]?.testnet === false;
      return `I can't bridge with ${label(chain)} yet. Supported networks: ${getCctpDestinationChains(isMainnet).map(label).join(", ")}.`;
    }
  }
  if (from === to) return "Choose two different networks to bridge between.";
  if (mixesNetworks(from, to)) {
    const testnet = CHAINS[from].testnet ? from : to;
    const mainnet = testnet === from ? to : from;
    return `${label(testnet)} is a testnet and ${label(mainnet)} is a mainnet, so nothing can be bridged between them. Did you mean ${label(chainForNetwork(testnet, true))}?`;
  }
  if (!bridgeToken(token)) return `I can't bridge ${token}. I can bridge USDC, EURC, cirBTC and wETH.`;
  return null;
}
