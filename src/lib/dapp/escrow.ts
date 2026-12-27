/**
 * OrdenFiEscrow on-chain client (Arc Mainnet & Arc Testnet).
 *
 * Interacts directly with the verified OrdenFiEscrow contract:
 *  - Mainnet (5042): 0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F
 *  - Testnet (5042002): 0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c
 */
import {
  encodeFunctionData,
  formatEther,
  formatUnits,
  parseEther,
  parseUnits,
  type Address,
} from "viem";
import { explorerTxUrl } from "@/lib/arc-chain";
import { arcPublicClient, encodeApprove, readAllowance } from "@/lib/dapp/erc20";
import {
  getEscrowAddress,
  getToken,
  isAddress,
  isEscrowConfigured,
} from "@/lib/dapp/tokens";
import {
  getChainId,
  getInjectedProvider,
  requestAccounts,
  switchToArcNetwork,
  type InjectedProvider,
} from "@/sdk/wallet-adapter";
import type { TransactionRecord, TxStep } from "@/types";
import { uid } from "@/lib/utils";
import { PENDING_FINALITY_MESSAGE, confirmArcTransaction, sendFundsTransaction } from "@/lib/dapp/arc-confirmation";

export const ESCROW_STATUS_LABELS = [
  "Active",
  "Submitted",
  "Released",
  "Disputed",
  "Refunded",
] as const;

export type EscrowTaskStatus = (typeof ESCROW_STATUS_LABELS)[number];

export interface OnChainEscrowTask {
  id: bigint;
  client: Address;
  agent: Address;
  token: Address;
  isNative: boolean;
  amountFormatted: string;
  symbol: "USDC" | "EURC";
  createdAt: number;
  deadline: number;
  status: EscrowTaskStatus;
  taskDetailsUri: string;
  proofUri: string;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export const ORDENFI_ESCROW_ABI = [
  {
    type: "function",
    name: "createTask",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agent", type: "address" },
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "durationSeconds", type: "uint256" },
      { name: "taskDetailsUri", type: "string" },
    ],
    outputs: [{ name: "taskId", type: "uint256" }],
  },
  {
    type: "function",
    name: "createTaskNative",
    stateMutability: "payable",
    inputs: [
      { name: "agent", type: "address" },
      { name: "durationSeconds", type: "uint256" },
      { name: "taskDetailsUri", type: "string" },
    ],
    outputs: [{ name: "taskId", type: "uint256" }],
  },
  {
    type: "function",
    name: "submitProof",
    stateMutability: "nonpayable",
    inputs: [
      { name: "taskId", type: "uint256" },
      { name: "proofUri", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "releasePayment",
    stateMutability: "nonpayable",
    inputs: [{ name: "taskId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "disputeTask",
    stateMutability: "nonpayable",
    inputs: [
      { name: "taskId", type: "uint256" },
      { name: "reasonUri", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "refundExpired",
    stateMutability: "nonpayable",
    inputs: [{ name: "taskId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "getClientTasks",
    stateMutability: "view",
    inputs: [{ name: "client", type: "address" }],
    outputs: [{ name: "", type: "uint256[]" }],
  },
  {
    type: "function",
    name: "getAgentTasks",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [{ name: "", type: "uint256[]" }],
  },
  {
    type: "function",
    name: "getTask",
    stateMutability: "view",
    inputs: [{ name: "taskId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "id", type: "uint256" },
          { name: "client", type: "address" },
          { name: "agent", type: "address" },
          { name: "token", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "createdAt", type: "uint256" },
          { name: "deadline", type: "uint256" },
          { name: "status", type: "uint8" },
          { name: "taskDetailsUri", type: "string" },
          { name: "proofUri", type: "string" },
        ],
      },
    ],
  },
] as const;

async function ensureWalletReady(
  expectedChainId: 5042 | 5042002,
  provided?: InjectedProvider,
): Promise<{ provider: InjectedProvider; account: Address }> {
  if (typeof window === "undefined") {
    throw new Error("Escrow actions must run in the browser with a connected wallet.");
  }
  const provider = provided ?? (await getInjectedProvider());
  const accounts = await requestAccounts(provider);
  const account = accounts[0] as Address | undefined;
  if (!account) throw new Error("Connect your wallet to continue.");
  if ((await getChainId(provider)) !== expectedChainId) {
    await switchToArcNetwork(provider, expectedChainId);
  }
  return { provider, account };
}

function buildTxRecord(params: {
  actionLabel: string;
  amount: string;
  symbol: "USDC" | "EURC";
  recipient?: string;
  txHash: `0x${string}`;
  chainId: 5042 | 5042002;
  steps: TxStep[];
  message: string;
  pending: boolean;
}): TransactionRecord {
  const chainName = params.chainId === 5042 ? "Arc_Mainnet" : "Arc_Testnet";
  return {
    id: uid("escrow"),
    type: "send",
    status: params.pending ? "retryable" : "success",
    retryable: params.pending,
    amount: params.amount,
    token: params.symbol,
    fromChain: chainName,
    toChain: chainName,
    recipient: params.recipient,
    txHash: params.txHash,
    explorerUrl: explorerTxUrl(params.txHash, params.chainId),
    steps: params.steps,
    createdAt: new Date().toISOString(),
    message: params.pending ? `${params.message} · ${PENDING_FINALITY_MESSAGE}` : params.message,
    executionMode: "live",
  };
}

export async function listUserEscrowTasks(
  userAddress: string,
  isMainnet: boolean,
): Promise<OnChainEscrowTask[]> {
  if (!isAddress(userAddress) || !isEscrowConfigured(isMainnet)) return [];
  const escrowAddress = getEscrowAddress(isMainnet) as Address;
  const client = arcPublicClient(isMainnet);

  const [clientIds, agentIds] = await Promise.all([
    client.readContract({
      address: escrowAddress,
      abi: ORDENFI_ESCROW_ABI,
      functionName: "getClientTasks",
      args: [userAddress as Address],
    }),
    client.readContract({
      address: escrowAddress,
      abi: ORDENFI_ESCROW_ABI,
      functionName: "getAgentTasks",
      args: [userAddress as Address],
    }),
  ]);

  const uniqueIds = Array.from(
    new Map([...clientIds, ...agentIds].map((id) => [id.toString(), id])).values(),
  ).sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));

  const eurc = getToken("EURC", isMainnet).address?.toLowerCase();
  const rawTasks = await Promise.all(
    uniqueIds.slice(0, 20).map((id) =>
      client.readContract({
        address: escrowAddress,
        abi: ORDENFI_ESCROW_ABI,
        functionName: "getTask",
        args: [id],
      }),
    ),
  );

  return rawTasks.map((t) => {
    const isNative = t.token.toLowerCase() === ZERO_ADDRESS;
    const isEurc = Boolean(eurc && t.token.toLowerCase() === eurc);
    const amountFormatted = isNative
      ? formatEther(t.amount)
      : formatUnits(t.amount, 6);
    const status = ESCROW_STATUS_LABELS[Number(t.status)] ?? "Active";
    return {
      id: t.id,
      client: t.client,
      agent: t.agent,
      token: t.token,
      isNative,
      amountFormatted,
      symbol: isEurc ? "EURC" : "USDC",
      createdAt: Number(t.createdAt),
      deadline: Number(t.deadline),
      status,
      taskDetailsUri: t.taskDetailsUri,
      proofUri: t.proofUri,
    };
  });
}

export async function createEscrowTask(params: {
  agent: string;
  amount: string;
  tokenSymbol: "USDC" | "EURC";
  durationHours: number;
  taskDetailsUri: string;
  isMainnet: boolean;
  provider?: InjectedProvider;
}): Promise<TransactionRecord> {
  const expectedChainId: 5042 | 5042002 = params.isMainnet ? 5042 : 5042002;
  if (!isEscrowConfigured(params.isMainnet)) {
    throw new Error("OrdenFiEscrow is not configured on this network.");
  }
  if (!isAddress(params.agent)) {
    throw new Error("Enter a valid agent/recipient 0x address.");
  }
  const numAmount = Number(params.amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new Error("Enter a valid escrow amount greater than 0.");
  }
  const durationSeconds = Math.max(60, Math.round(params.durationHours * 3600));
  const details = params.taskDetailsUri.trim() || "OrdenFi escrow task";

  const { provider, account } = await ensureWalletReady(expectedChainId, params.provider);
  if (params.agent.trim().toLowerCase() === account.toLowerCase()) {
    throw new Error("Agent address must differ from your connected client wallet.");
  }

  const escrowAddress = getEscrowAddress(params.isMainnet) as Address;
  const steps: TxStep[] = [];

  if (params.tokenSymbol === "USDC") {
    const value = parseEther(params.amount.trim());
    const data = encodeFunctionData({
      abi: ORDENFI_ESCROW_ABI,
      functionName: "createTaskNative",
      args: [params.agent.trim() as Address, BigInt(durationSeconds), details],
    });
    const submitted = await sendFundsTransaction(provider, {
      from: account,
      to: escrowAddress,
      value: `0x${value.toString(16)}`,
      data,
    });

    const { status, hash: txHash } = await confirmArcTransaction(submitted, params.isMainnet);
    if (status === "reverted") throw new Error("Escrow creation reverted.");
    const pending = status === "pending";
    steps.push({ name: "Create Escrow (USDC)", state: pending ? "pending" : "success", txHash });
    return buildTxRecord({
      actionLabel: "Create Escrow",
      amount: params.amount.trim(),
      symbol: "USDC",
      recipient: params.agent.trim(),
      txHash,
      chainId: expectedChainId,
      steps,
      message: `Funded ${params.amount.trim()} USDC escrow via OrdenFiEscrow.`,
      pending,
    });
  }

  // ERC-20 EURC path
  const eurc = getToken("EURC", params.isMainnet);
  if (!eurc.address) throw new Error("EURC is not configured on this network.");
  const amountUnits = parseUnits(params.amount.trim(), eurc.decimals);
  const allowance = await readAllowance(eurc.address, account, escrowAddress, params.isMainnet);
  if (allowance < amountUnits) {
    const approveHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [
        {
          from: account,
          to: eurc.address,
          data: encodeApprove(escrowAddress, amountUnits),
        },
      ],
    })) as `0x${string}`;
    const approval = await confirmArcTransaction(approveHash, params.isMainnet);
    if (approval.status === "reverted") throw new Error("EURC approval failed.");
    if (approval.status === "pending") throw new Error("Your EURC approval is still confirming. No funds moved; try again in a moment.");
    steps.push({ name: "Approve EURC", state: "success", txHash: approveHash });
  }

  const data = encodeFunctionData({
    abi: ORDENFI_ESCROW_ABI,
    functionName: "createTask",
    args: [
      params.agent.trim() as Address,
      eurc.address,
      amountUnits,
      BigInt(durationSeconds),
      details,
    ],
  });
  const submitted = await sendFundsTransaction(provider, { from: account, to: escrowAddress, data });
  const { status, hash: txHash } = await confirmArcTransaction(submitted, params.isMainnet);
  if (status === "reverted") throw new Error("Escrow creation reverted.");
  const pending = status === "pending";
  steps.push({ name: "Create Escrow (EURC)", state: pending ? "pending" : "success", txHash });
  return buildTxRecord({
    actionLabel: "Create Escrow",
    amount: params.amount.trim(),
    symbol: "EURC",
    recipient: params.agent.trim(),
    txHash,
    chainId: expectedChainId,
    steps,
    message: `Funded ${params.amount.trim()} EURC escrow via OrdenFiEscrow.`,
    pending,
  });
}

async function runEscrowTaskMutation(params: {
  task: OnChainEscrowTask;
  stepName: string;
  data: `0x${string}`;
  message: string;
  isMainnet: boolean;
  provider?: InjectedProvider;
}): Promise<TransactionRecord> {
  const expectedChainId: 5042 | 5042002 = params.isMainnet ? 5042 : 5042002;
  const escrowAddress = getEscrowAddress(params.isMainnet) as Address;
  const { provider, account } = await ensureWalletReady(expectedChainId, params.provider);

  const submitted = await sendFundsTransaction(provider, { from: account, to: escrowAddress, data: params.data });
  const { status, hash: txHash } = await confirmArcTransaction(submitted, params.isMainnet);
  if (status === "reverted") throw new Error(`${params.stepName} reverted on-chain.`);
  const pending = status === "pending";

  return buildTxRecord({
    actionLabel: params.stepName,
    amount: params.task.amountFormatted,
    symbol: params.task.symbol,
    recipient: params.task.agent,
    txHash,
    chainId: expectedChainId,
    steps: [{ name: params.stepName, state: pending ? "pending" : "success", txHash }],
    message: params.message,
    pending,
  });
}

export async function submitEscrowProof(
  task: OnChainEscrowTask,
  proofUri: string,
  isMainnet: boolean,
): Promise<TransactionRecord> {
  if (!proofUri.trim()) throw new Error("Enter a deliverable proof URL or note.");
  return runEscrowTaskMutation({
    task,
    stepName: `Submit Proof (#${task.id.toString()})`,
    data: encodeFunctionData({
      abi: ORDENFI_ESCROW_ABI,
      functionName: "submitProof",
      args: [task.id, proofUri.trim()],
    }),
    message: `Submitted completion proof for Escrow #${task.id.toString()}.`,
    isMainnet,
  });
}

export async function releaseEscrowPayment(
  task: OnChainEscrowTask,
  isMainnet: boolean,
): Promise<TransactionRecord> {
  return runEscrowTaskMutation({
    task,
    stepName: `Release Escrow (#${task.id.toString()})`,
    data: encodeFunctionData({
      abi: ORDENFI_ESCROW_ABI,
      functionName: "releasePayment",
      args: [task.id],
    }),
    message: `Released ${task.amountFormatted} ${task.symbol} from Escrow #${task.id.toString()} to ${task.agent}.`,
    isMainnet,
  });
}

export async function disputeEscrowTask(
  task: OnChainEscrowTask,
  reasonUri: string,
  isMainnet: boolean,
): Promise<TransactionRecord> {
  return runEscrowTaskMutation({
    task,
    stepName: `Dispute Escrow (#${task.id.toString()})`,
    data: encodeFunctionData({
      abi: ORDENFI_ESCROW_ABI,
      functionName: "disputeTask",
      args: [task.id, reasonUri.trim() || "Escrow dispute opened"],
    }),
    message: `Opened dispute on Escrow #${task.id.toString()}.`,
    isMainnet,
  });
}

export async function refundExpiredEscrowTask(
  task: OnChainEscrowTask,
  isMainnet: boolean,
): Promise<TransactionRecord> {
  return runEscrowTaskMutation({
    task,
    stepName: `Refund Escrow (#${task.id.toString()})`,
    data: encodeFunctionData({
      abi: ORDENFI_ESCROW_ABI,
      functionName: "refundExpired",
      args: [task.id],
    }),
    message: `Refunded expired Escrow #${task.id.toString()}.`,
    isMainnet,
  });
}
