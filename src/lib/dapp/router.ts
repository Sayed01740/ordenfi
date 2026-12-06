import { encodeFunctionData, isAddress, type Address, type Hex } from "viem";
import { IS_ARC_MAINNET } from "@/lib/arc-chain";

export const ORDENFI_ROUTER_ABI = [
  {
    type: "function",
    name: "sendNative",
    stateMutability: "payable",
    inputs: [
      { name: "recipient", type: "address" },
      { name: "tag", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "sendERC20",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "recipient", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "tag", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "allowedTargets",
    stateMutability: "view",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "executeSwap",
    stateMutability: "payable",
    inputs: [
      {
        name: "p",
        type: "tuple",
        components: [
          { name: "target", type: "address" },
          { name: "tokenIn", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "tokenOut", type: "address" },
          { name: "minAmountOut", type: "uint256" },
          { name: "swapCalldata", type: "bytes" },
          { name: "tag", type: "string" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "bridgeCCTP",
    stateMutability: "nonpayable",
    inputs: [
      { name: "tokenMessenger", type: "address" },
      { name: "usdc", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "destinationDomain", type: "uint32" },
      { name: "mintRecipient", type: "bytes32" },
      { name: "destinationCaller", type: "bytes32" },
      { name: "maxFee", type: "uint256" },
      { name: "minFinalityThreshold", type: "uint32" },
      { name: "hookData", type: "bytes" },
      { name: "tag", type: "string" },
    ],
    outputs: [],
  },
] as const;

export function getOrdenFiRouterAddress(isMainnet: boolean = IS_ARC_MAINNET): Address | undefined {
  const raw = isMainnet
    ? (process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS ||
        process.env.NEXT_PUBLIC_ORDENFI_ROUTER_ADDRESS)
    : (process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ROUTER_ADDRESS ||
        process.env.NEXT_PUBLIC_ORDENFI_ROUTER_ADDRESS);
  const trimmed = raw?.trim();
  return trimmed && isAddress(trimmed) ? (trimmed as Address) : undefined;
}

export function encodeRouterSendNative(recipient: Address, tag = "ordenfi.xyz:send"): Hex {
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "sendNative",
    args: [recipient, tag],
  });
}

export function encodeRouterSendERC20(
  token: Address,
  recipient: Address,
  amount: bigint,
  tag = "ordenfi.xyz:send",
): Hex {
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "sendERC20",
    args: [token, recipient, amount, tag],
  });
}

export function encodeRouterExecuteSwap(params: {
  target: Address;
  tokenIn: Address;
  amountIn: bigint;
  tokenOut: Address;
  minAmountOut: bigint;
  swapCalldata: Hex;
  tag?: string;
}): Hex {
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "executeSwap",
    args: [
      {
        target: params.target,
        tokenIn: params.tokenIn,
        amountIn: params.amountIn,
        tokenOut: params.tokenOut,
        minAmountOut: params.minAmountOut,
        swapCalldata: params.swapCalldata,
        tag: params.tag ?? "ordenfi.xyz:swap",
      },
    ],
  });
}

export function encodeRouterBridgeCCTP(params: {
  tokenMessenger: Address;
  usdc: Address;
  amount: bigint;
  destinationDomain: number;
  mintRecipient: Hex;
  destinationCaller: Hex;
  maxFee: bigint;
  minFinalityThreshold: number;
  hookData: Hex;
  tag?: string;
}): Hex {
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "bridgeCCTP",
    args: [
      params.tokenMessenger,
      params.usdc,
      params.amount,
      params.destinationDomain,
      params.mintRecipient,
      params.destinationCaller,
      params.maxFee,
      params.minFinalityThreshold,
      params.hookData,
      params.tag ?? "ordenfi.xyz:bridge",
    ],
  });
}
