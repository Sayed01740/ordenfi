/**
 * ERC-8004 IdentityRegistry registration on Arc.
 * Addresses: https://docs.arc.io/arc/references/contract-addresses
 * Docs: https://docs.arc.io/arc/tutorials/register-your-first-ai-agent
 */

import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseAbiItem,
  parseEventLogs,
  type Address,
  type Hash,
} from "viem";
import { arcChain, ARC_CHAIN_ID, explorerTxUrl } from "@/lib/arc-chain";
import {
  getInjectedProvider,
  requestAccounts,
  switchToArcNetwork,
} from "@/sdk/wallet-adapter";
import { ORDENFI_METADATA_URI as AGFUSION_METADATA_URI } from "@/lib/onchain";

const IDENTITY_REGISTRY: Record<number, Address> = {
  5042: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  5042002: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
};

/** Official ERC-8004 IdentityRegistry on the network this app runs on. Each Arc network has its own. */
export const ERC8004_IDENTITY_REGISTRY = IDENTITY_REGISTRY[ARC_CHAIN_ID];

const registerAbi = [
  {
    name: "register",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "metadataURI", type: "string" }],
    outputs: [],
  },
] as const;

export type Erc8004RegisterResult = {
  txHash: Hash;
  agentId: string | null;
  owner: Address;
  metadataURI: string;
  explorerUrl: string;
  registry: string;
};

/**
 * Register OrdenFi (or any agent) on ERC-8004 IdentityRegistry.
 * User signs with the connected wallet.
 */
export async function registerErc8004Agent(opts?: {
  metadataURI?: string;
}): Promise<Erc8004RegisterResult> {
  if (typeof window === "undefined") {
    throw new Error("ERC-8004 registration must run in the browser.");
  }

  const metadataURI = opts?.metadataURI || AGFUSION_METADATA_URI;
  const provider = await getInjectedProvider();
  const accounts = await requestAccounts(provider);
  const owner = accounts[0] as Address | undefined;
  if (!owner) {
    throw new Error("Connect Rabby / MetaMask first, then register.");
  }

  await switchToArcNetwork(provider, ARC_CHAIN_ID as 5042 | 5042002);

  const walletClient = createWalletClient({
    account: owner,
    chain: arcChain,
    transport: custom(provider as never),
  });

  const publicClient = createPublicClient({
    chain: arcChain,
    transport: http(
      typeof window !== "undefined"
        ? `${window.location.origin}/api/rpc?chain=arc`
        : arcChain.rpcUrls.default.http[0],
    ),
  });

  // A call to an address without a contract succeeds and does nothing, so check first.
  const code = await publicClient.getCode({ address: ERC8004_IDENTITY_REGISTRY });
  if (!code || code === "0x") {
    throw new Error("The agent registry was not found on this network. Nothing was sent.");
  }

  const txHash = await walletClient.writeContract({
    address: ERC8004_IDENTITY_REGISTRY,
    abi: registerAbi,
    functionName: "register",
    args: [metadataURI],
    account: owner,
    chain: arcChain,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash, confirmations: 1 });
  if (receipt.status !== "success") throw new Error("The agent registration failed on-chain. No agent was created.");

  // The registry mints one identity token to the owner; its id is the agent id.
  const minted = parseEventLogs({
    abi: [parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)")],
    logs: receipt.logs.filter((log) => log.address.toLowerCase() === ERC8004_IDENTITY_REGISTRY.toLowerCase()),
  }).find((log) => log.args.to.toLowerCase() === owner.toLowerCase());
  if (!minted) throw new Error("The transaction confirmed, but no agent identity was created.");
  const agentId = minted.args.tokenId.toString();

  return {
    txHash,
    agentId,
    owner,
    metadataURI,
    explorerUrl: explorerTxUrl(txHash),
    registry: ERC8004_IDENTITY_REGISTRY,
  };
}

export function erc8004GlobalId(agentId: string): string {
  return `eip155:${ARC_CHAIN_ID}:${ERC8004_IDENTITY_REGISTRY}:${agentId}`;
}
