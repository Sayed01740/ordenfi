"use client";

import {
  decodeFunctionResult,
  encodeFunctionData,
  formatUnits,
  parseUnits,
  type Address,
  type Hex,
} from "viem";
import type { ChainId, TransactionRecord, TxStep } from "@/types";
import { getCctpConfig } from "@/lib/cctp-chains";
import { pickTokenBySymbol } from "@/lib/token-safety";
import { explorerTxUrl } from "@/lib/arc-chain";
import { arcPublicClient, readAllowance } from "@/lib/dapp/erc20";
import { estimateGasWithBuffer } from "@/lib/dapp/gas";
import {
  ORDENFI_ROUTER_ABI,
  encodeRouterExecuteSwap,
  encodeRouterExecuteSwapV2,
  encodeRouterExecuteSwapV3,
  getOrdenFiRouterAddress,
  getOrdenFiRouterV2Address,
  getOrdenFiRouterV3Address,
} from "@/lib/dapp/router";
import { getActiveWalletMeta } from "@/sdk/active-wallet";
import { getInjectedProvider, requestAccounts, switchToChainId, type InjectedProvider } from "@/sdk/wallet-adapter";
import { uid } from "@/lib/utils";
import { trySendBatchCalls } from "@/blockchain/eip5792-batch";
import { PENDING_FINALITY_MESSAGE, confirmArcTransaction, sendFundsTransaction } from "@/lib/dapp/arc-confirmation";
import { resolveApprovalAmount } from "@/blockchain/approval-policy";
import {
  assertWalletMatches,
  buildSafeApproveTxParams,
  simulateTxPreflight,
  trySignEip2612Permit,
  type SignedEip2612Permit,
} from "@/blockchain/tx-preflight";

const ERC20_ABI = [
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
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

const NATIVE_ZERO = "0x0000000000000000000000000000000000000000" as Address;

const EURC_BY_CHAIN: Partial<Record<ChainId, Address>> = {
  Arc: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1",
  Arc_Mainnet: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1",
  Arc_Testnet: "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a",
  Base: "0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42",
  Ethereum: "0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c",
};

const CIRBTC_BY_CHAIN: Partial<Record<ChainId, Address>> = {
  Arc: "0x171A4217b86A807A64eB94757Db6849fb4bDbAA0",
  Arc_Mainnet: "0x171A4217b86A807A64eB94757Db6849fb4bDbAA0",
  Arc_Testnet: "0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF",
};

const WETH_BY_CHAIN: Partial<Record<ChainId, Address>> = {
  Arc: "0x128cC466B61f542da60c70e3aA11c10e19B84EDB",
  Arc_Mainnet: "0x128cC466B61f542da60c70e3aA11c10e19B84EDB",
  Base: "0x4200000000000000000000000000000000000006",
  Optimism: "0x4200000000000000000000000000000000000006",
  Arbitrum: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  Ethereum: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
};

export interface LifiTokenOption {
  address: Address;
  symbol: string;
  name?: string;
  decimals: number;
  logoURI?: string;
  verificationStatus?: string;
}

export async function fetchLifiTokensForChains(
  chainIds: number[],
): Promise<Record<number, LifiTokenOption[]>> {
  const unique = Array.from(new Set(chainIds.filter((n) => Number.isFinite(n) && n > 0)));
  if (unique.length === 0) return {};
  const res = await fetch(`/api/lifi/tokens?chains=${unique.join(",")}`, {
    cache: "default",
  });
  if (!res.ok) return {};
  const data = (await res.json().catch(() => null)) as {
    tokens?: Record<string, LifiTokenOption[]>;
  } | null;
  const out: Record<number, LifiTokenOption[]> = {};
  if (data?.tokens) {
    for (const [cid, list] of Object.entries(data.tokens)) {
      const id = Number(cid);
      if (Number.isFinite(id) && Array.isArray(list)) {
        out[id] = list;
      }
    }
  }
  return out;
}

export interface LifiQuoteResponse {
  id?: string;
  tool?: string;
  toolDetails?: { name?: string; logoURI?: string };
  estimate?: {
    fromAmount?: string;
    toAmount?: string;
    toAmountMin?: string;
    fromAmountUSD?: string;
    toAmountUSD?: string;
    approvalAddress?: Address;
    executionDuration?: number;
    feeCosts?: Array<{ amountUSD?: string; name?: string }>;
    gasCosts?: Array<{ amountUSD?: string }>;
  };
  transactionRequest?: {
    to?: Address;
    data?: Hex;
    value?: string;
    gasLimit?: string;
    chainId?: number;
  };
  action?: {
    fromToken?: { symbol?: string; decimals?: number; address?: Address };
    toToken?: { symbol?: string; decimals?: number; address?: Address };
  };
}

export function resolveLifiChainAndToken(
  chain: ChainId,
  tokenSymbol: string,
  override?: { address?: Address; decimals?: number },
): { chainId: number; tokenAddress: Address; decimals: number } {
  const cfg = getCctpConfig(chain);
  if (!cfg) {
    throw new Error(`Chain ${chain} is not supported for LI.FI routing.`);
  }
  const sym = tokenSymbol.trim().toUpperCase();
  // Token lists can carry lookalikes, so a listed address never replaces Circle's own.
  const hasOfficialAddress =
    sym === "USDC" ||
    (sym === "EURC" && !!EURC_BY_CHAIN[chain]) ||
    (sym === "CIRBTC" && !!CIRBTC_BY_CHAIN[chain]);
  if (!hasOfficialAddress && override?.address && typeof override.decimals === "number") {
    return {
      chainId: cfg.chainId,
      tokenAddress: override.address,
      decimals: override.decimals,
    };
  }
  if (sym === "USDC") {
    return { chainId: cfg.chainId, tokenAddress: cfg.usdc, decimals: 6 };
  }
  if (sym === "EURC") {
    const eurc = EURC_BY_CHAIN[chain];
    if (!eurc) throw new Error(`EURC address not configured on ${chain} for LI.FI.`);
    return { chainId: cfg.chainId, tokenAddress: eurc, decimals: 6 };
  }
  if (sym === "CIRBTC") {
    const btc = CIRBTC_BY_CHAIN[chain];
    if (!btc) throw new Error(`cirBTC address not configured on ${chain} for LI.FI.`);
    return { chainId: cfg.chainId, tokenAddress: btc, decimals: 8 };
  }
  if (sym === "WETH") {
    const weth = WETH_BY_CHAIN[chain];
    if (!weth) throw new Error(`WETH address not configured on ${chain} for LI.FI.`);
    return { chainId: cfg.chainId, tokenAddress: weth, decimals: 18 };
  }
  if (sym === "ETH" || sym === "NATIVE") {
    const isArc = chain === "Arc" || chain === "Arc_Mainnet" || chain === "Arc_Testnet";
    if (isArc) {
      return { chainId: cfg.chainId, tokenAddress: cfg.usdc, decimals: 6 };
    }
    return { chainId: cfg.chainId, tokenAddress: NATIVE_ZERO, decimals: 18 };
  }
  throw new Error(`Unsupported LI.FI token symbol: ${tokenSymbol}`);
}

export async function fetchLifiQuote(params: {
  fromChain: ChainId;
  toChain: ChainId;
  fromToken?: string;
  toToken?: string;
  fromTokenAddress?: Address;
  fromTokenDecimals?: number;
  toTokenAddress?: Address;
  toTokenDecimals?: number;
  amount: string;
  fromAddress: string;
  toAddress?: string;
  slippage?: number;
}): Promise<LifiQuoteResponse> {
  const src = await resolveTokenWithLifiFallback(params.fromChain, params.fromToken || "USDC", {
    address: params.fromTokenAddress,
    decimals: params.fromTokenDecimals,
  });
  const dst = await resolveTokenWithLifiFallback(
    params.toChain,
    params.toToken || params.fromToken || "USDC",
    {
      address: params.toTokenAddress,
      decimals: params.toTokenDecimals,
    },
  );
  const fromAmount = parseUnits(params.amount.trim(), src.decimals).toString();

  const res = await fetch("/api/lifi/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fromChain: src.chainId,
      toChain: dst.chainId,
      fromToken: src.tokenAddress,
      toToken: dst.tokenAddress,
      fromAmount,
      fromAddress: params.fromAddress,
      toAddress: params.toAddress || params.fromAddress,
      slippage: params.slippage ?? 0.005,
    }),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => null)) as (LifiQuoteResponse & { error?: string }) | null;
  if (!res.ok || !data?.transactionRequest?.to || !data.transactionRequest.data) {
    throw new Error(data?.error || "LI.FI returned no executable route for this pair.");
  }
  return data;
}

async function waitReceipt(
  provider: InjectedProvider,
  txHash: string,
  chainId?: number,
): Promise<{ status?: string }> {
  if (chainId === 5042 || chainId === 5042002) {
    const receipt = await arcPublicClient(chainId === 5042).waitForTransactionReceipt({
      hash: txHash as `0x${string}`,
      timeout: 90_000,
    });
    return { status: receipt.status === "success" ? "0x1" : "0x0" };
  }
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const receipt = (await provider
      .request({ method: "eth_getTransactionReceipt", params: [txHash] })
      .catch(() => null)) as { status?: string } | null;
    if (receipt && receipt.status) return receipt;
    await new Promise((r) => setTimeout(r, chainId === 5042 || chainId === 5042002 ? 400 : 1500));
  }
  throw new Error(`Timed out waiting for transaction receipt (${txHash}).`);
}

async function resolveTokenWithLifiFallback(
  chain: ChainId,
  symbol: string,
  override?: { address?: Address; decimals?: number },
): Promise<{ chainId: number; tokenAddress: Address; decimals: number }> {
  try {
    return resolveLifiChainAndToken(chain, symbol, override);
  } catch (err) {
    const cfg = getCctpConfig(chain);
    if (!cfg) throw err;
    const byChain = await fetchLifiTokensForChains([cfg.chainId]);
    const list = byChain[cfg.chainId] ?? [];
    const hit = pickTokenBySymbol(list, symbol);
    if (hit) {
      return { chainId: cfg.chainId, tokenAddress: hit.address, decimals: hit.decimals };
    }
    throw err;
  }
}

export async function runLifiBridgeOrSwapFlow(params: {
  amount: string;
  fromChain: ChainId;
  toChain: ChainId;
  fromToken?: string;
  toToken?: string;
  fromTokenAddress?: Address;
  fromTokenDecimals?: number;
  toTokenAddress?: Address;
  toTokenDecimals?: number;
  recipient?: string;
  slippageBps?: number;
  minReviewedAmountOut?: string;
  expectedWalletAddress?: string | null;
  txId?: string;
  onStatus?: (message: string) => void;
}): Promise<TransactionRecord> {
  const fromToken = params.fromToken || "USDC";
  const toToken = params.toToken || fromToken;
  const txId = params.txId || uid("lifi");
  const say = params.onStatus ?? (() => {});

  const provider = await getInjectedProvider();
  const accounts = await requestAccounts(provider).catch(() => []);
  const meta = getActiveWalletMeta();
  const sender = assertWalletMatches(
    accounts[0] || meta?.address,
    params.expectedWalletAddress,
  );

  const recipient = (params.recipient || sender) as Address;
  const src = await resolveTokenWithLifiFallback(params.fromChain, fromToken, {
    address: params.fromTokenAddress,
    decimals: params.fromTokenDecimals,
  });
  const dst = await resolveTokenWithLifiFallback(params.toChain, toToken, {
    address: params.toTokenAddress,
    decimals: params.toTokenDecimals,
  });

  const isArcSameChainSwap =
    src.chainId === dst.chainId && (src.chainId === 5042 || src.chainId === 5042002);
  const v3Router = isArcSameChainSwap
    ? getOrdenFiRouterV3Address(src.chainId === 5042)
    : undefined;
  const v2Router = isArcSameChainSwap
    ? getOrdenFiRouterV2Address(src.chainId === 5042)
    : undefined;
  const candidateRouter =
    v3Router ||
    v2Router ||
    (isArcSameChainSwap ? getOrdenFiRouterAddress(src.chainId === 5042) : undefined);
  const isV3Router = Boolean(
    v3Router && candidateRouter && v3Router.toLowerCase() === candidateRouter.toLowerCase(),
  );
  const isV2Router = Boolean(
    v2Router && candidateRouter && v2Router.toLowerCase() === candidateRouter.toLowerCase(),
  );

  say("Fetching best LI.FI route & quote…");
  let quote = await fetchLifiQuote({
    fromChain: params.fromChain,
    toChain: params.toChain,
    fromToken,
    toToken,
    fromTokenAddress: src.tokenAddress,
    fromTokenDecimals: src.decimals,
    toTokenAddress: dst.tokenAddress,
    toTokenDecimals: dst.decimals,
    amount: params.amount,
    fromAddress: candidateRouter || sender,
    toAddress: candidateRouter || recipient,
    ...(typeof params.slippageBps === "number" ? { slippage: params.slippageBps / 10_000 } : {}),
  });

  let useOrdenFiRouter = false;
  if (candidateRouter && quote.transactionRequest?.to) {
    try {
      const targetAddr = quote.transactionRequest.to;
      const val = quote.transactionRequest.value ? BigInt(quote.transactionRequest.value) : 0n;
      const approvalAddr = quote.estimate?.approvalAddress;
      const sameApprovalTarget =
        !approvalAddr || approvalAddr.toLowerCase() === targetAddr.toLowerCase();
      if (
        val === 0n &&
        sameApprovalTarget &&
        (isV3Router || isV2Router || recipient.toLowerCase() === sender.toLowerCase())
      ) {
        const allowlisted = await arcPublicClient(src.chainId === 5042).readContract({
          address: candidateRouter,
          abi: ORDENFI_ROUTER_ABI,
          functionName: "allowedTargets",
          args: [targetAddr],
        });
        useOrdenFiRouter = Boolean(allowlisted);
      }
    } catch {
      useOrdenFiRouter = false;
    }

    if (!useOrdenFiRouter) {
      const priorMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
      // Target not allowlisted or custom recipient/native value — fall back cleanly to direct LI.FI.
      quote = await fetchLifiQuote({
        fromChain: params.fromChain,
        toChain: params.toChain,
        fromToken,
        toToken,
        fromTokenAddress: src.tokenAddress,
        fromTokenDecimals: src.decimals,
        toTokenAddress: dst.tokenAddress,
        toTokenDecimals: dst.decimals,
        amount: params.amount,
        fromAddress: sender,
        toAddress: recipient,
        ...(typeof params.slippageBps === "number" ? { slippage: params.slippageBps / 10_000 } : {}),
      });
      const fallbackMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
      if (fallbackMinOut <= 0n || (priorMinOut > 0n && fallbackMinOut < priorMinOut)) {
        throw new Error("LI.FI direct quote degraded below the reviewed minimum output.");
      }
    }
  }

  await switchToChainId(provider, params.fromChain);

  const steps: TxStep[] = [];
  const toolName = quote.toolDetails?.name || quote.tool || "LI.FI";
  const fromAmountUnits = parseUnits(params.amount.trim(), src.decimals);
  const srcChainHex = `0x${src.chainId.toString(16)}`;
  const approvalSpender = useOrdenFiRouter ? candidateRouter! : quote.estimate?.approvalAddress;

  let batchedTxHash: string | undefined;
  let signedPermit: SignedEip2612Permit | null = null;

  if (
    approvalSpender &&
    src.tokenAddress.toLowerCase() !== NATIVE_ZERO.toLowerCase()
  ) {
    say(`Checking ${fromToken} allowance for ${useOrdenFiRouter ? "OrdenFiRouter" : toolName}…`);
    let currentAllowance: bigint;
    if (src.chainId === 5042 || src.chainId === 5042002) {
      currentAllowance = await readAllowance(
        src.tokenAddress,
        sender,
        approvalSpender,
        src.chainId === 5042,
      );
    } else {
      const allowanceData = encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [sender, approvalSpender],
      });
      const rawAllowance = (await provider.request({
        method: "eth_call",
        params: [{ to: src.tokenAddress, data: allowanceData }, "latest"],
      })) as Hex;
      currentAllowance = decodeFunctionResult({
        abi: ERC20_ABI,
        functionName: "allowance",
        data: rawAllowance,
      });
    }

    if (currentAllowance < fromAmountUnits) {
      const approvalAmount = resolveApprovalAmount({
        requiredAmount: fromAmountUnits,
        decimals: src.decimals,
        tokenSymbol: fromToken,
      });

      if (src.chainId === 5042 && useOrdenFiRouter && isV3Router && candidateRouter) {
        say(`Sign the ${fromToken} permission in your wallet (no gas)…`);
        signedPermit = await trySignEip2612Permit({
          provider,
          chainId: src.chainId,
          owner: sender,
          spender: candidateRouter,
          tokenAddress: src.tokenAddress,
          value: approvalAmount,
        });
        if (signedPermit) {
          steps.push({ name: `${fromToken} Gasless Permit`, state: "success" });
          say("Gasless EIP-2612 permit signed ✓ Confirm swap in wallet…");
        }
      }

      if (!signedPermit) {
        const approveData = encodeFunctionData({
          abi: ERC20_ABI,
          functionName: "approve",
          args: [approvalSpender, approvalAmount],
        });
        const initialReq = quote.transactionRequest!;
        if (!initialReq.to || !/^0x[a-fA-F0-9]{40}$/.test(initialReq.to) || !initialReq.data || !/^0x[a-fA-F0-9]{8,}$/.test(initialReq.data)) {
          throw new Error("LI.FI quote returned invalid transactionRequest target or calldata.");
        }
        const initialRawVal = initialReq.value ? BigInt(initialReq.value) : 0n;
        if (src.chainId === dst.chainId && src.tokenAddress.toLowerCase() !== NATIVE_ZERO.toLowerCase() && initialRawVal > 0n) {
          throw new Error("LI.FI same-chain ERC-20 swap unexpectedly requested native gas value.");
        }
        const initialMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
        if (initialMinOut <= 0n) {
          throw new Error("LI.FI quote returned zero minimum output.");
        }
        const initialExpectedOut = quote.estimate?.toAmount ? BigInt(quote.estimate.toAmount) : initialMinOut;
        if (params.minReviewedAmountOut) {
          const reviewedMin = parseUnits(params.minReviewedAmountOut.trim(), dst.decimals);
          if (reviewedMin > 0n && initialExpectedOut < reviewedMin) {
            throw new Error("LI.FI quote degraded below the reviewed minimum output.");
          }
        }
        const initialTxTo = useOrdenFiRouter ? candidateRouter! : initialReq.to!;
        const initialTxData = useOrdenFiRouter
          ? isV3Router
            ? encodeRouterExecuteSwapV3({
                target: initialReq.to!,
                tokenIn: src.tokenAddress,
                amountIn: fromAmountUnits,
                tokenOut: dst.tokenAddress,
                minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
                recipient: recipient as Address,
                swapCalldata: initialReq.data!,
                tag: "ordenfi.xyz:swap:lifi:v3",
              })
            : isV2Router
              ? encodeRouterExecuteSwapV2({
                  target: initialReq.to!,
                  tokenIn: src.tokenAddress,
                  amountIn: fromAmountUnits,
                  tokenOut: dst.tokenAddress,
                  minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
                  recipient: recipient as Address,
                  swapCalldata: initialReq.data!,
                  tag: "ordenfi.xyz:swap:lifi:v2",
                })
              : encodeRouterExecuteSwap({
                  target: initialReq.to!,
                  tokenIn: src.tokenAddress,
                  amountIn: fromAmountUnits,
                  tokenOut: dst.tokenAddress,
                  minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
                  swapCalldata: initialReq.data!,
                  tag: "ordenfi.xyz:swap:lifi",
                })
          : initialReq.data!;

        const batch = await trySendBatchCalls(provider, {
          chainIdHex: srcChainHex,
          from: sender,
          calls: [
            { to: src.tokenAddress, data: approveData, value: "0x0" },
            { to: initialTxTo, data: initialTxData, value: `0x${initialRawVal.toString(16)}` },
          ],
        });

        if (batch.supported) {
          batchedTxHash = batch.txHash;
          steps.push({ name: `${fromToken} Approval`, state: "success", txHash: batchedTxHash });
          say("Approval & route batched in 1 signature ✓");
        } else {
          say(`Approve ${fromToken} spending in wallet…`);
          const approveTxParams = await buildSafeApproveTxParams({
            provider,
            chainIdHex: srcChainHex,
            from: sender,
            tokenAddress: src.tokenAddress,
            approveData,
            isArcChain: src.chainId === 5042 || src.chainId === 5042002,
          });
          const approveTx = (await provider.request({
            method: "eth_sendTransaction",
            params: [approveTxParams],
          })) as string;
          say(`Waiting for ${fromToken} approval confirmation…`);
          const appReceipt = await waitReceipt(provider, approveTx, src.chainId);
          if (String(appReceipt.status).toLowerCase() !== "0x1") {
            throw new Error(`Approval failed: ${approveTx}`);
          }
          steps.push({ name: `${fromToken} Approval`, state: "success", txHash: approveTx });
          say("Approval confirmed ✓ Refreshing LI.FI route…");
          const preApproveMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
          quote = await fetchLifiQuote({
            fromChain: params.fromChain,
            toChain: params.toChain,
            fromToken,
            toToken,
            fromTokenAddress: src.tokenAddress,
            fromTokenDecimals: src.decimals,
            toTokenAddress: dst.tokenAddress,
            toTokenDecimals: dst.decimals,
            amount: params.amount,
            fromAddress: useOrdenFiRouter ? candidateRouter! : sender,
            toAddress: useOrdenFiRouter ? candidateRouter! : recipient,
            ...(typeof params.slippageBps === "number" ? { slippage: params.slippageBps / 10_000 } : {}),
          });
          const refreshedMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
          if (refreshedMinOut <= 0n || (preApproveMinOut > 0n && refreshedMinOut < preApproveMinOut)) {
            throw new Error("Refreshed LI.FI quote degraded below the reviewed minimum output.");
          }
        }
      }
    }
  }

  let txHash: string;
  if (typeof batchedTxHash === "string") {
    txHash = batchedTxHash;
  } else {
    say(`Sign & send LI.FI route (${toolName})…`);
    const txReq = quote.transactionRequest!;
    if (!txReq.to || !/^0x[a-fA-F0-9]{40}$/.test(txReq.to) || !txReq.data || !/^0x[a-fA-F0-9]{8,}$/.test(txReq.data)) {
      throw new Error("LI.FI quote returned invalid transactionRequest target or calldata.");
    }
    const rawVal = txReq.value ? BigInt(txReq.value) : 0n;
    if (src.chainId === dst.chainId && src.tokenAddress.toLowerCase() !== NATIVE_ZERO.toLowerCase() && rawVal > 0n) {
      throw new Error("LI.FI same-chain ERC-20 swap unexpectedly requested native gas value.");
    }
    const finalMinOut = quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n;
    if (finalMinOut <= 0n) {
      throw new Error("LI.FI quote returned zero minimum output.");
    }
    const finalExpectedOut = quote.estimate?.toAmount ? BigInt(quote.estimate.toAmount) : finalMinOut;
    if (params.minReviewedAmountOut) {
      const reviewedMin = parseUnits(params.minReviewedAmountOut.trim(), dst.decimals);
      if (reviewedMin > 0n && finalExpectedOut < reviewedMin) {
        throw new Error("LI.FI quote degraded below the reviewed minimum output.");
      }
    }
    if (src.chainId === dst.chainId && src.tokenAddress.toLowerCase() !== NATIVE_ZERO.toLowerCase() && rawVal > 0n) {
      throw new Error("LI.FI same-chain ERC-20 swap unexpectedly requested native gas value.");
    }
    const txTo = useOrdenFiRouter ? candidateRouter! : txReq.to!;
    const txData = useOrdenFiRouter
      ? isV3Router
        ? encodeRouterExecuteSwapV3({
            target: txReq.to!,
            tokenIn: src.tokenAddress,
            amountIn: fromAmountUnits,
            tokenOut: dst.tokenAddress,
            minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
            recipient: recipient as Address,
            swapCalldata: txReq.data!,
            tag: "ordenfi.xyz:swap:lifi:v3",
            ...(signedPermit ? { permit: signedPermit } : {}),
          })
        : isV2Router
          ? encodeRouterExecuteSwapV2({
              target: txReq.to!,
              tokenIn: src.tokenAddress,
              amountIn: fromAmountUnits,
              tokenOut: dst.tokenAddress,
              minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
              recipient: recipient as Address,
              swapCalldata: txReq.data!,
              tag: "ordenfi.xyz:swap:lifi:v2",
            })
          : encodeRouterExecuteSwap({
              target: txReq.to!,
              tokenIn: src.tokenAddress,
              amountIn: fromAmountUnits,
              tokenOut: dst.tokenAddress,
              minAmountOut: quote.estimate?.toAmountMin ? BigInt(quote.estimate.toAmountMin) : 0n,
              swapCalldata: txReq.data!,
              tag: "ordenfi.xyz:swap:lifi",
            })
      : txReq.data!;
    if (!signedPermit) {
      say("Running pre-flight simulation…");
      await simulateTxPreflight(
        provider,
        {
          from: sender,
          to: txTo,
          data: txData,
          value: `0x${rawVal.toString(16)}`,
        },
        `LI.FI (${toolName})`,
      );
    }
    const txGas = await estimateGasWithBuffer(
      provider,
      {
        from: sender,
        to: txTo,
        data: txData,
        value: `0x${rawVal.toString(16)}`,
      },
      txReq.gasLimit ? BigInt(txReq.gasLimit) : 480_000n,
    );
    txHash = await sendFundsTransaction(provider, {
      chainId: srcChainHex,
      from: sender,
      to: txTo,
      data: txData,
      value: `0x${rawVal.toString(16)}`,
      ...(txGas ? { gas: txGas } : {}),
    });
  }

  say(`Source transaction submitted (${txHash.slice(0, 10)}…). Waiting for confirmation…`);
  let sourcePending = false;
  if (src.chainId === 5042 || src.chainId === 5042002) {
    const confirmation = await confirmArcTransaction(txHash, src.chainId === 5042);
    if (confirmation.status === "reverted") {
      throw new Error(`LI.FI source transaction reverted (${txHash}).`);
    }
    txHash = confirmation.hash;
    sourcePending = confirmation.status === "pending";
  } else {
    const srcReceipt = await waitReceipt(provider, txHash, src.chainId).catch(() => null);
    if (srcReceipt && String(srcReceipt.status).toLowerCase() !== "0x1") {
      throw new Error(`LI.FI source transaction reverted (${txHash}).`);
    }
    sourcePending = !srcReceipt;
  }
  steps.push({ name: `LI.FI (${toolName})`, state: sourcePending ? "pending" : "success", txHash });

  let finalStatus: "success" | "retryable" = sourcePending ? "retryable" : "success";
  let explorerUrl = explorerTxUrl(txHash, src.chainId);
  let statusMsg = sourcePending ? `Sent via LI.FI (${toolName})` : `Completed via LI.FI (${toolName})`;

  if (src.chainId !== dst.chainId && !sourcePending) {
    say(`Waiting for LI.FI cross-chain settlement on ${params.toChain.replace(/_/g, " ")}…`);
    let settled = false;
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const stRes = await fetch(
          `/api/lifi/status?txHash=${encodeURIComponent(txHash)}&fromChain=${src.chainId}&toChain=${dst.chainId}`,
          { cache: "no-store" },
        );
        if (stRes.ok) {
          const st = (await stRes.json()) as {
            status?: string;
            lifiExplorerLink?: string;
            receiving?: { txHash?: string };
          };
          if (st.lifiExplorerLink) {
            try {
              const parsedUrl = new URL(st.lifiExplorerLink);
              if (parsedUrl.protocol === "https:") explorerUrl = st.lifiExplorerLink;
            } catch {
              // Keep default block explorer URL
            }
          }
          if (st.status === "DONE") {
            settled = true;
            steps.push({
              name: "Destination Settlement",
              state: "success",
              txHash: st.receiving?.txHash || txHash,
            });
            break;
          }
          if (st.status === "FAILED") {
            throw new Error(`LI.FI cross-chain transfer failed (${txHash}).`);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes("failed")) throw err;
      }
    }
    if (!settled) {
      finalStatus = "retryable";
      steps.push({ name: "Destination Settlement", state: "pending" });
      statusMsg = `Source tx confirmed via LI.FI (${toolName}). Cross-chain settlement is in progress.`;
    }
  }

  const outFormatted = quote.estimate?.toAmount
    ? formatUnits(BigInt(quote.estimate.toAmount), dst.decimals)
    : undefined;

  return {
    id: txId,
    type: src.chainId === dst.chainId ? "swap" : "bridge",
    status: finalStatus,
    retryable: finalStatus === "retryable",
    amount: params.amount,
    token: fromToken,
    tokenOut: toToken !== fromToken ? toToken : undefined,
    fromChain: params.fromChain,
    toChain: params.toChain,
    recipient,
    steps,
    txHash,
    explorerUrl,
    createdAt: new Date().toISOString(),
    message: `${statusMsg}${outFormatted ? ` (est. ${outFormatted} ${toToken})` : ""}${sourcePending ? ` · ${PENDING_FINALITY_MESSAGE}` : ""}`,
    executionMode: "live",
  };
}
