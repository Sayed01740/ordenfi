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
