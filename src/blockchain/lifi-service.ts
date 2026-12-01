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
import { explorerTxUrl } from "@/lib/arc-chain";
import { getActiveWalletMeta } from "@/sdk/active-wallet";
import { getInjectedProvider, requestAccounts, switchToChainId, type InjectedProvider } from "@/sdk/wallet-adapter";
import { uid } from "@/lib/utils";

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

export interface LifiQuoteResponse {
  id?: string;
  tool?: string;
  toolDetails?: { name?: string; logoURI?: string };
  estimate?: {
    fromAmount?: string;
    toAmount?: string;
    toAmountMin?: string;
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
): { chainId: number; tokenAddress: Address; decimals: number } {
  const cfg = getCctpConfig(chain);
  if (!cfg) {
    throw new Error(`Chain ${chain} is not supported for LI.FI routing.`);
  }
  const sym = tokenSymbol.trim().toUpperCase();
  if (sym === "USDC") {
    return { chainId: cfg.chainId, tokenAddress: cfg.usdc, decimals: 6 };
  }
  if (sym === "EURC") {
    const eurc = EURC_BY_CHAIN[chain];
    if (!eurc) throw new Error(`EURC address not configured on ${chain} for LI.FI.`);
    return { chainId: cfg.chainId, tokenAddress: eurc, decimals: 6 };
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
  amount: string;
  fromAddress: string;
  toAddress?: string;
  slippage?: number;
}): Promise<LifiQuoteResponse> {
  const src = resolveLifiChainAndToken(params.fromChain, params.fromToken || "USDC");
  const dst = resolveLifiChainAndToken(params.toChain, params.toToken || params.fromToken || "USDC");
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

async function waitReceipt(provider: InjectedProvider, txHash: string): Promise<{ status?: string }> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const receipt = (await provider
      .request({ method: "eth_getTransactionReceipt", params: [txHash] })
      .catch(() => null)) as { status?: string } | null;
    if (receipt && receipt.status) return receipt;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for transaction receipt (${txHash}).`);
}

export async function runLifiBridgeOrSwapFlow(params: {
  amount: string;
  fromChain: ChainId;
  toChain: ChainId;
  fromToken?: string;
  toToken?: string;
  recipient?: string;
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
  const sender = (accounts[0] || meta?.address) as Address | undefined;
  if (!sender) {
    throw new Error("Connect your wallet first to execute a LI.FI route.");
  }

  const recipient = (params.recipient || sender) as Address;
  const src = resolveLifiChainAndToken(params.fromChain, fromToken);
  const dst = resolveLifiChainAndToken(params.toChain, toToken);

  say("Fetching best LI.FI route & quote…");
  const quote = await fetchLifiQuote({
    fromChain: params.fromChain,
    toChain: params.toChain,
    fromToken,
    toToken,
    amount: params.amount,
    fromAddress: sender,
    toAddress: recipient,
  });

  await switchToChainId(provider, params.fromChain);

  const steps: TxStep[] = [];
  const toolName = quote.toolDetails?.name || quote.tool || "LI.FI";
  const fromAmountUnits = parseUnits(params.amount.trim(), src.decimals);

  if (
    quote.estimate?.approvalAddress &&
    src.tokenAddress.toLowerCase() !== NATIVE_ZERO.toLowerCase()
  ) {
    say(`Checking ${fromToken} allowance for ${toolName}…`);
    const allowanceData = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [sender, quote.estimate.approvalAddress],
    });
    const rawAllowance = (await provider.request({
      method: "eth_call",
      params: [{ to: src.tokenAddress, data: allowanceData }, "latest"],
    })) as Hex;
    const currentAllowance = decodeFunctionResult({
      abi: ERC20_ABI,
      functionName: "allowance",
      data: rawAllowance,
    });

    if (currentAllowance < fromAmountUnits) {
      say(`Approve ${fromToken} spending in wallet…`);
      const approveData = encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "approve",
        args: [quote.estimate.approvalAddress, fromAmountUnits],
      });
      const approveTx = (await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: sender, to: src.tokenAddress, data: approveData, value: "0x0" }],
      })) as string;
      say(`Waiting for ${fromToken} approval confirmation…`);
      const appReceipt = await waitReceipt(provider, approveTx);
      if (String(appReceipt.status).toLowerCase() !== "0x1") {
        throw new Error(`Approval failed: ${approveTx}`);
      }
      steps.push({ name: `${fromToken} Approval`, state: "success", txHash: approveTx });
    }
  }

  say(`Sign & send LI.FI route (${toolName})…`);
  const txReq = quote.transactionRequest!;
  const rawVal = txReq.value ? BigInt(txReq.value) : 0n;
  const txHash = (await provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: sender,
        to: txReq.to!,
        data: txReq.data!,
        value: `0x${rawVal.toString(16)}`,
        ...(txReq.gasLimit ? { gas: `0x${BigInt(txReq.gasLimit).toString(16)}` } : {}),
      },
    ],
  })) as string;

  say(`Source transaction submitted (${txHash.slice(0, 10)}…). Waiting for confirmation…`);
  const srcReceipt = await waitReceipt(provider, txHash);
  if (String(srcReceipt.status).toLowerCase() !== "0x1") {
    throw new Error(`LI.FI source transaction reverted (${txHash}).`);
  }
  steps.push({ name: `LI.FI (${toolName})`, state: "success", txHash });

  let finalStatus: "success" | "retryable" = "success";
  let explorerUrl = explorerTxUrl(txHash, src.chainId);
  let statusMsg = `Completed via LI.FI (${toolName})`;

  if (src.chainId !== dst.chainId) {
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
          if (st.lifiExplorerLink) explorerUrl = st.lifiExplorerLink;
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
    message: outFormatted ? `${statusMsg} (est. ${outFormatted} ${toToken})` : statusMsg,
    executionMode: "live",
  };
}
