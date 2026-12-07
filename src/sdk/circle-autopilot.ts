import { isAddress, parseEther, type Address, type Hex } from "viem";
import { explorerTxUrl } from "@/lib/arc-chain";
import { encodeRouterSendNative, getOrdenFiRouterAddress } from "@/lib/dapp/router";
import { EVM_CHAIN_PARAMS, type InjectedProvider } from "@/sdk/wallet-adapter";

const SUPPORTED_EVM_CHAIN_IDS = new Set([
  5042, 5042002, 8453, 84532, 42161, 421614, 10, 11155420, 1, 11155111,
]);

function resolveRpcUrlForChain(chainId: number): string {
  if (chainId === 5042) return "/api/arc/rpc?network=mainnet";
  if (chainId === 5042002) return "/api/arc/rpc?network=testnet";
  const match = Object.values(EVM_CHAIN_PARAMS).find((c) => c.chainId === chainId);
  if (match?.rpcUrls?.[0]) return match.rpcUrls[0];
  throw new Error(`No RPC URL configured for chainId ${chainId}`);
}

export interface CircleVaultStatus {
  configured: boolean;
  walletId?: string;
  address?: Address;
  balanceUsdc?: string;
  reason?: string;
  error?: string;
}

const vaultCache = new Map<string, CircleVaultStatus>();

function cacheKey(ownerAddress: string, isMainnet: boolean): string {
  return `${isMainnet ? "mainnet" : "testnet"}:${ownerAddress.trim().toLowerCase()}`;
}

export function getCachedCircleVault(
  ownerAddress: string | null | undefined,
  isMainnet: boolean,
): CircleVaultStatus | null {
  if (!ownerAddress) return null;
  return vaultCache.get(cacheKey(ownerAddress, isMainnet)) ?? null;
}

export async function fetchCircleVaultStatus(
  ownerAddress: string | null | undefined,
  isMainnet: boolean,
): Promise<CircleVaultStatus> {
  const network = isMainnet ? "mainnet" : "testnet";
  const qs = new URLSearchParams({ network });
  if (ownerAddress && isAddress(ownerAddress)) {
    qs.set("ownerAddress", ownerAddress);
  }
  const res = await fetch(`/api/autopilot/circle-wallet?${qs.toString()}`, {
    cache: "no-store",
  });
  const data = (await res.json()) as CircleVaultStatus;
  if (ownerAddress && isAddress(ownerAddress)) {
    vaultCache.set(cacheKey(ownerAddress, isMainnet), data);
  }
  return data;
}

export async function initCircleVault(
  ownerAddress: string,
  isMainnet: boolean,
): Promise<{ walletId: string; address: Address; balanceUsdc: string }> {
  const res = await fetch("/api/autopilot/circle-wallet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "init",
      ownerAddress,
      isMainnet,
    }),
  });
  const data = (await res.json()) as {
    walletId?: string;
    address?: Address;
    balanceUsdc?: string;
    error?: string;
  };
  if (!res.ok || !data.walletId || !data.address) {
    throw new Error(data.error || "Failed to initialize Circle Auto-Pilot Vault.");
  }
  const status: CircleVaultStatus = {
    configured: true,
    walletId: data.walletId,
    address: data.address,
    balanceUsdc: data.balanceUsdc ?? "0",
  };
  vaultCache.set(cacheKey(ownerAddress, isMainnet), status);
  return {
    walletId: data.walletId,
    address: data.address,
    balanceUsdc: data.balanceUsdc ?? "0",
  };
}

export async function executeCircleVaultSend(params: {
  ownerAddress: string;
  recipient: Address;
  amount: string;
  isMainnet: boolean;
}): Promise<{ txHash: Hex; explorerUrl: string; from: Address }> {
  const valueWei = parseEther(params.amount.trim()).toString();
  const routerAddr = getOrdenFiRouterAddress(params.isMainnet);
  const res = await fetch("/api/autopilot/circle-wallet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "send_tx",
      ownerAddress: params.ownerAddress,
      isMainnet: params.isMainnet,
      to: routerAddr ?? params.recipient,
      ...(routerAddr
        ? { data: encodeRouterSendNative(params.recipient, "ordenfi.xyz:agent-send") }
        : {}),
      valueWei,
    }),
  });
  const data = (await res.json()) as { txHash?: Hex; from?: Address; error?: string };
  if (!res.ok || !data.txHash || !data.from) {
    throw new Error(data.error || "Circle Auto-Pilot send failed.");
  }
  const chainId = params.isMainnet ? 5042 : 5042002;
  return {
    txHash: data.txHash,
    explorerUrl: explorerTxUrl(data.txHash, chainId),
    from: data.from,
  };
}

export async function withdrawCircleVault(params: {
  ownerAddress: string;
  isMainnet: boolean;
  amountUsdc?: string;
}): Promise<{ txHash: Hex; explorerUrl: string; amountSent: string }> {
  const res = await fetch("/api/autopilot/circle-wallet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "withdraw",
      ownerAddress: params.ownerAddress,
      isMainnet: params.isMainnet,
      amountUsdc: params.amountUsdc,
    }),
  });
  const data = (await res.json()) as {
    txHash?: Hex;
    amountSent?: string;
    error?: string;
  };
  if (!res.ok || !data.txHash) {
    throw new Error(data.error || "Circle Auto-Pilot withdraw failed.");
  }
  const chainId = params.isMainnet ? 5042 : 5042002;
  return {
    txHash: data.txHash,
    explorerUrl: explorerTxUrl(data.txHash, chainId),
    amountSent: data.amountSent || "0",
  };
}

/**
 * Create an EIP-1193 InjectedProvider backed by Circle Developer-Controlled Wallets.
 * Allows all existing Swap, Bridge, and Batch Pay flows to execute with zero popups.
 */
export function createCircleVaultProvider(
  ownerAddress: string,
  vaultAddress: Address,
  initialIsMainnet: boolean,
): InjectedProvider {
  let activeChainId = initialIsMainnet ? 5042 : 5042002;

  return {
    request: async ({ method, params }) => {
      const isMainnet =
        activeChainId === 5042 ||
        activeChainId === 8453 ||
        activeChainId === 42161 ||
        activeChainId === 10 ||
        activeChainId === 1;
      switch (method) {
        case "eth_accounts":
        case "eth_requestAccounts":
          return [vaultAddress];
        case "eth_chainId":
          return `0x${activeChainId.toString(16)}`;
        case "wallet_switchEthereumChain": {
          const p = (Array.isArray(params) ? params[0] : params) as { chainId?: string } | undefined;
          if (p?.chainId) {
            const parsed = parseInt(p.chainId, 16);
            if (SUPPORTED_EVM_CHAIN_IDS.has(parsed)) {
              activeChainId = parsed;
            } else {
              throw new Error(`Circle Auto-Pilot Vault does not support chainId ${parsed}.`);
            }
          }
          return null;
        }
        case "wallet_addEthereumChain":
          return null;
        case "personal_sign": {
          const arr = Array.isArray(params) ? params : [];
          const msg = String(arr[0] || "");
          const res = await fetch("/api/autopilot/circle-wallet", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "sign_message",
              ownerAddress,
              isMainnet,
              chainId: activeChainId,
              message: msg,
            }),
          });
          const data = (await res.json()) as { signature?: Hex; error?: string };
          if (!res.ok || !data.signature) {
            throw new Error(data.error || "Circle signMessage failed.");
          }
          return data.signature;
        }
        case "eth_signTypedData_v4": {
          const arr = Array.isArray(params) ? params : [];
          const rawTyped = typeof arr[1] === "string" ? JSON.parse(arr[1]) : arr[1];
          const res = await fetch("/api/autopilot/circle-wallet", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "sign_typed_data",
              ownerAddress,
              isMainnet,
              chainId: activeChainId,
              typedData: rawTyped,
            }),
          });
          const data = (await res.json()) as { signature?: Hex; error?: string };
          if (!res.ok || !data.signature) {
            throw new Error(data.error || "Circle signTypedData failed.");
          }
          return data.signature;
        }
        case "eth_sendTransaction": {
          const tx = (Array.isArray(params) ? params[0] : params) as {
            to?: Address;
            data?: Hex;
            value?: string;
          };
          if (!tx.to) {
            throw new Error("Transaction missing 'to' address.");
          }
          const valueWei = tx.value ? BigInt(tx.value).toString() : "0";
          const res = await fetch("/api/autopilot/circle-wallet", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send_tx",
              ownerAddress,
              isMainnet,
              chainId: activeChainId,
              to: tx.to,
              data: tx.data,
              valueWei,
            }),
          });
          const data = (await res.json()) as { txHash?: Hex; error?: string };
          if (!res.ok || !data.txHash) {
            throw new Error(data.error || "Circle transaction failed.");
          }
          return data.txHash;
        }
        case "eth_getBalance":
        case "eth_call":
        case "eth_estimateGas":
        case "eth_getBlockByNumber":
        case "eth_getTransactionCount":
        case "eth_getTransactionReceipt":
        case "eth_gasPrice":
        case "eth_blockNumber":
        case "net_version": {
          const rpcUrl = resolveRpcUrlForChain(activeChainId);
          const res = await fetch(rpcUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: Date.now(),
              method,
              params: Array.isArray(params) ? params : [],
            }),
          });
          const json = (await res.json()) as { result?: unknown; error?: { message?: string } };
          if (json.error) throw new Error(json.error.message || `RPC error for ${method}`);
          return json.result;
        }
        default:
          throw new Error(`Circle Vault provider does not support ${method}`);
      }
    },
  };
}
