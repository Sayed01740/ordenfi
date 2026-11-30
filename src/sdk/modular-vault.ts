"use client";

import { createPublicClient, formatUnits, parseUnits, type Address, type Hex } from "viem";
import { english, generateMnemonic, mnemonicToAccount } from "viem/accounts";
import {
  createBundlerClient,
  toWebAuthnAccount,
  type P256Credential,
  type SmartAccount,
  type WebAuthnAccount,
} from "viem/account-abstraction";
import {
  ContractAddress,
  WebAuthnMode,
  encodeTransfer,
  recoveryActions,
  toCircleSmartAccount,
  toModularTransport,
  toPasskeyTransport,
  toWebAuthnCredential,
} from "@circle-fin/modular-wallets-core";
import { validateMnemonic } from "bip39";
import { arcMainnetChain, arcTestnetChain, explorerTxUrl } from "@/lib/arc-chain";
import { isValidEvmAddress } from "@/lib/balances-empty";

const DEFAULT_CLIENT_URL = "https://modular-sdk.circle.com/v1/rpc/w3s/buidl";
const USDC_DECIMALS = 6;

function getModularConfig(isMainnet: boolean) {
  const clientUrl = (process.env.NEXT_PUBLIC_CLIENT_URL || DEFAULT_CLIENT_URL).trim().replace(/\/+$/, "");
  const clientKey = isMainnet
    ? (process.env.NEXT_PUBLIC_LIVE_CLIENT_KEY || "").trim()
    : (process.env.NEXT_PUBLIC_CLIENT_KEY || "").trim();

  const chainPath = isMainnet ? "arc" : "arcTestnet";
  const chain = isMainnet ? arcMainnetChain : arcTestnetChain;
  const usdcContract = (isMainnet ? ContractAddress.Arc_USDC : ContractAddress.ArcTestnet_USDC) as Address;

  return { clientUrl, clientKey, chainPath, chain, usdcContract };
}

export function isModularConfigured(isMainnet: boolean): boolean {
  const { clientKey } = getModularConfig(isMainnet);
  return clientKey.length > 0;
}

function createPasskeyClient(isMainnet: boolean) {
  const { clientUrl, clientKey } = getModularConfig(isMainnet);
  if (!clientKey) {
    throw new Error(
      isMainnet
        ? "Mainnet Circle Modular Client Key (NEXT_PUBLIC_LIVE_CLIENT_KEY) is not configured."
        : "Testnet Circle Modular Client Key (NEXT_PUBLIC_CLIENT_KEY) is not configured.",
    );
  }
  return toPasskeyTransport(clientUrl, clientKey);
}

function createClients(isMainnet: boolean) {
  const { clientUrl, clientKey, chainPath, chain, usdcContract } = getModularConfig(isMainnet);
  if (!clientKey) {
    throw new Error(
      isMainnet
        ? "Mainnet Circle Modular Client Key (NEXT_PUBLIC_LIVE_CLIENT_KEY) is not configured."
        : "Testnet Circle Modular Client Key (NEXT_PUBLIC_CLIENT_KEY) is not configured.",
    );
  }
  const passkeyTransport = toPasskeyTransport(clientUrl, clientKey);
  const modularTransport = toModularTransport(`${clientUrl}/${chainPath}`, clientKey);

  const client = createPublicClient({ chain, transport: modularTransport });
  const bundlerClient = createBundlerClient({ chain, transport: modularTransport }).extend(recoveryActions);

  return { client, bundlerClient, passkeyTransport, chain, usdcContract };
}

export async function loadModularCredential(): Promise<P256Credential | null> {
  try {
    const res = await fetch("/api/circle/modular/session", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; credential?: P256Credential | null };
    return data.credential ?? null;
  } catch {
    return null;
  }
}

export async function saveModularCredential(credential: P256Credential): Promise<void> {
  await fetch("/api/circle/modular/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential }),
  });
}

export async function clearModularCredential(): Promise<void> {
  await fetch("/api/circle/modular/session", { method: "DELETE" });
}

export async function registerModularPasskey(
  isMainnet: boolean,
  username: string,
): Promise<{ credential: P256Credential; account: SmartAccount }> {
  const passkeyTransport = createPasskeyClient(isMainnet);
  const credential = await toWebAuthnCredential({
    transport: passkeyTransport,
    mode: WebAuthnMode.Register,
    username: username.trim() || `ordenfi-${Date.now()}`,
  });
  await saveModularCredential(credential);
  const { client } = createClients(isMainnet);
  const account = await toCircleSmartAccount({
    client,
    owner: toWebAuthnAccount({ credential }) as WebAuthnAccount,
    name: username.trim() || "ordenfi-modular",
  });
  return { credential, account };
}

export async function loginModularPasskey(
  isMainnet: boolean,
): Promise<{ credential: P256Credential; account: SmartAccount }> {
  const passkeyTransport = createPasskeyClient(isMainnet);
  const credential = await toWebAuthnCredential({
    transport: passkeyTransport,
    mode: WebAuthnMode.Login,
  });
  await saveModularCredential(credential);
  const { client } = createClients(isMainnet);
  const account = await toCircleSmartAccount({
    client,
    owner: toWebAuthnAccount({ credential }) as WebAuthnAccount,
  });
  return { credential, account };
}

export async function restoreModularSmartAccount(
  isMainnet: boolean,
  credential: P256Credential,
): Promise<SmartAccount> {
  const { client } = createClients(isMainnet);
  return toCircleSmartAccount({
    client,
    owner: toWebAuthnAccount({ credential }) as WebAuthnAccount,
  });
}

export async function fetchModularUsdcBalance(
  isMainnet: boolean,
  smartAccountAddress: Address,
): Promise<string> {
  const { client, usdcContract } = createClients(isMainnet);
  const raw = await client.readContract({
    address: usdcContract,
    abi: [
      {
        name: "balanceOf",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "account", type: "address" }],
        outputs: [{ name: "", type: "uint256" }],
      },
    ],
    functionName: "balanceOf",
    args: [smartAccountAddress],
  });
  return formatUnits(raw, USDC_DECIMALS);
}

export async function sendModularUsdc(params: {
  isMainnet: boolean;
  account: SmartAccount;
  to: string;
  amount: string;
}): Promise<{ txHash: string; explorerUrl: string }> {
  if (!isValidEvmAddress(params.to)) {
    throw new Error("Enter a valid 0x recipient address.");
  }
  const n = Number(params.amount);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error("Enter a valid positive USDC amount.");
  }

  const { bundlerClient, chain, usdcContract } = createClients(params.isMainnet);
  const callData = encodeTransfer(
    params.to as Hex,
    usdcContract,
    parseUnits(params.amount.trim(), USDC_DECIMALS),
  );

  const userOpHash = await bundlerClient.sendUserOperation({
    account: params.account,
    calls: [callData],
    paymaster: true,
  });

  const { receipt } = await bundlerClient.waitForUserOperationReceipt({ hash: userOpHash });
  return {
    txHash: receipt.transactionHash,
    explorerUrl: explorerTxUrl(receipt.transactionHash, chain.id),
  };
}

export async function setupModularRecovery(
  isMainnet: boolean,
  account: SmartAccount,
): Promise<{ mnemonic: string; recoveryAddress: Address }> {
  const { bundlerClient } = createClients(isMainnet);
  const mnemonic = generateMnemonic(english);
  const recoveryEoa = mnemonicToAccount(mnemonic);

  await bundlerClient.registerRecoveryAddress({
    account,
    recoveryAddress: recoveryEoa.address,
    paymaster: true,
  });

  return { mnemonic, recoveryAddress: recoveryEoa.address };
}

export async function recoverModularAccount(params: {
  isMainnet: boolean;
  mnemonic: string;
  username?: string;
}): Promise<{ credential: P256Credential; account: SmartAccount }> {
  const phrase = params.mnemonic.trim().replace(/\s+/g, " ");
  if (!validateMnemonic(phrase)) {
    throw new Error("Invalid 12-word BIP-39 recovery phrase.");
  }

  const { client, bundlerClient, passkeyTransport } = createClients(params.isMainnet);
  const newCredential = await toWebAuthnCredential({
    transport: passkeyTransport,
    mode: WebAuthnMode.Register,
    username: `${(params.username || "ordenfi").trim()}-recovered-${Date.now()}`,
  });

  const localAccount = mnemonicToAccount(phrase);
  const tempAccount = await toCircleSmartAccount({
    client,
    owner: localAccount,
  });

  await bundlerClient.executeRecovery({
    account: tempAccount,
    credential: newCredential,
    paymaster: true,
  });

  await saveModularCredential(newCredential);
  const account = await toCircleSmartAccount({
    client,
    owner: toWebAuthnAccount({ credential: newCredential }) as WebAuthnAccount,
  });

  return { credential: newCredential, account };
}
