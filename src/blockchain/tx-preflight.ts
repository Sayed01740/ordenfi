"use client";

import type { Address, Hex } from "viem";
import { estimateGasWithBuffer } from "@/lib/dapp/gas";
import { ARC_MIN_BASE_FEE_WEI } from "@/blockchain/uniswap-permit2-preflight";
import { arcPublicClient } from "@/lib/dapp/erc20";
import { formatErrorMessage } from "@/lib/format-error";

export type RpcRequestProvider = {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
};

/**
 * Verifies the active signer account matches the UI-connected wallet address
 * so multi-wallet browser setups never pop up an unintended account.
 */
export function assertWalletMatches(
  actualAddress: string | undefined,
  expectedAddress?: string | null,
): Address {
  if (!actualAddress) {
    throw new Error("Connect your wallet first.");
  }
  if (
    expectedAddress &&
    expectedAddress.trim() &&
    actualAddress.toLowerCase() !== expectedAddress.trim().toLowerCase()
  ) {
    throw new Error(
      `Wallet account mismatch: UI is connected to ${expectedAddress.slice(0, 6)}…${expectedAddress.slice(-4)}, but active signer is ${actualAddress.slice(0, 6)}…${actualAddress.slice(-4)}. Switch account in your wallet or reconnect.`,
    );
  }
  return actualAddress as Address;
}

/**
 * Builds consistent ERC-20 `approve` transaction parameters with dynamic gas
 * estimation and Arc minimum base-fee protection.
 */
export async function buildSafeApproveTxParams(params: {
  provider: RpcRequestProvider;
  chainIdHex?: string;
  from: string;
  tokenAddress: string;
  approveData: string;
  isArcChain?: boolean;
}): Promise<Record<string, string>> {
  const gas = await estimateGasWithBuffer(
    params.provider,
    {
      from: params.from,
      to: params.tokenAddress,
      data: params.approveData,
      value: "0x0",
    },
    75_000n,
  );
  const tx: Record<string, string> = {
    ...(params.chainIdHex ? { chainId: params.chainIdHex } : {}),
    from: params.from,
    to: params.tokenAddress,
    data: params.approveData,
    value: "0x0",
    gas,
  };
  if (params.isArcChain) {
    let minArcFee = (ARC_MIN_BASE_FEE_WEI * 125n) / 100n; // 25 Gwei floor (above 20 Gwei baseFee)
    try {
      const rawGasPrice = await params.provider.request({ method: "eth_gasPrice" });
      if (typeof rawGasPrice === "string" && rawGasPrice.startsWith("0x")) {
        const gp = (BigInt(rawGasPrice) * 120n) / 100n;
        if (gp > minArcFee) minArcFee = gp;
      }
    } catch {
      // Keep 25 Gwei safe floor if eth_gasPrice fails
    }
    tx.maxFeePerGas = `0x${minArcFee.toString(16)}`;
    tx.maxPriorityFeePerGas = `0x${(2_000_000_000n).toString(16)}`; // 2 Gwei tip
  }
  return tx;
}

/**
 * Runs a pre-flight `eth_call` dry-run before prompting the wallet so stale
 * quotes or guaranteed reverts fail fast with a clear message instead of
 * triggering a "likely to fail" wallet popup.
 *
 * Only call when allowance is already sufficient (or for native-value txs).
 */
export async function simulateTxPreflight(
  provider: RpcRequestProvider,
  tx: { from: string; to: string; data: string; value?: string },
  actionLabel: string,
): Promise<void> {
  try {
    await provider.request({
      method: "eth_call",
      params: [
        {
          from: tx.from,
          to: tx.to,
          data: tx.data,
          value: tx.value ?? "0x0",
        },
        "latest",
      ],
    });
  } catch (err) {
    const msg = formatErrorMessage(err, "");
    // Only block on clear on-chain execution reverts; ignore transient RPC/mocked provider errors.
    if (/revert|insufficient|slippage|expired|targetnotallowed|execution reverted/i.test(msg)) {
      throw new Error(`${actionLabel} pre-flight simulation failed: ${msg}. Refresh quote and retry.`);
    }
  }
}

export interface SignedEip2612Permit {
  value: bigint;
  deadline: bigint;
  v: number;
  r: Hex;
  s: Hex;
}

const EIP2612_ABI = [
  { type: "function", name: "DOMAIN_SEPARATOR", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "nonces", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "version", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
] as const;

/**
 * Attempts a gasless EIP-2612 `permit` signature for `OrdenFiRouterV3.executeSwapV3`
 * so EOA wallets skip the separate on-chain `approve` transaction and its gas fee.
 * Returns `null` if the token doesn't support EIP-2612; re-throws on explicit user rejection.
 */
export async function trySignEip2612Permit(params: {
  provider: RpcRequestProvider;
  chainId: number;
  owner: Address;
  spender: Address;
  tokenAddress: Address;
  value: bigint;
}): Promise<SignedEip2612Permit | null> {
  if (params.tokenAddress.toLowerCase() === "0x0000000000000000000000000000000000000000") {
    return null;
  }
  const client = arcPublicClient(params.chainId === 5042);
  let nonce: bigint;
  let tokenName: string;
  let tokenVersion = "1";
  try {
    const [, n, nm, ver] = await Promise.all([
      client.readContract({ address: params.tokenAddress, abi: EIP2612_ABI, functionName: "DOMAIN_SEPARATOR" }),
      client.readContract({ address: params.tokenAddress, abi: EIP2612_ABI, functionName: "nonces", args: [params.owner] }),
      client.readContract({ address: params.tokenAddress, abi: EIP2612_ABI, functionName: "name" }),
      client.readContract({ address: params.tokenAddress, abi: EIP2612_ABI, functionName: "version" }).catch(() => "1"),
    ]);
    nonce = BigInt(n);
    tokenName = String(nm || "");
    if (ver) tokenVersion = String(ver);
    if (!tokenName) return null;
  } catch {
    return null;
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
  const typedData = {
    types: {
      EIP712Domain: [
        { name: "name", type: "string" },
        { name: "version", type: "string" },
        { name: "chainId", type: "uint256" },
        { name: "verifyingContract", type: "address" },
      ],
      Permit: [
        { name: "owner", type: "address" },
        { name: "spender", type: "address" },
        { name: "value", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "Permit",
    domain: {
      name: tokenName,
      version: tokenVersion,
      chainId: params.chainId,
      verifyingContract: params.tokenAddress,
    },
    message: {
      owner: params.owner,
      spender: params.spender,
      value: params.value.toString(),
      nonce: nonce.toString(),
      deadline: deadline.toString(),
    },
  };

  try {
    const rawSig = await params.provider.request({
      method: "eth_signTypedData_v4",
      params: [params.owner, JSON.stringify(typedData)],
    });
    if (typeof rawSig !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(rawSig)) {
      return null;
    }
    const r = `0x${rawSig.slice(2, 66)}` as Hex;
    const s = `0x${rawSig.slice(66, 130)}` as Hex;
    let v = parseInt(rawSig.slice(130, 132), 16);
    if (v < 27) v += 27;
    return { value: params.value, deadline, v, r, s };
  } catch (err) {
    const msg = formatErrorMessage(err, "");
    if (/4001|user rejected|user denied|cancel/i.test(msg)) {
      throw new Error("Permit signature rejected in wallet.");
    }
    return null;
  }
}
