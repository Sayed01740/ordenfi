import { encodeFunctionData, isAddress, keccak256, toHex, type Address, type Hex } from "viem";
import { IS_ARC_MAINNET } from "@/lib/arc-chain";

export const ORDENFI_ROUTER_V2_MAINNET =
  "0x0123735279dbF2E327B7ac1071fB470bd72e9CA5" as Address;

export const ORDENFI_ROUTER_V3_MAINNET =
  "0xa207bb7c8550311a5d255eb6f78207935f2e7523" as Address;

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;
const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000" as Hex;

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
    name: "executeSwapV2",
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
          { name: "recipient", type: "address" },
          { name: "partnerRecipient", type: "address" },
          { name: "partnerFeeBps", type: "uint16" },
          { name: "routeHash", type: "bytes32" },
          { name: "swapCalldata", type: "bytes" },
          { name: "tag", type: "string" },
        ],
      },
    ],
    outputs: [{ name: "netOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "executeSwapV3",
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
          { name: "recipient", type: "address" },
          { name: "partnerRecipient", type: "address" },
          { name: "partnerFeeBps", type: "uint16" },
          { name: "routeHash", type: "bytes32" },
          { name: "swapCalldata", type: "bytes" },
          { name: "tag", type: "string" },
          {
            name: "permit",
            type: "tuple",
            components: [
              { name: "value", type: "uint256" },
              { name: "deadline", type: "uint256" },
              { name: "v", type: "uint8" },
              { name: "r", type: "bytes32" },
              { name: "s", type: "bytes32" },
            ],
          },
        ],
      },
    ],
    outputs: [{ name: "netOut", type: "uint256" }],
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
  {
    type: "event",
    name: "OrdenFiAction",
    anonymous: false,
    inputs: [
      { name: "user", type: "address", indexed: true },
      { name: "actionType", type: "bytes32", indexed: true },
      { name: "tokenIn", type: "address", indexed: true },
      { name: "recipient", type: "address", indexed: false },
      { name: "amountIn", type: "uint256", indexed: false },
      { name: "tag", type: "string", indexed: false },
    ],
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

export function getOrdenFiRouterV2Address(
  isMainnet: boolean = IS_ARC_MAINNET,
): Address | undefined {
  if (!isMainnet) return undefined;
  const raw =
    process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_V2_ADDRESS ||
    ORDENFI_ROUTER_V2_MAINNET;
  const trimmed = raw?.trim();
  return trimmed && isAddress(trimmed) ? (trimmed as Address) : undefined;
}

export function getOrdenFiRouterV3Address(
  isMainnet: boolean = IS_ARC_MAINNET,
): Address | undefined {
  if (!isMainnet) return undefined;
  const raw =
    process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_V3_ADDRESS ||
    ORDENFI_ROUTER_V3_MAINNET;
  const trimmed = raw?.trim();
  return trimmed && isAddress(trimmed) ? (trimmed as Address) : undefined;
}

export function getOrdenFiRouterAddressForChain(chainId: number): Address | undefined {
  if (chainId === 5042) return getOrdenFiRouterAddress(true);
  if (chainId === 5042002) return getOrdenFiRouterAddress(false);

  const byChain: Record<number, string | undefined> = {
    8453:
      process.env.NEXT_PUBLIC_ORDENFI_BASE_ROUTER_ADDRESS ||
      "0xf25757227337130fb33a70a31affd782ffa44f6d",
    42161: process.env.NEXT_PUBLIC_ORDENFI_ARBITRUM_ROUTER_ADDRESS,
    10: process.env.NEXT_PUBLIC_ORDENFI_OPTIMISM_ROUTER_ADDRESS,
    137: process.env.NEXT_PUBLIC_ORDENFI_POLYGON_ROUTER_ADDRESS,
  };
  const trimmed = byChain[chainId]?.trim();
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

export function encodeRouterExecuteSwapV2(params: {
  target: Address;
  tokenIn: Address;
  amountIn: bigint;
  tokenOut: Address;
  minAmountOut: bigint;
  recipient?: Address;
  partnerRecipient?: Address;
  partnerFeeBps?: number;
  routeHash?: Hex;
  swapCalldata: Hex;
  tag?: string;
}): Hex {
  const tag = params.tag ?? "ordenfi.xyz:swap:v2";
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "executeSwapV2",
    args: [
      {
        target: params.target,
        tokenIn: params.tokenIn,
        amountIn: params.amountIn,
        tokenOut: params.tokenOut,
        minAmountOut: params.minAmountOut,
        recipient: params.recipient ?? ZERO_ADDRESS,
        partnerRecipient: params.partnerRecipient ?? ZERO_ADDRESS,
        partnerFeeBps: params.partnerFeeBps ?? 0,
        routeHash: params.routeHash ?? keccak256(toHex(tag)),
        swapCalldata: params.swapCalldata,
        tag,
      },
    ],
  });
}

export function encodeRouterExecuteSwapV3(params: {
  target: Address;
  tokenIn: Address;
  amountIn: bigint;
  tokenOut: Address;
  minAmountOut: bigint;
  recipient?: Address;
  partnerRecipient?: Address;
  partnerFeeBps?: number;
  routeHash?: Hex;
  swapCalldata: Hex;
  tag?: string;
  permit?: {
    value: bigint;
    deadline: bigint;
    v: number;
    r: Hex;
    s: Hex;
  };
}): Hex {
  const tag = params.tag ?? "ordenfi.xyz:swap:v3";
  return encodeFunctionData({
    abi: ORDENFI_ROUTER_ABI,
    functionName: "executeSwapV3",
    args: [
      {
        target: params.target,
        tokenIn: params.tokenIn,
        amountIn: params.amountIn,
        tokenOut: params.tokenOut,
        minAmountOut: params.minAmountOut,
        recipient: params.recipient ?? ZERO_ADDRESS,
        partnerRecipient: params.partnerRecipient ?? ZERO_ADDRESS,
        partnerFeeBps: params.partnerFeeBps ?? 0,
        routeHash: params.routeHash ?? keccak256(toHex(tag)),
        swapCalldata: params.swapCalldata,
        tag,
        permit: params.permit ?? {
          value: 0n,
          deadline: 0n,
          v: 0,
          r: ZERO_BYTES32,
          s: ZERO_BYTES32,
        },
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
