"use client";

import { encodeFunctionData, formatUnits, parseUnits, type Address, type Hex } from "viem";
import type { TransactionRecord, TxStep } from "@/types";
import { explorerTxUrl } from "@/lib/arc-chain";
import { arcPublicClient, readAllowance } from "@/lib/dapp/erc20";
import { estimateGasWithBuffer } from "@/lib/dapp/gas";
import {
  ORDENFI_ROUTER_ABI,
  encodeRouterExecuteSwapV2,
  encodeRouterExecuteSwapV3,
  getOrdenFiRouterV2Address,
  getOrdenFiRouterV3Address,
} from "@/lib/dapp/router";
import { getInjectedProvider, requestAccounts, switchToChainId } from "@/sdk/wallet-adapter";
import { trySendBatchCalls } from "@/blockchain/eip5792-batch";
import { PENDING_FINALITY_MESSAGE, confirmArcTransaction, sendFundsTransaction } from "@/lib/dapp/arc-confirmation";
import { resolveApprovalAmount } from "@/blockchain/approval-policy";
import { ARC_MIN_BASE_FEE_WEI, enforceArcMinBaseFee } from "@/blockchain/uniswap-permit2-preflight";
import {
  assertWalletMatches,
  buildSafeApproveTxParams,
  simulateTxPreflight,
  trySignEip2612Permit,
  type SignedEip2612Permit,
} from "@/blockchain/tx-preflight";
import { uid } from "@/lib/utils";

const ERC20_APPROVE_ABI = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

export interface KyberRouteResponse {
  routeSummary: Record<string, unknown> & {
    amountIn?: string;
    amountInUsd?: string;
    amountOut?: string;
    amountOutUsd?: string;
    gasUsd?: string;
    route?: Array<Array<{ exchange?: string }>>;
  };
  routerAddress: string;
}

export async function fetchKyberQuote(params: {
  tokenInAddress: string;
  tokenOutAddress: string;
  amountInBaseUnits: string;
  includedSources?: string;
}): Promise<KyberRouteResponse> {
  const qs = new URLSearchParams({
    tokenIn: params.tokenInAddress,
    tokenOut: params.tokenOutAddress,
    amountIn: params.amountInBaseUnits,
  });
  if (params.includedSources) {
    qs.set("includedSources", params.includedSources);
  }
  const res = await fetch(`/api/kyberswap/route?${qs.toString()}`, { cache: "no-store" });
  const json = (await res.json().catch(() => null)) as {
    code?: number;
    data?: KyberRouteResponse;
    error?: string;
  } | null;
  if (!res.ok || !json?.data?.routeSummary || !json.data.routerAddress) {
    throw new Error(json?.error || "KyberSwap could not quote this Arc Mainnet pair.");
  }
  return json.data;
}

export async function runKyberSwapFlow(params: {
  amount: string;
  tokenIn: string;
  tokenOut: string;
  tokenInAddress: Address;
  tokenInDecimals: number;
  tokenOutAddress: Address;
  tokenOutDecimals: number;
  slippageBps: number;
  minReviewedAmountOut?: string;
  expectedWalletAddress?: string | null;
  includedSources?: string;
  routeLabel?: string;
  onStatus?: (msg: string) => void;
}): Promise<TransactionRecord> {
  const say = params.onStatus ?? (() => {});
  const label = params.routeLabel || "KyberSwap";
  const provider = await getInjectedProvider();
  await switchToChainId(provider, "Arc_Mainnet");
  const accounts = await requestAccounts(provider);
  const sender = assertWalletMatches(accounts[0], params.expectedWalletAddress);

  const amountUnits = parseUnits(params.amount.trim(), params.tokenInDecimals);
  if (amountUnits <= 0n) throw new Error("Enter a valid swap amount.");

  say(`Fetching best ${label} route on Arc Mainnet…`);
  let routeData: KyberRouteResponse;
  try {
    routeData = await fetchKyberQuote({
      tokenInAddress: params.tokenInAddress,
      tokenOutAddress: params.tokenOutAddress,
      amountInBaseUnits: amountUnits.toString(),
      ...(params.includedSources ? { includedSources: params.includedSources } : {}),
    });
  } catch (err) {
    if (!params.includedSources) throw err;
    routeData = await fetchKyberQuote({
      tokenInAddress: params.tokenInAddress,
      tokenOutAddress: params.tokenOutAddress,
      amountInBaseUnits: amountUnits.toString(),
    });
  }

  const kyberRouter = routeData.routerAddress as Address;
  const v3Router = getOrdenFiRouterV3Address(true);
  const v2Router = getOrdenFiRouterV2Address(true);
  const candidateRouter = v3Router || v2Router;
  const isV3Router = Boolean(v3Router && candidateRouter && v3Router.toLowerCase() === candidateRouter.toLowerCase());
  let useRouter = false;
  if (candidateRouter) {
    try {
      const allowlisted = await arcPublicClient(true).readContract({
        address: candidateRouter,
        abi: ORDENFI_ROUTER_ABI,
        functionName: "allowedTargets",
        args: [kyberRouter],
      });
      useRouter = Boolean(allowlisted);
    } catch {
      useRouter = false;
    }
  }

  const buildSender = useRouter && candidateRouter ? candidateRouter : sender;
  const buildRecipient = useRouter && candidateRouter ? candidateRouter : sender;

  say("Building KyberSwap transaction…");
  const buildRes = await fetch("/api/kyberswap/route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      routeSummary: routeData.routeSummary,
      sender: buildSender,
      recipient: buildRecipient,
      slippageTolerance: params.slippageBps,
    }),
    cache: "no-store",
  });
  const buildJson = (await buildRes.json().catch(() => null)) as {
    data?: { data?: string; routerAddress?: string; amountOut?: string; gas?: string; gasPrice?: string };
    error?: string;
  } | null;
  if (!buildRes.ok || !buildJson?.data?.data) {
    throw new Error(buildJson?.error || "Failed to build KyberSwap transaction calldata.");
  }

  const swapCalldata = buildJson.data.data as Hex;
  const targetRouter = (buildJson.data.routerAddress || kyberRouter) as Address;
  if (!/^0x[a-fA-F0-9]{40}$/.test(targetRouter) || targetRouter.toLowerCase() !== kyberRouter.toLowerCase()) {
    throw new Error("KyberSwap build returned an unexpected router address.");
  }
  if (!/^0x[a-fA-F0-9]{8,}$/.test(swapCalldata)) {
    throw new Error("KyberSwap build returned invalid swap calldata.");
  }
  const execTo = useRouter && candidateRouter ? candidateRouter : targetRouter;
  const quotedOut = BigInt(buildJson.data.amountOut || routeData.routeSummary.amountOut || "0");
  let minOut = (quotedOut * BigInt(10_000 - params.slippageBps)) / 10_000n;
  if (quotedOut <= 0n || minOut <= 0n) {
    throw new Error("KyberSwap quote returned zero minimum output.");
  }
  if (params.minReviewedAmountOut) {
    const reviewedMinUnits = parseUnits(params.minReviewedAmountOut.trim(), params.tokenOutDecimals);
    if (reviewedMinUnits > 0n) {
      if (quotedOut < reviewedMinUnits) {
        throw new Error("KyberSwap output degraded below the reviewed minimum output.");
      }
      if (minOut < reviewedMinUnits) {
        minOut = reviewedMinUnits;
      }
    }
  }
  const execData =
    useRouter && candidateRouter
      ? isV3Router
        ? encodeRouterExecuteSwapV3({
            target: targetRouter,
            tokenIn: params.tokenInAddress,
            amountIn: amountUnits,
            tokenOut: params.tokenOutAddress,
            minAmountOut: minOut,
            recipient: sender,
            swapCalldata,
            tag: "ordenfi.xyz:swap:kyberswap:v3",
          })
        : encodeRouterExecuteSwapV2({
            target: targetRouter,
            tokenIn: params.tokenInAddress,
            amountIn: amountUnits,
            tokenOut: params.tokenOutAddress,
            minAmountOut: minOut,
            recipient: sender,
            swapCalldata,
            tag: "ordenfi.xyz:swap:kyberswap:v2",
          })
      : swapCalldata;

  const steps: TxStep[] = [];
  const currentAllowance = await readAllowance(params.tokenInAddress, sender, execTo, true).catch(() => 0n);
  let batchedTxHash: string | undefined;
  let signedPermit: SignedEip2612Permit | null = null;

  if (currentAllowance < amountUnits) {
    const approvalAmount = resolveApprovalAmount({
      requiredAmount: amountUnits,
      decimals: params.tokenInDecimals,
      tokenSymbol: params.tokenIn,
    });
    if (useRouter && isV3Router && candidateRouter) {
      say(`Sign the ${params.tokenIn} permission in your wallet (no gas)…`);
      signedPermit = await trySignEip2612Permit({
        provider,
        chainId: 5042,
        owner: sender,
        spender: candidateRouter,
        tokenAddress: params.tokenInAddress,
        value: approvalAmount,
      });
      if (signedPermit) {
        steps.push({ name: `${params.tokenIn} Gasless Permit`, state: "success" });
        say("Gasless EIP-2612 permit signed ✓ Confirm swap in wallet…");
      }
    }

    if (!signedPermit) {
      const approveData = encodeFunctionData({
        abi: ERC20_APPROVE_ABI,
        functionName: "approve",
        args: [execTo, approvalAmount],
      });

      const batch = await trySendBatchCalls(provider, {
        chainIdHex: "0x13b2",
        from: sender,
        calls: [
          { to: params.tokenInAddress, data: approveData, value: "0x0" },
          { to: execTo, data: execData, value: "0x0" },
        ],
      });

      if (batch.supported) {
        batchedTxHash = batch.txHash;
        steps.push({ name: `${params.tokenIn} Approval`, state: "success", txHash: batchedTxHash });
        say("Approval & KyberSwap route batched in 1 signature ✓");
      } else {
        say(`Approve ${params.tokenIn} for KyberSwap in wallet…`);
        const approveTx = await buildSafeApproveTxParams({
          provider,
          chainIdHex: "0x13b2",
          from: sender,
          tokenAddress: params.tokenInAddress,
          approveData,
          isArcChain: true,
        });
        const approveHash = String(
          await provider.request({
            method: "eth_sendTransaction",
            params: [approveTx],
          }),
        );
        const appReceipt = await arcPublicClient(true).waitForTransactionReceipt({
          hash: approveHash as Hex,
          timeout: 90_000,
        });
        if (appReceipt.status !== "success") {
          throw new Error(`${params.tokenIn} approval reverted (${approveHash}).`);
        }
        steps.push({ name: `${params.tokenIn} Approval`, state: "success", txHash: approveHash });
      }
    }
  }

  const finalExecData =
    signedPermit && useRouter && isV3Router && candidateRouter
      ? encodeRouterExecuteSwapV3({
          target: targetRouter,
          tokenIn: params.tokenInAddress,
          amountIn: amountUnits,
          tokenOut: params.tokenOutAddress,
          minAmountOut: minOut,
          recipient: sender,
          swapCalldata,
          tag: "ordenfi.xyz:swap:kyberswap:v3",
          permit: signedPermit,
        })
      : execData;

  let txHash: string;
  if (batchedTxHash) {
    txHash = batchedTxHash;
  } else {
    if (!signedPermit) {
      say("Running pre-flight simulation…");
      await simulateTxPreflight(
        provider,
        { from: sender, to: execTo, data: finalExecData, value: "0x0" },
        "KyberSwap",
      );
    }
    say("Confirm KyberSwap trade in your wallet…");
    const gas = await estimateGasWithBuffer(
      provider,
      { from: sender, to: execTo, data: finalExecData, value: "0x0" },
      buildJson.data.gas ? BigInt(buildJson.data.gas) : 450_000n,
    );
    let maxFee = ARC_MIN_BASE_FEE_WEI;
    if (buildJson.data.gasPrice) {
      try {
        maxFee = enforceArcMinBaseFee(BigInt(buildJson.data.gasPrice));
      } catch {
        maxFee = ARC_MIN_BASE_FEE_WEI;
      }
    }
    txHash = await sendFundsTransaction(provider, {
      chainId: "0x13b2",
      from: sender,
      to: execTo,
      data: finalExecData,
      value: "0x0",
      gas,
      maxFeePerGas: `0x${maxFee.toString(16)}`,
    });
  }

  say(`Swap broadcast (${txHash.slice(0, 10)}…). Waiting for Arc confirmation…`);
  const confirmation = await confirmArcTransaction(txHash, true);
  if (confirmation.status === "reverted") {
    throw new Error(`${label} transaction reverted (${txHash}).`);
  }
  txHash = confirmation.hash;
  const pending = confirmation.status === "pending";
  steps.push({ name: `${label} Execution`, state: pending ? "pending" : "success", txHash });

  const outStr = formatUnits(quotedOut, params.tokenOutDecimals);
  const outUsd =
    params.tokenIn.toUpperCase() === "USDC"
      ? Number(params.amount)
      : params.tokenOut.toUpperCase() === "USDC"
        ? Number(outStr)
        : Number(routeData.routeSummary.amountOutUsd || 0) || undefined;

  return {
    id: uid(),
    type: "swap",
    status: pending ? "retryable" : "success",
    retryable: pending,
    amount: params.amount,
    token: params.tokenIn,
    tokenOut: params.tokenOut,
    ...(outUsd && Number.isFinite(outUsd) && outUsd > 0 ? { amountUsd: outUsd } : {}),
    fromChain: "Arc_Mainnet",
    toChain: "Arc_Mainnet",
    recipient: sender,
    feeUsd: Number(routeData.routeSummary.gasUsd || 0.01),
    txHash,
    explorerUrl: explorerTxUrl(txHash, 5042),
    steps,
    createdAt: new Date().toISOString(),
    message: `Swapped ${params.amount} ${params.tokenIn} → ${Number(outStr).toFixed(6).replace(/\.?0+$/, "")} ${params.tokenOut} via ${label}${pending ? ` · ${PENDING_FINALITY_MESSAGE}` : ""}`,
    executionMode: "live",
  };
}
