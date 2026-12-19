/**
 * Multi-wallet discovery + Arc Testnet connect.
 * Always reuses the user-selected wallet (Rabby, MetaMask, …) — never hijacks to MetaMask.
 */

import { ArcTestnet } from "@circle-fin/app-kit/chains";
import {
  ARC_CHAIN_ID,
  ARC_CHAIN_ID_HEX,
  ARC_EXPLORER,
  ARC_NETWORK_NAME,
  ARC_NETWORK_MANUAL,
  ARC_TESTNET_RPC,
  getArcWalletAddParams,
} from "@/lib/arc-chain";
import { formatErrorMessage } from "@/lib/format-error";
import {
  clearActiveWallet,
  getActiveProvider,
  getActiveWalletMeta,
  resolveActiveProvider,
  setActiveWallet,
} from "@/sdk/active-wallet";

export type InjectedProvider = {
  request: (args: {
    method: string;
    params?: unknown[] | Record<string, unknown>;
  }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    handler: (...args: unknown[]) => void,
  ) => void;
  isMetaMask?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isOkxWallet?: boolean;
  isTrust?: boolean;
  isPhantom?: boolean;
  isRainbow?: boolean;
  isBitKeep?: boolean;
  isBinance?: boolean;
  isGateWallet?: boolean;
  isZerion?: boolean;
  isOneInchIOSWallet?: boolean;
  isTokenPocket?: boolean;
  providers?: InjectedProvider[];
};

export type DiscoveredWallet = {
  uuid: string;
  name: string;
  icon?: string;
  rdns?: string;
  provider: InjectedProvider;
};

declare global {
  interface Window {
    ethereum?: InjectedProvider;
    coinbaseWalletExtension?: InjectedProvider;
    okxwallet?: InjectedProvider;
    trustwallet?: InjectedProvider;
    phantom?: { ethereum?: InjectedProvider };
    bitkeep?: { ethereum?: InjectedProvider };
    BinanceChain?: InjectedProvider;
    gatewallet?: InjectedProvider;
    rainbow?: InjectedProvider;
    zerionWallet?: InjectedProvider;
  }
}

type EIP6963Detail = {
  info: { uuid: string; name: string; icon: string; rdns: string };
  provider: InjectedProvider;
};

function guessName(p: InjectedProvider): string {
  if (p.isRabby) return "Rabby";
  if (p.isCoinbaseWallet) return "Coinbase Wallet";
  if (p.isBraveWallet) return "Brave Wallet";
  if (p.isOkxWallet) return "OKX Wallet";
  if (p.isTrust) return "Trust Wallet";
  if (p.isPhantom) return "Phantom";
  if (p.isRainbow) return "Rainbow";
  if (p.isBitKeep) return "Bitget Wallet";
  if (p.isBinance) return "Binance Wallet";
  if (p.isGateWallet) return "Gate Web3";
  if (p.isZerion) return "Zerion";
  if (p.isOneInchIOSWallet) return "1inch Wallet";
  if (p.isTokenPocket) return "TokenPocket";
  // MetaMask sets isMetaMask=true even when window.ethereum is a multi-provider proxy
  if (p.isMetaMask && !p.isRabby) return "MetaMask";
  return "Browser Wallet";
}

function normalizeWalletName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+wallet$/i, "");
}

export async function discoverWallets(): Promise<DiscoveredWallet[]> {
  if (typeof window === "undefined") return [];

  const list: DiscoveredWallet[] = [];
  const seenProviders = new Set<InjectedProvider>();
  const seenRdns = new Set<string>();
  const seenNames = new Set<string>();

  const add = (w: DiscoveredWallet) => {
    if (!w.provider) return;
    if (seenProviders.has(w.provider)) return;
    const rdnsKey = w.rdns?.trim().toLowerCase();
    if (rdnsKey && seenRdns.has(rdnsKey)) return;
    const nameKey = normalizeWalletName(w.name);
    if (nameKey && seenNames.has(nameKey)) return;

    seenProviders.add(w.provider);
    if (rdnsKey) seenRdns.add(rdnsKey);
    if (nameKey) seenNames.add(nameKey);
    list.push(w);
  };

  await new Promise<void>((resolve) => {
    const onAnnounce = ((event: CustomEvent<EIP6963Detail>) => {
      const { info, provider } = event.detail;
      add({
        uuid: info.uuid,
        name: info.name,
        icon: info.icon,
        rdns: info.rdns,
        provider,
      });
    }) as EventListener;

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    window.setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      resolve();
    }, 400);
  });

  const eth = window.ethereum;
  // Prefer EIP-6963 list; only fall back to ethereum.providers when empty
  if (list.length === 0) {
    if (eth?.providers && Array.isArray(eth.providers)) {
      eth.providers.forEach((p, i) => {
        const name = guessName(p);
        add({
          uuid: `legacy-providers-${i}-${name}`,
          name,
          provider: p,
        });
      });
    } else if (eth) {
      add({
        uuid: "legacy-ethereum",
        name: guessName(eth),
        provider: eth,
      });
    }
  }

  // Legacy window.* fallbacks — skipped automatically if already discovered via EIP-6963
  const legacyGlobals: Array<{
    provider?: InjectedProvider;
    uuid: string;
    name: string;
    rdns: string;
  }> = [
      { provider: window.coinbaseWalletExtension, uuid: "coinbase-ext", name: "Coinbase Wallet", rdns: "com.coinbase.wallet" },
      { provider: window.okxwallet, uuid: "okx", name: "OKX Wallet", rdns: "com.okex.wallet" },
      { provider: window.trustwallet, uuid: "trust", name: "Trust Wallet", rdns: "com.trustwallet.app" },
      { provider: window.phantom?.ethereum, uuid: "phantom-evm", name: "Phantom", rdns: "app.phantom" },
      { provider: window.bitkeep?.ethereum, uuid: "bitget-evm", name: "Bitget Wallet", rdns: "com.bitget.web3" },
      { provider: window.BinanceChain, uuid: "binance-evm", name: "Binance Wallet", rdns: "com.binance.wallet" },
      { provider: window.gatewallet, uuid: "gate-evm", name: "Gate Web3", rdns: "io.gate.wallet" },
      { provider: window.rainbow, uuid: "rainbow-evm", name: "Rainbow", rdns: "me.rainbow" },
      { provider: window.zerionWallet, uuid: "zerion-evm", name: "Zerion", rdns: "io.zerion.wallet" },
    ];

  for (const item of legacyGlobals) {
    if (item.provider) {
      add({
        uuid: item.uuid,
        name: item.name,
        rdns: item.rdns,
        provider: item.provider,
      });
    }
  }

  // Alphabetical — do NOT rank MetaMask first
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

/**
 * Get the injected provider for signing.
 * Uses the wallet the user selected (session sticky). Never defaults to MetaMask.
 */
export async function getInjectedProvider(
  preferredRdns?: string,
): Promise<InjectedProvider> {
  // ① Highest priority: in-memory active provider.
  //    Circle Email Wallet is stored here via setActiveProvider();
  //    it never appears in window.ethereum / EIP-6963 discovery.
  if (!preferredRdns) {
    const activeP = getActiveProvider();
    if (activeP) return activeP;
  }

  const wallets = await discoverWallets();

  if (preferredRdns) {
    const hit = wallets.find((w) => w.rdns === preferredRdns);
    if (hit) return hit.provider;
  }

  const resolved = await resolveActiveProvider(discoverWallets);
  if (resolved) return resolved.provider;

  if (wallets.length === 1) return wallets[0].provider;

  if (wallets.length > 1) {
    for (const w of wallets) {
      try {
        const accs = (await w.provider.request({ method: "eth_accounts" })) as string[];
        if (accs && accs.length > 0) return w.provider;
      } catch { }
    }
    if (typeof window !== "undefined" && window.ethereum) return window.ethereum;
    return wallets[0].provider;
  }

  throw new Error(
    "No wallet connected. Use the Connect Wallet button to connect MetaMask, Rabby, or a Circle Email Wallet.",
  );
}

export async function requestAccounts(
  provider: InjectedProvider,
): Promise<string[]> {
  try {
    const accounts = (await provider.request({
      method: "eth_requestAccounts",
    })) as string[];
    if (accounts?.length) return accounts;
  } catch (e: unknown) {
    const code =
      e && typeof e === "object" && "code" in e
        ? (e as { code: number }).code
        : 0;
    if (code === 4001) throw new Error("Connection rejected in wallet");
  }

  try {
    const accounts = (await provider.request({
      method: "eth_accounts",
    })) as string[];
    if (accounts?.length) return accounts;
  } catch {
    /* ignore */
  }

  throw new Error("No account returned. Unlock your wallet and try again.");
}

const MANUAL_FIX = `Delete the old network in your wallet, then re-add:

1. Wallet → Settings → Networks → find "${ARC_NETWORK_MANUAL.networkName}" → Delete
2. Add network manually:
   • Network name: ${ARC_NETWORK_MANUAL.networkName}
   • RPC URL: ${ARC_NETWORK_MANUAL.rpcUrl}
   • Chain ID: ${ARC_NETWORK_MANUAL.chainId}  (hex ${ARC_NETWORK_MANUAL.chainIdHex})
   • Currency: ${ARC_NETWORK_MANUAL.currencySymbol}
   • Explorer: ${ARC_NETWORK_MANUAL.explorerUrl}
3. Click Connect again in Ordenfi`;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function getChainId(provider: InjectedProvider): Promise<number> {
  const raw = await provider.request({ method: "eth_chainId" });
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "bigint") return Number(raw);
  const s = String(raw ?? "").trim().toLowerCase();
  if (s.startsWith("0x")) return parseInt(s, 16);
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  throw new Error(`Unexpected eth_chainId from wallet: ${String(raw)}`);
}

/**
 * Switch the *given* provider to Arc (Mainnet or Testnet) and verify eth_chainId === ARC_CHAIN_ID.
 * Rabby can show Arc in the UI while another injected provider (MetaMask) is used
 * for signing — always pass the sticky active wallet provider.
 */
/**
 * Switch the given provider to Arc Network (Mainnet 5042 or Testnet 5042002).
 */
export async function switchToArcNetwork(
  provider: InjectedProvider,
  targetChainId: 5042 | 5042002 = ARC_CHAIN_ID as 5042 | 5042002,
): Promise<number> {
  const isTargetMainnet = targetChainId === 5042;
  const targetHex = isTargetMainnet ? "0x13b2" : "0x4cef52";
  const targetName = isTargetMainnet ? "Arc Mainnet" : "Arc Testnet";
  const targetRpc = isTargetMainnet
    ? (process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io")
    : (process.env.NEXT_PUBLIC_ARC_TESTNET_RPC_URL?.trim() || "https://rpc.testnet.arc.io");
  const targetExplorer = isTargetMainnet
    ? (process.env.NEXT_PUBLIC_ARC_EXPLORER_URL?.trim() || "https://explorer.arc.io")
    : "https://explorer.testnet.arc.io";

  // Already on target chain?
  try {
    const current = await getChainId(provider);
    if (current === targetChainId) return current;
  } catch {
    /* continue switch */
  }

  const trySwitch = async () => {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: targetHex }],
    });
  };

  const tryAdd = async () => {
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: targetHex,
          chainName: targetName,
          nativeCurrency: {
            name: "USDC",
            symbol: "USDC",
            decimals: 18,
          },
          rpcUrls: isTargetMainnet ? [targetRpc] : [targetRpc, "https://rpc.testnet.arc.io"],
          blockExplorerUrls: [targetExplorer],
        },
      ],
    });
  };

  try {
    await trySwitch();
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? Number((err as { code: number }).code)
        : 0;
    const msg = formatErrorMessage(err, "Network switch failed.");

    if (code === 4001 || /user rejected|denied/i.test(msg)) {
      throw new Error("Network switch rejected in wallet");
    }

    // 4902 = unrecognized chain — add then switch
    try {
      await tryAdd();
    } catch (addErr: unknown) {
      const addMsg =
        addErr && typeof addErr === "object" && "message" in addErr
          ? String((addErr as { message: string }).message)
          : String(addErr);

      if (/4001|reject|denied|user rejected/i.test(addMsg)) {
        throw new Error("Add network rejected in wallet");
      }
    }

    try {
      await trySwitch();
    } catch {
      /* may already be on chain after add */
    }
  }

  // Wait for wallet to settle (Rabby/MetaMask sometimes lag eth_chainId)
  for (let i = 0; i < 8; i++) {
    await sleep(150 + i * 50);
    try {
      const id = await getChainId(provider);
      if (id === targetChainId) return id;
    } catch {
      /* retry */
    }
  }

  let finalId = -1;
  try {
    finalId = await getChainId(provider);
  } catch {
    /* ignore */
  }

  if (finalId === targetChainId) return finalId;

  throw new Error(
    `Could not switch to ${targetName}. Wallet reports chainId=${finalId} (hex 0x${finalId > 0 ? finalId.toString(16) : "?"}), need ${targetChainId} (${targetHex}).`,
  );
}

export async function switchToArcMainnet(provider: InjectedProvider): Promise<number> {
  return switchToArcNetwork(provider, 5042);
}

export async function switchToArcTestnet(
  provider: InjectedProvider,
): Promise<number> {
  return switchToArcNetwork(provider, 5042002);
}

/**
 * Force Arc (either Mainnet 5042 or Testnet 5042002) + return verified chain id.
 */
export async function ensureArcChainId(
  provider: InjectedProvider,
  preferredChainId?: 5042 | 5042002,
): Promise<number> {
  try {
    const current = await getChainId(provider);
    if (current === 5042 || current === 5042002) {
      if (!preferredChainId || current === preferredChainId) {
        return current;
      }
    }
  } catch {
    /* continue to switch */
  }

  const id = await switchToArcNetwork(provider, preferredChainId || (ARC_CHAIN_ID as 5042 | 5042002));
  if (id !== 5042 && id !== 5042002) {
    throw new Error(
      `Wallet still on chain ${id}, need Arc (${ARC_CHAIN_ID}).`,
    );
  }
  return id;
}

/** Well-known EVM params for bridge chains */
export const EVM_CHAIN_PARAMS: Record<
  string,
  {
    chainId: number;
    chainIdHex: string;
    chainName: string;
    rpcUrls: string[];
    explorers: string[];
    nativeCurrency: { name: string; symbol: string; decimals: number };
  }
> = {
  Arc: {
    chainId: 5042,
    chainIdHex: "0x13b2",
    chainName: "Arc Mainnet",
    rpcUrls: ["https://rpc.mainnet.arc.io"],
    explorers: ["https://explorer.arc.io"],
    nativeCurrency: {
      name: "USDC",
      symbol: "USDC",
      decimals: 18,
    },
  },
  Arc_Mainnet: {
    chainId: 5042,
    chainIdHex: "0x13b2",
    chainName: "Arc Mainnet",
    rpcUrls: ["https://rpc.mainnet.arc.io"],
    explorers: ["https://explorer.arc.io"],
    nativeCurrency: {
      name: "USDC",
      symbol: "USDC",
      decimals: 18,
    },
  },
  Arc_Testnet: {
    chainId: ARC_CHAIN_ID,
    chainIdHex: ARC_CHAIN_ID_HEX,
    chainName: ARC_NETWORK_NAME,
    rpcUrls: [ARC_TESTNET_RPC],
    explorers: [ARC_EXPLORER],
    nativeCurrency: {
      name: "USDC",
      symbol: "USDC",
      decimals: 18,
    },
  },
  Base_Sepolia: {
    chainId: 84532,
    chainIdHex: "0x14a34",
    chainName: "Base Sepolia",
    rpcUrls: ["https://sepolia.base.org"],
    explorers: ["https://sepolia.basescan.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Ethereum_Sepolia: {
    chainId: 11155111,
    chainIdHex: "0xaa36a7",
    chainName: "Ethereum Sepolia",
    rpcUrls: ["https://rpc.sepolia.org"],
    explorers: ["https://sepolia.etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Arbitrum_Sepolia: {
    chainId: 421614,
    chainIdHex: "0x66eee",
    chainName: "Arbitrum Sepolia",
    rpcUrls: ["https://sepolia-rollup.arbitrum.io/rpc"],
    explorers: ["https://sepolia.arbiscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Optimism_Sepolia: {
    chainId: 11155420,
    chainIdHex: "0xaa37dc",
    chainName: "OP Sepolia",
    rpcUrls: ["https://sepolia.optimism.io"],
    explorers: ["https://sepolia-optimism.etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Base: {
    chainId: 8453,
    chainIdHex: "0x2105",
    chainName: "Base",
    rpcUrls: ["https://mainnet.base.org"],
    explorers: ["https://basescan.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Ethereum: {
    chainId: 1,
    chainIdHex: "0x1",
    chainName: "Ethereum Mainnet",
    rpcUrls: ["https://eth.llamarpc.com", "https://rpc.ankr.com/eth"],
    explorers: ["https://etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Arbitrum: {
    chainId: 42161,
    chainIdHex: "0xa4b1",
    chainName: "Arbitrum One",
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
    explorers: ["https://arbiscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Optimism: {
    chainId: 10,
    chainIdHex: "0xa",
    chainName: "OP Mainnet",
    rpcUrls: ["https://mainnet.optimism.io"],
    explorers: ["https://optimistic.etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  // Polygon Amoy is registered under two keys so switchToChainId works with
  // both the AppKit name (Polygon_Amoy) and the chains.ts id (Polygon_Amoy_Testnet)
  Polygon_Amoy: {
    chainId: 80002,
    chainIdHex: "0x13882",
    chainName: "Polygon Amoy",
    rpcUrls: ["https://rpc-amoy.polygon.technology"],
    explorers: ["https://amoy.polygonscan.com"],
    nativeCurrency: { name: "MATIC", symbol: "MATIC", decimals: 18 },
  },
  Polygon_Amoy_Testnet: {
    chainId: 80002,
    chainIdHex: "0x13882",
    chainName: "Polygon Amoy",
    rpcUrls: ["https://rpc-amoy.polygon.technology"],
    explorers: ["https://amoy.polygonscan.com"],
    nativeCurrency: { name: "MATIC", symbol: "MATIC", decimals: 18 },
  },
  Avalanche_Fuji: {
    chainId: 43113,
    chainIdHex: "0xa869",
    chainName: "Avalanche Fuji",
    rpcUrls: [
      "https://api.avax-test.network/ext/bc/C/rpc",
      "https://avalanche-fuji-c-chain-rpc.publicnode.com",
    ],
    explorers: ["https://testnet.snowtrace.io"],
    nativeCurrency: { name: "AVAX", symbol: "AVAX", decimals: 18 },
  },
  // Circle CCTP v2 testnet additional chains
  Unichain_Sepolia: {
    chainId: 1301,
    chainIdHex: "0x515",
    chainName: "Unichain Sepolia",
    rpcUrls: ["https://sepolia.unichain.org"],
    explorers: ["https://sepolia.uniscan.xyz"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Linea_Sepolia: {
    chainId: 59141,
    chainIdHex: "0xe705",
    chainName: "Linea Sepolia",
    rpcUrls: ["https://rpc.sepolia.linea.build"],
    explorers: ["https://sepolia.lineascan.build"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  Sonic_Testnet: {
    chainId: 57054,
    chainIdHex: "0xdede",
    chainName: "Sonic Blaze Testnet",
    rpcUrls: ["https://rpc.blaze.soniclabs.com", "https://rpc.testnet.soniclabs.com"],
    explorers: ["https://testnet.sonicscan.org"],
    nativeCurrency: { name: "Sonic", symbol: "S", decimals: 18 },
  },
  HyperEVM: {
    chainId: 999,
    chainIdHex: "0x3e7",
    chainName: "HyperEVM Mainnet",
    rpcUrls: ["https://rpc.hyperliquid.xyz/evm"],
    explorers: ["https://hyperevmscan.io"],
    nativeCurrency: { name: "Hype", symbol: "HYPE", decimals: 18 },
  },
  HyperEVM_Testnet: {
    chainId: 998,
    chainIdHex: "0x3e6",
    chainName: "HyperEVM Testnet",
    rpcUrls: ["https://rpc.hyperliquid-testnet.xyz/evm"],
    explorers: ["https://app.hyperliquid-testnet.xyz/explorer"],
    nativeCurrency: { name: "Hype", symbol: "HYPE", decimals: 18 },
  },
  World_Chain: {
    chainId: 480,
    chainIdHex: "0x1e0",
    chainName: "World Chain",
    rpcUrls: ["https://worldchain-mainnet.g.alchemy.com/public"],
    explorers: ["https://worldscan.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  World_Chain_Sepolia: {
    chainId: 4801,
    chainIdHex: "0x12c1",
    chainName: "World Chain Sepolia",
    rpcUrls: ["https://worldchain-sepolia.drpc.org", "https://worldchain-sepolia.g.alchemy.com/public"],
    explorers: ["https://sepolia.worldscan.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
};

/**
 * Switch wallet to any supported EVM testnet (needed for Base→Arc bridges).
 */
export async function switchToChainId(
  provider: InjectedProvider,
  appKitChain: string,
): Promise<number> {
  if (appKitChain === "Arc_Mainnet") {
    return switchToArcMainnet(provider);
  }
  if (appKitChain === "Arc") {
    return switchToArcNetwork(provider, ARC_CHAIN_ID as 5042 | 5042002);
  }
  if (appKitChain === "Arc_Testnet") {
    return switchToArcTestnet(provider);
  }

  const params = EVM_CHAIN_PARAMS[appKitChain];
  if (!params) {
    throw new Error(
      `Cannot switch wallet to ${appKitChain}. Add that network in Rabby manually, then retry.`,
    );
  }

  try {
    const current = await getChainId(provider);
    if (current === params.chainId) return current;
  } catch {
    /* continue */
  }

  const chainIdHex = params.chainIdHex.toLowerCase();
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? Number((err as { code: number }).code)
        : 0;
    if (code === 4001) throw new Error("Network switch rejected in wallet");
    try {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: params.chainName,
            nativeCurrency: params.nativeCurrency,
            rpcUrls: params.rpcUrls,
            blockExplorerUrls: params.explorers,
          },
        ],
      });
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
    } catch (addErr) {
      const msg = formatErrorMessage(addErr, "Please switch network in your wallet.");
      throw new Error(
        `Could not switch to ${params.chainName} (chain ${params.chainId}). ${msg}`,
      );
    }
  }

  for (let i = 0; i < 8; i++) {
    await sleep(120 + i * 40);
    try {
      const id = await getChainId(provider);
      if (id === params.chainId) return id;
    } catch {
      /* retry */
    }
  }

  const finalId = await getChainId(provider).catch(() => -1);
  if (finalId !== params.chainId) {
    throw new Error(
      `Wallet is on chain ${finalId}, need ${params.chainName} (${params.chainId}). Switch network in Rabby and retry.`,
    );
  }
  return finalId;
}

export async function connectWallet(
  wallet: DiscoveredWallet,
): Promise<{ address: string; chainId: number; provider: InjectedProvider }> {
  const { provider } = wallet;
  const accounts = await requestAccounts(provider);
  const address = accounts[0];
  if (!address) throw new Error("No account returned");

  // Sticky selection BEFORE any later getInjectedProvider() calls
  setActiveWallet(wallet, address);

  await switchToArcNetwork(provider, ARC_CHAIN_ID as 5042 | 5042002);

  let chainId = ARC_CHAIN_ID;
  try {
    chainId = await getChainId(provider);
  } catch {
    /* default Arc */
  }

  return { address, chainId, provider };
}

export function disconnectActiveWallet(): void {
  clearActiveWallet();
}

export function getStoredWalletName(): string | null {
  return getActiveWalletMeta()?.name || null;
}

/**
 * App Kit adapter from the *active* wallet only — never wallets[0]/MetaMask.
 * Always switches to Arc Testnet first so approve/sign chainId matches the wallet.
 */
export async function createAppKitAdapterFromBrowser(opts?: {
  /** Force switch to Arc before building adapter (required for Arc swaps) */
  requireArc?: boolean;
  /**
   * Lock the adapter to a specific chain ID.
   * The proxy provider will auto-switch the wallet to this chain before every
   * eth_chainId report and eth_sendTransaction — permanently fixing viem's
   * ChainMismatchError when App Kit uses the same adapter for two different chains.
   */
  targetChainId?: number;
}): Promise<{
  adapter: unknown;
  address: string;
  provider: InjectedProvider;
  chainId: number;
  walletName: string | null;
} | null> {
  try {
    if (typeof window === "undefined") return null;

    const provider = await getInjectedProvider();
    const meta = getActiveWalletMeta();
    const accounts = await requestAccounts(provider);
    const address = accounts[0];
    if (!address) return null;

    let chainId = ARC_CHAIN_ID;
    if (opts?.targetChainId) {
      // Chain-locked mode: don't switch on adapter creation — proxy handles it at tx time
      chainId = opts.targetChainId;
    } else if (opts?.requireArc !== false) {
      // Hard require — do not swallow switch failures
      chainId = await ensureArcChainId(provider);
    } else {
      try {
        chainId = await getChainId(provider);
      } catch {
        chainId = ARC_CHAIN_ID;
      }
    }

    let proxyProvider = provider;
    if (typeof window !== "undefined") {
      const targetChainId = opts?.targetChainId;
      const targetHex = targetChainId
        ? `0x${targetChainId.toString(16)}`.toLowerCase()
        : null;

      // Auto-switch the underlying wallet to targetChainId if not already there.
      const autoSwitch = async () => {
        if (!targetHex) return;
        try {
          const raw = await provider.request({ method: "eth_chainId" });
          const s = String(raw ?? "").toLowerCase();
          const actual = s.startsWith("0x")
            ? parseInt(s, 16)
            : parseInt(s, 10);
          if (actual !== targetChainId) {
            await provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: targetHex }],
            });
            // Give wallet time to settle after switch
            await new Promise((r) => setTimeout(r, 800));
          }
        } catch {
          /* wallet may not support switching — proceed anyway */
        }
      };

      proxyProvider = {
        ...provider,
        request: async (args: { method: string; params?: any }) => {
          if (args.method === "eth_chainId") {
            if (targetHex) {
              // Chain-locked: ensure wallet is on the right chain, then report it.
              // This prevents viem's assertCurrentChain() from throwing ChainMismatchError.
              await autoSwitch();
              return targetHex;
            }
            // Legacy path: respect __agfusion_expected_chain global
            const expected = (window as any).__agfusion_expected_chain;
            if (expected) return `0x${expected.toString(16)}`;
          }
          if (args.method === "eth_sendTransaction") {
            // Ensure correct chain immediately before tx submission
            if (targetHex) {
              await autoSwitch();
            } else {
              // Legacy path
              const expected = (window as any).__agfusion_expected_chain;
              if (expected) {
                const expectedHex = `0x${expected.toString(16)}`.toLowerCase();
                try {
                  const raw = await provider.request({ method: "eth_chainId" });
                  const actual = String(raw ?? "").toLowerCase();
                  if (actual !== expectedHex) {
                    console.log("[Ordenfi] Auto-switching wallet to chain", expectedHex, "before tx");
                    await provider.request({
                      method: "wallet_switchEthereumChain",
                      params: [{ chainId: expectedHex }],
                    });
                    await new Promise((r) => setTimeout(r, 800));
                  }
                } catch (e) {
                  console.warn("[Ordenfi] Auto-switch failed, tx may fail", e);
                }
              }
            }
          }
          return provider.request(args);
        },
      } as InjectedProvider;
    }

    const mod = await import("@circle-fin/adapter-viem-v2");
    const create =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mod as any).createViemAdapterFromProvider ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mod as any).createAdapterFromProvider;
    if (!create) {
      console.warn("[Ordenfi] createViemAdapterFromProvider missing");
      return null;
    }

    // Public reads ONLY via same-origin /api/rpc (server multi-upstream).
    // Circle wraps any RPC failure as "Network connection failed for Arc Testnet".
    // Also install fetch interceptor so direct rpc.testnet.arc.network hits proxy.
    try {
      const { installCircleApiProxy } = await import("@/lib/circle-proxy");
      installCircleApiProxy();
    } catch {
      /* ignore */
    }

    const { createPublicClient, http, fallback } = await import("viem");
    const { arcTestnet } = await import("@/lib/arc-chain");
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";

    const chainIdByAppKitName: Record<string, number> = {
      Arc_Testnet: ARC_CHAIN_ID,
      Base_Sepolia: 84532,
      Ethereum_Sepolia: 11155111,
      Arbitrum_Sepolia: 421614,
      Optimism_Sepolia: 11155420,
      Polygon_Amoy: 80002,
      Polygon_Amoy_Testnet: 80002,
      Avalanche_Fuji: 43113,
      Unichain_Sepolia: 1301,
      Linea_Sepolia: 59141,
      Sonic_Testnet: 57054,
    };

    const proxyUrlForChainId = (id: number): string | null => {
      if (!origin) return null;
      const map: Record<number, string> = {
        [ARC_CHAIN_ID]: `${origin}/api/rpc?chain=arc`,
        84532: `${origin}/api/rpc?chain=base`,
        11155111: `${origin}/api/rpc?chain=eth`,
        421614: `${origin}/api/rpc?chain=arb`,
        11155420: `${origin}/api/rpc?chain=op`,
        80002: `${origin}/api/rpc?chain=polygon`,
        43113: `${origin}/api/rpc?chain=avax`,
        1301: `${origin}/api/rpc?chain=unichain`,
        59141: `${origin}/api/rpc?chain=linea`,
        57054: `${origin}/api/rpc?chain=sonic`,
      };
      return map[id] ?? null;
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adapter = await create({
      provider: proxyProvider,

      getPublicClient: (args: {
        chain: {
          id?: number | bigint;
          name?: string;
          rpcUrls?: { default?: { http?: readonly string[] } };
        };
      }) => {
        const chainIn = args?.chain;
        // Circle may pass id as number | bigint; Arc is always 5042002
        const id = Number(
          chainIn?.id ??
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (chainIn as any)?.chainId ??
          ARC_CHAIN_ID,
        );

        // Per-chain direct RPC fallbacks (used when proxy is unavailable)
        const directRpcByChainId: Record<number, string> = {
          [ARC_CHAIN_ID]: ARC_TESTNET_RPC,
          84532: "https://sepolia.base.org",
          11155111: "https://ethereum-sepolia-rpc.publicnode.com",
          421614: "https://sepolia-rollup.arbitrum.io/rpc",
          11155420: "https://sepolia.optimism.io",
          80002: "https://rpc-amoy.polygon.technology",
          43113: "https://api.avax-test.network/ext/bc/C/rpc",
          1301: "https://sepolia.unichain.org",
          59141: "https://rpc.sepolia.linea.build",
          57054: "https://rpc.blaze.soniclabs.com",
        };

        const proxy = proxyUrlForChainId(id);
        const direct =
          chainIn?.rpcUrls?.default?.http?.[0] ||
          directRpcByChainId[id];

        // Prefer proxy only in browser; fall back to direct if no origin
        const urls = (proxy ? [proxy] : []).concat(
          direct && direct !== proxy ? [direct] : [],
        );
        if (!urls.length) urls.push(ARC_TESTNET_RPC);

        // Rewrite chain rpcUrls so any viem default path also hits proxy first
        const rewrittenChain = {
          ...(id === ARC_CHAIN_ID
            ? { ...arcTestnet, ...chainIn, id: ARC_CHAIN_ID }
            : chainIn),
          id,
          rpcUrls: {
            default: { http: urls as readonly string[] },
            public: { http: urls as readonly string[] },
          },
        };

        const transports = urls.map((u) =>
          // retryCount 3 — handles transient network errors and rate limits with exponential backoff
          http(u, { timeout: 45_000, retryCount: 3 }),
        );

        return createPublicClient({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          chain: rewrittenChain as any,
          transport:
            transports.length > 1 ? fallback(transports) : transports[0],
        });
      },
    });

    // Final re-check after adapter build
    const postId = await getChainId(provider);
    if (!opts?.targetChainId && opts?.requireArc !== false && postId !== ARC_CHAIN_ID) {
      throw new Error(
        `Wallet left Arc after connect (chainId=${postId}). Keep Rabby on Arc Testnet and retry.`,
      );
    }

    return {
      adapter,
      address,
      provider,
      chainId: postId,
      walletName: meta?.name || getStoredWalletName(),
    };
  } catch (e) {
    console.warn("[Ordenfi] App Kit adapter unavailable:", e);
    if (
      e instanceof Error &&
      (/chain|Arc|5042002|5042|0x4cef52|0x13b2|network switch|bad Arc/i.test(
        e.message,
      ))
    ) {
      throw e;
    }
    return null;
  }
}

export { ARC_CHAIN_ID, ARC_TESTNET_RPC, ARC_EXPLORER };
