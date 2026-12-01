import {
  Blockchain,
  initiateDeveloperControlledWalletsClient,
  type CircleDeveloperControlledWalletsClient,
} from "@circle-fin/developer-controlled-wallets";
import { createPublicClient, formatEther, formatUnits, http, isAddress, parseEther, type Address, type Hex } from "viem";
import { arcMainnetChain, arcTestnetChain } from "@/lib/arc-chain";

const WALLET_SET_NAME = process.env.ORDENFI_CIRCLE_WALLET_SET_NAME || "Ordenfi Auto-Pilot Vaults";
const ARC_USDC_PREDEPLOY = "0x3600000000000000000000000000000000000000" as const;

let cachedClient: CircleDeveloperControlledWalletsClient | null = null;
let cachedWalletSetId: string | null = null;

export function getCircleDevCredentials(): { apiKey: string; entitySecret: string } | null {
  const apiKey = process.env.CIRCLE_API_KEY?.trim() || "";
  const entitySecret =
    process.env.CIRCLE_ENTITY_SECRET?.trim() || process.env.ENTITY_SECRET?.trim() || "";
  if (!apiKey || !entitySecret) return null;
  return { apiKey, entitySecret };
}

export function isCircleDevWalletConfigured(): boolean {
  return getCircleDevCredentials() !== null;
}

function getCircleClient(): CircleDeveloperControlledWalletsClient {
  const creds = getCircleDevCredentials();
  if (!creds) {
    throw new Error(
      "Circle Developer-Controlled Wallets is not configured. Set CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET in .env.local.",
    );
  }
  if (!cachedClient) {
    cachedClient = initiateDeveloperControlledWalletsClient({
      apiKey: creds.apiKey,
      entitySecret: creds.entitySecret,
    });
  }
  return cachedClient;
}

const CHAIN_ID_TO_CIRCLE_BLOCKCHAIN: Record<number, Blockchain> = {
  5042: Blockchain.Arc,
  5042002: Blockchain.ArcTestnet,
  8453: Blockchain.Base,
  84532: Blockchain.BaseSepolia,
  42161: Blockchain.Arb,
  421614: Blockchain.ArbSepolia,
  10: Blockchain.Op,
  11155420: Blockchain.OpSepolia,
  1: Blockchain.Eth,
  11155111: Blockchain.EthSepolia,
};

const MAINNET_CHAIN_IDS = new Set([5042, 8453, 42161, 10, 1]);

export function circleBlockchainForArc(isMainnet: boolean): Blockchain {
  return isMainnet ? Blockchain.Arc : Blockchain.ArcTestnet;
}

export function circleBlockchainForChainId(chainId: number): Blockchain {
  const mapped = CHAIN_ID_TO_CIRCLE_BLOCKCHAIN[chainId];
  if (!mapped) {
    throw new Error(`Unsupported EVM chainId for Circle Auto-Pilot Vault: ${chainId}`);
  }
  return mapped;
}

export function ownerRefId(ownerAddress: string): string {
  return `ordenfi-ap:${ownerAddress.trim().toLowerCase()}`;
}

async function ensureWalletSetId(client: CircleDeveloperControlledWalletsClient): Promise<string> {
  if (cachedWalletSetId) return cachedWalletSetId;
  const existing = await client.listWalletSets();
  const found =
    existing.data?.walletSets?.find(
      (ws) => (ws as { name?: string }).name === WALLET_SET_NAME,
    ) ?? existing.data?.walletSets?.[0];
  if (found?.id) {
    cachedWalletSetId = found.id;
    return found.id;
  }
  const created = await client.createWalletSet({ name: WALLET_SET_NAME });
  const id = created.data?.walletSet?.id;
  if (!id) {
    throw new Error("Failed to create Circle Wallet Set.");
  }
  cachedWalletSetId = id;
  return id;
}

export interface CircleVaultInfo {
  walletId: string;
  address: Address;
  blockchain: Blockchain;
  balanceUsdc: string;
}

export async function fetchArcUsdcBalance(address: Address, isMainnet: boolean): Promise<string> {
  const chain = isMainnet ? arcMainnetChain : arcTestnetChain;
  const client = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });
  const raw = await client.getBalance({ address });
  return formatEther(raw);
}

export async function getOrCreateCircleVault(
  ownerAddress: string,
  isMainnet: boolean,
): Promise<CircleVaultInfo> {
  if (!isAddress(ownerAddress)) {
    throw new Error("Invalid owner wallet address.");
  }
  const client = getCircleClient();
  const blockchain = circleBlockchainForArc(isMainnet);
  const refId = ownerRefId(ownerAddress);

  const listRes = await client.listWallets({
    refId,
    blockchain,
  });
  let wallet = listRes.data?.wallets?.[0];

  if (!wallet) {
    const walletSetId = await ensureWalletSetId(client);
    const createRes = await client.createWallets({
      accountType: "EOA",
      blockchains: [blockchain],
      count: 1,
      walletSetId,
      metadata: [
        {
          name: `Ordenfi Auto-Pilot (${ownerAddress.slice(0, 6)}...${ownerAddress.slice(-4)})`,
          refId,
        },
      ],
    });
    wallet = createRes.data?.wallets?.[0];
  }

  if (!wallet?.id || !wallet?.address) {
    throw new Error("Failed to provision Circle Auto-Pilot Vault.");
  }

  const address = wallet.address as Address;
  const balanceUsdc = await fetchArcUsdcBalance(address, isMainnet);
  return {
    walletId: wallet.id,
    address,
    blockchain,
    balanceUsdc,
  };
}

/**
 * Resolve or lazily derive a Circle Auto-Pilot Vault on any supported EVM chain
 * (Base, Arbitrum, Optimism, Ethereum, or Arc) sharing the exact same 0x address.
 */
export async function getOrCreateCircleVaultForChain(
  ownerAddress: string,
  chainId: number,
): Promise<{ walletId: string; address: Address; blockchain: Blockchain }> {
  if (!isAddress(ownerAddress)) {
    throw new Error("Invalid owner wallet address.");
  }
  if (chainId === 5042 || chainId === 5042002) {
    const arcVault = await getOrCreateCircleVault(ownerAddress, chainId === 5042);
    return {
      walletId: arcVault.walletId,
      address: arcVault.address,
      blockchain: arcVault.blockchain,
    };
  }

  const client = getCircleClient();
  const blockchain = circleBlockchainForChainId(chainId);
  const refId = ownerRefId(ownerAddress);

  const existing = await client.listWallets({ refId, blockchain });
  let wallet = existing.data?.wallets?.[0];

  if (!wallet) {
    const baseVault = await getOrCreateCircleVault(ownerAddress, MAINNET_CHAIN_IDS.has(chainId));
    const derived = await client.deriveWallet({
      id: baseVault.walletId,
      blockchain:
        blockchain as unknown as Parameters<
          CircleDeveloperControlledWalletsClient["deriveWallet"]
        >[0]["blockchain"],
    });
    wallet = derived.data?.wallet;
  }

  if (!wallet?.id || !wallet?.address) {
    throw new Error(`Failed to derive Circle Auto-Pilot Vault on ${blockchain}.`);
  }

  return {
    walletId: wallet.id,
    address: wallet.address as Address,
    blockchain,
  };
}

async function waitForCircleTxHash(
  client: CircleDeveloperControlledWalletsClient,
  txId: string,
): Promise<{ txHash: Hex; state: string }> {
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const res = await client.getTransaction({ id: txId });
    const tx = res.data?.transaction;
    const state = tx?.state || "UNKNOWN";
    if (state === "FAILED" || state === "DENIED" || state === "CANCELLED") {
      throw new Error(tx?.errorReason || `Circle transaction ${state.toLowerCase()}.`);
    }
    if (tx?.txHash && (state === "SENT" || state === "CONFIRMED" || state === "COMPLETE")) {
      return { txHash: tx.txHash as Hex, state };
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error("Timed out waiting for Circle transaction hash.");
}

export async function executeCircleVaultTx(params: {
  ownerAddress: string;
  isMainnet: boolean;
  chainId?: number;
  to: Address;
  data?: Hex;
  valueWei?: string;
}): Promise<{ txHash: Hex; state: string; from: Address }> {
  const resolvedChainId = params.chainId ?? (params.isMainnet ? 5042 : 5042002);
  const vault = await getOrCreateCircleVaultForChain(params.ownerAddress, resolvedChainId);
  const client = getCircleClient();
  const hasCalldata = Boolean(params.data && params.data !== "0x");
  const valueBigInt = params.valueWei ? BigInt(params.valueWei) : 0n;

  let txId: string | undefined;

  if (hasCalldata) {
    const amountStr = valueBigInt > 0n ? formatEther(valueBigInt) : undefined;
    const execRes = await client.createContractExecutionTransaction({
      walletId: vault.walletId,
      contractAddress: params.to,
      callData: params.data!,
      ...(amountStr ? { amount: amountStr } : {}),
      fee: {
        type: "level",
        config: { feeLevel: "MEDIUM" },
      },
    });
    txId = execRes.data?.id;
  } else {
    const amountStr = formatEther(valueBigInt);
    const transferRes = await client.createTransaction({
      walletId: vault.walletId,
      destinationAddress: params.to,
      amount: [amountStr],
      tokenAddress: "",
      fee: {
        type: "level",
        config: { feeLevel: "MEDIUM" },
      },
    });
    txId = transferRes.data?.id;
  }

  if (!txId) {
    throw new Error("Circle transaction submission returned no transaction ID.");
  }

  const settled = await waitForCircleTxHash(client, txId);
  return {
    txHash: settled.txHash,
    state: settled.state,
    from: vault.address,
  };
}

export async function withdrawCircleVaultUsdc(params: {
  ownerAddress: string;
  isMainnet: boolean;
  amountUsdc?: string;
}): Promise<{ txHash: Hex; amountSent: string; from: Address }> {
  const vault = await getOrCreateCircleVault(params.ownerAddress, params.isMainnet);
  const client = getCircleClient();

  const balWei = parseEther(vault.balanceUsdc);
  const gasBufferWei = parseEther("0.005");
  if (balWei <= gasBufferWei) {
    throw new Error("Vault balance is too low to cover withdrawal gas.");
  }

  const maxSendWei = balWei - gasBufferWei;
  const requestedWei = params.amountUsdc ? parseEther(params.amountUsdc) : maxSendWei;
  const sendWei = requestedWei > maxSendWei ? maxSendWei : requestedWei;
  if (sendWei <= 0n) {
    throw new Error("Withdrawal amount must be positive.");
  }

  // Use ERC-20 USDC predeploy transfer or native transfer; native transfer leaves exact gas buffer.
  void ARC_USDC_PREDEPLOY;
  void formatUnits;
  const amountStr = formatEther(sendWei);
  const transferRes = await client.createTransaction({
    walletId: vault.walletId,
    destinationAddress: params.ownerAddress as Address,
    amount: [amountStr],
    tokenAddress: "",
    fee: {
      type: "level",
      config: { feeLevel: "MEDIUM" },
    },
  });

  const txId = transferRes.data?.id;
  if (!txId) {
    throw new Error("Circle withdrawal returned no transaction ID.");
  }
  const settled = await waitForCircleTxHash(client, txId);
  return {
    txHash: settled.txHash,
    amountSent: amountStr,
    from: vault.address,
  };
}

export async function signCircleVaultMessage(params: {
  ownerAddress: string;
  isMainnet: boolean;
  chainId?: number;
  message: string;
}): Promise<Hex> {
  const resolvedChainId = params.chainId ?? (params.isMainnet ? 5042 : 5042002);
  const vault = await getOrCreateCircleVaultForChain(params.ownerAddress, resolvedChainId);
  const client = getCircleClient();
  const encodedByHex = params.message.startsWith("0x");
  const res = await client.signMessage({
    walletId: vault.walletId,
    message: params.message,
    encodedByHex,
  });
  const sig = res.data?.signature;
  if (!sig) throw new Error("Circle signMessage returned empty signature.");
  return sig as Hex;
}

export async function signCircleVaultTypedData(params: {
  ownerAddress: string;
  isMainnet: boolean;
  chainId?: number;
  typedData: unknown;
}): Promise<Hex> {
  const resolvedChainId = params.chainId ?? (params.isMainnet ? 5042 : 5042002);
  const vault = await getOrCreateCircleVaultForChain(params.ownerAddress, resolvedChainId);
  const client = getCircleClient();
  const dataStr = typeof params.typedData === "string" ? params.typedData : JSON.stringify(params.typedData);
  const res = await client.signTypedData({
    walletId: vault.walletId,
    data: dataStr,
  });
  const sig = res.data?.signature;
  if (!sig) throw new Error("Circle signTypedData returned empty signature.");
  return sig as Hex;
}
