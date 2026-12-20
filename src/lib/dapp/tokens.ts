/**
 * Arc Token Registry for the OrdenFi dApp (Mainnet & Testnet).
 *
 * USDC is the native gas asset on Arc and is exposed as a 6-decimal ERC-20 at 0x3600…0000.
 */
import type { Address } from "viem";
import { IS_ARC_MAINNET } from "@/lib/arc-chain";

export type ArcTokenCategory = "stablecoin" | "stock" | "crypto";

export type ArcToken = {
  symbol: string;
  name: string;
  address: Address;
  decimals: number;
  /** Brand accent used for the token chip gradient. */
  accent: string;
  /** True for the Arc native/gas asset (USDC). */
  native?: boolean;
  /** Asset category for Swap UI filtering & badges. */
  category?: ArcTokenCategory;
  /** Optional verified logo URL. */
  logoURI?: string;
};

/** Canonical Arc USDC ERC-20 interface (6 decimals) on both Mainnet and Testnet. */
export const ARC_USDC_ADDRESS =
  "0x3600000000000000000000000000000000000000" as Address;

/** Arc Testnet tokens */
export const ARC_TESTNET_TOKENS: Record<string, ArcToken> = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    address: ARC_USDC_ADDRESS,
    decimals: 6,
    accent: "#2775CA",
    native: true,
  },
  EURC: {
    symbol: "EURC",
    name: "Euro Coin",
    address: "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a" as Address,
    decimals: 6,
    accent: "#1A4FDA",
  },
  cirBTC: {
    symbol: "cirBTC",
    name: "Circle BTC",
    address: "0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF" as Address,
    decimals: 8,
    accent: "#F7931A",
  },
};

/** Arc Mainnet tokens — only list tokens with verified Arc Mainnet contract addresses */
export const ARC_MAINNET_TOKENS: Record<string, ArcToken> = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    address: ARC_USDC_ADDRESS,
    decimals: 6,
    accent: "#2775CA",
    native: true,
    category: "stablecoin",
  },
  EURC: {
    symbol: "EURC",
    name: "Euro Coin",
    address: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1" as Address,
    decimals: 6,
    accent: "#1A4FDA",
    category: "stablecoin",
  },
  cirBTC: {
    symbol: "cirBTC",
    name: "Circle BTC",
    address: "0x171A4217b86A807A64eB94757Db6849fb4bDbAA0" as Address,
    decimals: 8,
    accent: "#F7931A",
    category: "crypto",
    logoURI: "https://storage.googleapis.com/ks-setting-1d682dca/0ec4d0f8-8eee-4c73-a496-9582ee163b4f1789469942218.png",
  },
  CRCL: {
    symbol: "CRCL",
    name: "Circle Internet Group • Arc Token",
    address: "0x2ba0f44BDfC17FbA30edA9cdBeCB908cA45B043B" as Address,
    decimals: 18,
    accent: "#00D395",
    category: "stock",
    logoURI: "/tokens/crcl.jpg?v=2",
  },
  ASTOCK: {
    symbol: "ASTOCK",
    name: "ArcStocks",
    address: "0x4C9b47Dbd5933aa4574B2c27F82419E4DBBD0222" as Address,
    decimals: 18,
    accent: "#6366F1",
    category: "stock",
    logoURI: "/tokens/astock.jpg",
  },
  ASPAD: {
    symbol: "ASPAD",
    name: "ArcStockpad",
    address: "0x3dd6db0f20d747e1274839cdd6724cc5df1fb813" as Address,
    decimals: 18,
    accent: "#8B5CF6",
    category: "stock",
    logoURI: "/tokens/aspad.jpg",
  },
  NVDA: {
    symbol: "NVDA",
    name: "NVIDIA • Arc Token",
    address: "0x6505506540dc99f7366316b10e9cf1a584cbd42a" as Address,
    decimals: 18,
    accent: "#76B900",
    category: "stock",
    logoURI: "/tokens/nvda.png",
  },
  TSLA: {
    symbol: "TSLA",
    name: "Tesla • Arc Token",
    address: "0x4d1efa7f5629f89fbdd7950b5ef73403a350ad59" as Address,
    decimals: 18,
    accent: "#E31937",
    category: "stock",
    logoURI: "/tokens/tsla.png",
  },
  AAPL: {
    symbol: "AAPL",
    name: "Apple • Arc Token",
    address: "0xac7896a01a4efd2a647fb1c94a6f1ffef8901488" as Address,
    decimals: 18,
    accent: "#A2AAAD",
    category: "stock",
    logoURI: "/tokens/aapl.png",
  },
  SPY: {
    symbol: "SPY",
    name: "SPDR S&P 500 ETF Trust • Arc Token",
    address: "0x0c3282e55885bb1e8341f8c36da7b16e4f559993" as Address,
    decimals: 18,
    accent: "#16A34A",
    category: "stock",
    logoURI: "/tokens/spy.png",
  },
  SPCX: {
    symbol: "SPCX",
    name: "Space Exploration Technologies Corp. • Arc Token",
    address: "0xe0e0f32b188198dd6bc49f7091fe6b52aef9f20f" as Address,
    decimals: 18,
    accent: "#0EA5E9",
    category: "stock",
    logoURI: "/tokens/spcx.png",
  },
  CRCLon: {
    symbol: "CRCLon",
    name: "Circle Internet Group (Ondo Tokenized)",
    address: "0x543f1e0fca332eb3a5f668207a2f54934c1e2296" as Address,
    decimals: 18,
    accent: "#14B8A6",
    category: "stock",
    logoURI: "/tokens/crcl.jpg?v=2",
  },
  HIMS: {
    symbol: "HIMS",
    name: "Hims & Hers Health • Arc Token",
    address: "0x3b26421eb41f42119b021eadfbe3ff687ff7ebd8" as Address,
    decimals: 18,
    accent: "#D97706",
    category: "stock",
    logoURI: "/tokens/hims.png",
  },
  GME: {
    symbol: "GME",
    name: "GameStop • Arc Token",
    address: "0x41b386e03928c70d635606c210717c19dcfc984d" as Address,
    decimals: 18,
    accent: "#EF4444",
    category: "stock",
    logoURI: "/tokens/gme.png",
  },
  AMC: {
    symbol: "AMC",
    name: "AMC Entertainment • Arc Token",
    address: "0x0056ed10ea5a504a2cc9bec93aa5fa8258bba0c7" as Address,
    decimals: 18,
    accent: "#DC2626",
    category: "stock",
    logoURI: "/tokens/amc.png",
  },
  SNAP: {
    symbol: "SNAP",
    name: "Snap • Arc Token",
    address: "0x58e3e461d32ef2ea48270bd8d9ac80c3062428f5" as Address,
    decimals: 18,
    accent: "#FACC15",
    category: "stock",
    logoURI: "/tokens/snap.png",
  },
  // Official Arc Mainnet contracts from https://docs.arc.io/arc/references/contract-addresses
};

export function getArcTokens(isMainnet: boolean = IS_ARC_MAINNET): Record<string, ArcToken> {
  return isMainnet ? ARC_MAINNET_TOKENS : ARC_TESTNET_TOKENS;
}

export const ARC_TOKENS: Record<string, ArcToken> = IS_ARC_MAINNET
  ? ARC_MAINNET_TOKENS
  : ARC_TESTNET_TOKENS;

export type ArcTokenSymbol = string;

export const TOKEN_LIST: ArcToken[] = Object.values(ARC_TOKENS);

/** Tokens the on-chain Arc DEX router can quote/route today. */
export const SWAP_SYMBOLS: ArcTokenSymbol[] = ["USDC", "EURC", "cirBTC"];

export function getToken(symbol: string, isMainnet: boolean = IS_ARC_MAINNET): ArcToken {
  const tokens = getArcTokens(isMainnet);
  const t = tokens[symbol] || ARC_TOKENS[symbol];
  if (!t) throw new Error(`Unknown Arc token: ${symbol}`);
  return t;
}

/**
 * OrdenFiDisperse batch-send contract addresses per Arc network.
 * Mainnet defaults to the deployed OrdenFiDisperse contract; Testnet uses
 * NEXT_PUBLIC_ORDENFI_TESTNET_DISPERSE_ADDRESS (or falls back to sequential sends).
 */
export const MAINNET_DISPERSE_ADDRESS = (
  process.env.NEXT_PUBLIC_ORDENFI_MAINNET_DISPERSE_ADDRESS ||
  process.env.NEXT_PUBLIC_ORDENFI_DISPERSE_ADDRESS ||
  process.env.NEXT_PUBLIC_AGFUSION_DISPERSE_ADDRESS ||
  "0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0"
).trim();

export const TESTNET_DISPERSE_ADDRESS = (
  process.env.NEXT_PUBLIC_ORDENFI_TESTNET_DISPERSE_ADDRESS ||
  process.env.NEXT_PUBLIC_AGFUSION_TESTNET_DISPERSE_ADDRESS ||
  "0x37d42057D6914fC7eA231DD1F47A3A51314d8688"
).trim();

export const DISPERSE_ADDRESS = MAINNET_DISPERSE_ADDRESS;

export function getDisperseAddress(isMainnet: boolean = IS_ARC_MAINNET): string {
  return isMainnet ? MAINNET_DISPERSE_ADDRESS : TESTNET_DISPERSE_ADDRESS;
}

export function isAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

export function isDisperseConfigured(isMainnet: boolean = IS_ARC_MAINNET): boolean {
  return isAddress(getDisperseAddress(isMainnet));
}

/**
 * OrdenFiEscrow contract addresses per Arc network.
 */
export const MAINNET_ESCROW_ADDRESS = (
  process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ESCROW_ADDRESS ||
  process.env.NEXT_PUBLIC_ORDENFI_ESCROW_ADDRESS ||
  process.env.NEXT_PUBLIC_AGFUSION_ESCROW_ADDRESS ||
  "0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F"
).trim();

export const TESTNET_ESCROW_ADDRESS = (
  process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ESCROW_ADDRESS ||
  process.env.NEXT_PUBLIC_AGFUSION_TESTNET_ESCROW_ADDRESS ||
  "0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c"
).trim();

export const ESCROW_ADDRESS = MAINNET_ESCROW_ADDRESS;

export function getEscrowAddress(isMainnet: boolean = IS_ARC_MAINNET): string {
  return isMainnet ? MAINNET_ESCROW_ADDRESS : TESTNET_ESCROW_ADDRESS;
}

export function isEscrowConfigured(isMainnet: boolean = IS_ARC_MAINNET): boolean {
  return isAddress(getEscrowAddress(isMainnet));
}

/** Bridge routes offered in the UI (Circle CCTP pairs). */
export const ARC_TESTNET_BRIDGE_ROUTES: { from: string; to: string; label: string }[] = [
  { from: "Arc_Testnet", to: "Base_Sepolia", label: "Arc Testnet → Base Sepolia" },
  { from: "Base_Sepolia", to: "Arc_Testnet", label: "Base Sepolia → Arc Testnet" },
  { from: "Arc_Testnet", to: "Ethereum_Sepolia", label: "Arc Testnet → Ethereum Sepolia" },
  { from: "Ethereum_Sepolia", to: "Arc_Testnet", label: "Ethereum Sepolia → Arc Testnet" },
  { from: "Arc_Testnet", to: "Arbitrum_Sepolia", label: "Arc Testnet → Arbitrum Sepolia" },
  { from: "Arbitrum_Sepolia", to: "Arc_Testnet", label: "Arbitrum Sepolia → Arc Testnet" },
  { from: "Arc_Testnet", to: "Optimism_Sepolia", label: "Arc Testnet → OP Sepolia" },
  { from: "Optimism_Sepolia", to: "Arc_Testnet", label: "OP Sepolia → Arc Testnet" },
];

export const ARC_MAINNET_BRIDGE_ROUTES: { from: string; to: string; label: string }[] = [
  { from: "Arc_Mainnet", to: "Base", label: "Arc Mainnet → Base" },
  { from: "Base", to: "Arc_Mainnet", label: "Base → Arc Mainnet" },
  { from: "Arc_Mainnet", to: "Ethereum", label: "Arc Mainnet → Ethereum" },
  { from: "Ethereum", to: "Arc_Mainnet", label: "Ethereum → Arc Mainnet" },
  { from: "Arc_Mainnet", to: "Arbitrum", label: "Arc Mainnet → Arbitrum" },
  { from: "Arbitrum", to: "Arc_Mainnet", label: "Arbitrum → Arc Mainnet" },
  { from: "Arc_Mainnet", to: "Optimism", label: "Arc Mainnet → Optimism" },
  { from: "Optimism", to: "Arc_Mainnet", label: "Optimism → Arc Mainnet" },
];

export function getBridgeRoutes(isMainnet: boolean = IS_ARC_MAINNET) {
  return isMainnet ? ARC_MAINNET_BRIDGE_ROUTES : ARC_TESTNET_BRIDGE_ROUTES;
}

export const BRIDGE_ROUTES = IS_ARC_MAINNET ? ARC_MAINNET_BRIDGE_ROUTES : ARC_TESTNET_BRIDGE_ROUTES;
