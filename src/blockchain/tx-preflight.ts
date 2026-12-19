"use client";

import type { Address } from "viem";
import { estimateGasWithBuffer } from "@/lib/dapp/gas";
import { ARC_MIN_BASE_FEE_WEI } from "@/blockchain/uniswap-permit2-preflight";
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
    tx.maxFeePerGas = `0x${ARC_MIN_BASE_FEE_WEI.toString(16)}`;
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
