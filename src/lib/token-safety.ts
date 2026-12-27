import { cctpConfigByChainId } from "@/lib/cctp-chains";
import { ARC_MAINNET_TOKENS, ARC_TESTNET_TOKENS } from "@/lib/dapp/tokens";

export interface ListedToken {
  address: string;
  symbol: string;
  verificationStatus?: string;
}

/**
 * Anyone can deploy a token whose symbol is "USDC". For symbols we know, only the
 * issuer's address counts; `null` means we hold no official address for the symbol.
 */
export function officialTokenAddress(chainId: number, symbol: string): string | null {
  const sym = symbol.trim().toUpperCase();
  const arcTokens = chainId === 5042 ? ARC_MAINNET_TOKENS : chainId === 5042002 ? ARC_TESTNET_TOKENS : null;
  if (arcTokens) {
    return Object.values(arcTokens).find((t) => t.symbol.toUpperCase() === sym)?.address ?? null;
  }
  return sym === "USDC" && chainId > 0 ? (cctpConfigByChainId(chainId)?.usdc ?? null) : null;
}

export function isLookalikeToken(chainId: number, token: { symbol: string; address: string }): boolean {
  const official = officialTokenAddress(chainId, token.symbol);
  return official !== null && official.toLowerCase() !== token.address.toLowerCase();
}

/** Pick the token a bare symbol refers to, or fail when several unverified ones share it. */
export function pickTokenBySymbol<T extends ListedToken>(tokens: T[], symbol: string): T | undefined {
  const sym = symbol.trim().toUpperCase();
  const hits = tokens.filter((t) => t.symbol.toUpperCase() === sym);
  const verified = hits.find((t) => t.verificationStatus === "verified");
  if (verified) return verified;
  if (hits.length > 1) {
    throw new Error(`Several unverified tokens are called ${symbol}. Choose the token by its contract address.`);
  }
  return hits[0];
}

export function unverifiedTokenWarning(chainId: number, token: ListedToken | null | undefined): string | null {
  if (!token) return null;
  // Transactions always use the official address for symbols we know, whatever the list says.
  if (officialTokenAddress(chainId, token.symbol) !== null || token.verificationStatus === "verified") return null;
  const reason = token.verificationStatus === "flagged" ? "is flagged as risky by LI.FI" : "is not verified";
  return `${token.symbol} ${reason}. Anyone can copy a token name, so check the contract address: ${token.address}`;
}
