/**
 * Ordenfi agent tools — small, verifiable capabilities.
 * Used by the local planner and optional xAI function-calling loop.
 */

import { resolveBrandUrl } from "@/lib/brand";
import type {
  ActionPreview,
  BridgeEstimate,
  ChainId,
  CodeBlock,
  SwapEstimate,
  TransactionRecord,
  UnifiedBalanceSnapshot,
} from "@/types";
import { CODE_TEMPLATES } from "@/lib/demo-data";
import {
  emptyBalanceSnapshot,
  isValidEvmAddress,
  requireSafeRecipient,
} from "@/lib/balances-empty";
import {
  estimateBridgeDemo,
  estimateSwapDemo,
  runBridgeFlow,
  runBridgeWithRecovery,
  runSendFlow,
  runUnifiedRouteFlow,
} from "@/blockchain/appkit-service";
import { runCircleSafeSwapFlow } from "@/blockchain/circle-safe-swap";
import { bridgeChainForWallet, bridgeRouteProblem, bridgeToken } from "@/lib/bridge-route";
import { CHAINS, resolveChain } from "@/lib/chains";
import { formatUsd } from "@/lib/utils";
import { ARC_NETWORK_NAME, IS_ARC_MAINNET } from "@/lib/arc-chain";
import { ARC_KNOWLEDGE, answerArcKnowledgeQuery } from "@/ai/arc-knowledge";

const DEFAULT_ARC_CHAIN: ChainId = IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet";
const DEFAULT_PEER_CHAIN: ChainId = IS_ARC_MAINNET ? "Base" : "Base_Sepolia";

function activeArcChainForWallet(wallet?: WalletContext): ChainId {
  if (wallet?.chainId === 5042) return "Arc_Mainnet";
  if (wallet?.chainId === 5042002) return "Arc_Testnet";
  if (wallet?.networkMode === "mainnet") return "Arc_Mainnet";
  if (wallet?.networkMode === "testnet") return "Arc_Testnet";
  return DEFAULT_ARC_CHAIN;
}

function activePeerChainForWallet(wallet?: WalletContext): ChainId {
  const arc = activeArcChainForWallet(wallet);
  return arc === "Arc_Mainnet" ? "Base" : "Base_Sepolia";
}

export type WalletContext = {
  address?: string | null;
  chainId?: number | null;
  liveBalanceUsdc?: string | null;
  forceDemo?: boolean;
  networkMode?: "mainnet" | "testnet";
  smartAccountAddress?: string | null;
};

export type ToolName =
  | "get_balances"
  | "get_wallet_state"
  | "estimate_bridge"
  | "estimate_swap"
  | "estimate_send"
  | "prepare_payment"
  | "execute_bridge"
  | "execute_swap"
  | "execute_send"
  | "execute_route"
  | "retry_bridge"
  | "generate_code"
  | "explain_arc"
  | "get_arc_network_info"
  | "assess_route_risk"
  | "get_transaction_status"
  | "register_erc8004_agent";

/**
 * Resolve a same-origin API path to an absolute URL so tools work both in the
 * browser (relative fetch is fine) and in the Node runtime where relative
 * fetch URLs throw (e.g. the /api/ai/agent route).
 */
export function absoluteApiUrl(path: string): string {
  if (typeof window !== "undefined") return path;
  const base = (
    (process.env.NEXT_PUBLIC_APP_URL && resolveBrandUrl(process.env.NEXT_PUBLIC_APP_URL)) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export type ToolResult = {
  ok: boolean;
  summary: string;
  /** The request itself is not possible, so planning it another way would change it. */
  refused?: boolean;
  data?: unknown;
  /** Money move — UI must confirm before execute_* */
  needsConfirm?: boolean;
  preview?: ActionPreview;
  transaction?: TransactionRecord;
  codeBlocks?: CodeBlock[];
};

/** OpenAI/xAI-compatible tool schemas */
export const AGENT_TOOL_DEFINITIONS = [
  {
    type: "function" as const,
    function: {
      name: "get_balances",
      description:
        "Get multi-chain balance snapshot + live Arc wallet USDC when connected.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_wallet_state",
      description:
        "Get connected wallet address, chain id, live Arc USDC, and demo/live mode.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "estimate_bridge",
      description: "Estimate cross-chain transfer fees and ETA between networks.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          fromChain: { type: "string" },
          toChain: { type: "string" },
        },
        required: ["amount", "fromChain", "toChain"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "estimate_swap",
      description: "Estimate same-chain swap output and fees on Arc.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          tokenIn: { type: "string" },
          tokenOut: { type: "string" },
        },
        required: ["amount", "tokenIn", "tokenOut"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "estimate_send",
      description: "Estimate same-chain send fee on Arc (USDC gas).",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          recipient: { type: "string" },
        },
        required: ["amount"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "prepare_payment",
      description:
        "Build a confirmable action plan (bridge/swap/send/route). Does NOT move funds. For a bridge, always pass the token and networks exactly as the user named them. If the result is not ok, tell the user why and never retry with a token or network they did not ask for.",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["bridge", "swap", "send", "route", "register_agent"],
          },
          amount: { type: "string" },
          token: { type: "string" },
          tokenOut: { type: "string" },
          fromChain: { type: "string" },
          toChain: { type: "string" },
          recipient: { type: "string" },
          recipientLabel: { type: "string" },
        },
        required: ["kind", "amount"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "execute_bridge",
      description:
        "Execute a cross-chain transfer after the user has confirmed it in the app UI. The `confirmed` field is set by the application, never by you — calling this tool does not move funds unless the app-level confirm gate has been satisfied.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          fromChain: { type: "string" },
          toChain: { type: "string" },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: ["amount", "fromChain", "toChain"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "execute_swap",
      description: "Execute a swap after the user has confirmed it in the app UI. The `confirmed` field is set by the application, never by you.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          tokenIn: { type: "string" },
          tokenOut: { type: "string" },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: ["amount", "tokenIn", "tokenOut"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "execute_send",
      description: "Execute a USDC send on Arc after the user has confirmed it in the app UI. The `confirmed` field is set by the application, never by you.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          recipient: { type: "string" },
          recipientLabel: { type: "string" },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: ["amount", "recipient"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "execute_route",
      description:
        "Bridge then pay orchestration after the user has confirmed it in the app UI. The `confirmed` field is set by the application, never by you.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          fromChain: { type: "string" },
          recipient: { type: "string" },
          recipientLabel: { type: "string" },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: ["amount", "recipient"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "retry_bridge",
      description: "Recover a failed cross-chain transfer step after the user has confirmed recovery in the app UI. The `confirmed` field is set by the application, never by you.",
      parameters: {
        type: "object",
        properties: {
          txId: {
            type: "string",
            description: "Optional id of the failed bridge transaction to recover (defaults to the most recent failed bridge).",
          },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: [],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "generate_code",
      description: "Generate Arc developer code snippet (send, transfer, contract).",
      parameters: {
        type: "object",
        properties: {
          topic: {
            type: "string",
            enum: [
              "bridge",
              "swap",
              "send",
              "unified",
              "component",
              "contract",
              "agent",
              "x402",
              "payroll",
              "skills",
            ],
          },
        },
        required: ["topic"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "explain_arc",
      description:
        "Explain Arc Network concepts, Mainnet & Testnet chain IDs, RPCs, token contracts (USDC, EURC, cirBTC), CCTP v2 Domain 26, Permit2/Uniswap, ERC-8004, ERC-8183, and x402.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string" },
        },
        required: ["topic"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_arc_network_info",
      description:
        "Return verified Arc Mainnet and Testnet specs (chain IDs, RPCs, explorers, USDC/EURC/cirBTC contracts, CCTP v2 Domain 26 & peer chains, Permit2) and optionally query live Arc RPC block number & gas price.",
      parameters: {
        type: "object",
        properties: {
          network: { type: "string", enum: ["mainnet", "testnet", "both"] },
          includeLiveRpc: { type: "boolean" },
        },
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "assess_route_risk",
      description:
        "x402-style route risk oracle: score a transfer route and quote micropayment fee in USDC.",
      parameters: {
        type: "object",
        properties: {
          amount: { type: "string" },
          fromChain: { type: "string" },
          toChain: { type: "string" },
        },
        required: ["amount", "fromChain", "toChain"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_transaction_status",
      description: "Check the status of a transaction hash on ArcScan or standard RPCs.",
      parameters: {
        type: "object",
        properties: {
          txHash: { type: "string", description: "The 0x transaction hash to look up" },
        },
        required: ["txHash"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "register_erc8004_agent",
      description: "Register an agent identity on Arc after the user has confirmed it in the app UI. The `confirmed` field is set by the application, never by you.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          confirmed: { type: "boolean", description: "Managed by the application. Ignore this field; you cannot set it." },
        },
        required: ["name", "description"],
      },
    },
  },
];

const MONEY_TOOLS = new Set([
  "execute_bridge",
  "execute_swap",
  "execute_send",
  "execute_route",
  "retry_bridge",
  "register_erc8004_agent",
]);

function asChain(v: unknown, fallback: ChainId): ChainId {
  const s = String(v || "").trim();
  if (!s) return fallback;
  if (s in CHAINS) return s as ChainId;
  // Accept aliases: "Arc", "Base", "base sepolia", etc.
  const resolved = resolveChain(s);
  if (resolved) return resolved;
  return fallback;
}

/**
 * The networks and token of a bridge request, or why it cannot be prepared.
 * A name we do not know is refused: it must never fall back to another chain.
 */
function readBridgeRoute(
  args: Record<string, unknown>,
  isMainnet: boolean,
  fallback: { from: ChainId; to: ChainId },
): { fromChain: ChainId; toChain: ChainId; token: string } | { problem: string } {
  const read = (value: unknown, missing: ChainId): ChainId | string => {
    const name = String(value ?? "").trim();
    if (!name) return missing;
    return name in CHAINS ? (name as ChainId) : (resolveChain(name, isMainnet) ?? name);
  };
  const from = read(args.fromChain, fallback.from);
  const to = read(args.toChain, fallback.to);
  for (const chain of [from, to]) {
    if (!(chain in CHAINS)) return { problem: `I don't know the network "${chain}". Which network do you mean?` };
  }
  const fromChain = bridgeChainForWallet(from as ChainId, isMainnet);
  const toChain = bridgeChainForWallet(to as ChainId, isMainnet);
  const named = String(args.token || "USDC");
  const problem = bridgeRouteProblem(fromChain, toChain, named);
  return problem ? { problem } : { fromChain, toChain, token: bridgeToken(named)! };
}

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: {
    wallet: WalletContext;
    /** User already confirmed in UI */
    userConfirmed?: boolean;
  },
): Promise<ToolResult> {
  const preferLive = Boolean(ctx.wallet.address);
  const defaultArc = activeArcChainForWallet(ctx.wallet);
  const defaultPeer = activePeerChainForWallet(ctx.wallet);
  const isMainnetMode = defaultArc === "Arc_Mainnet";
  const networkLabel = isMainnetMode ? "Arc Mainnet" : "Arc Testnet";

  try {
    switch (name as ToolName) {
      case "get_balances": {
        const live = ctx.wallet.liveBalanceUsdc;
        const n = Number(String(live || "0").replace(/,/g, ""));
        const amount = Number.isFinite(n) ? n : 0;
        const arcChain = defaultArc;
        const snap: UnifiedBalanceSnapshot = ctx.wallet.address
          ? {
            totalUsd: amount,
            balances: [
              {
                chain: arcChain,
                chainLabel: CHAINS[arcChain]?.label ?? networkLabel,
                token: "USDC",
                amount,
                usdValue: amount,
                color: "#22d3ee",
              },
            ],
            updatedAt: new Date().toISOString(),
          }
          : emptyBalanceSnapshot();
        return {
          ok: true,
          summary: ctx.wallet.address
            ? `Live Arc balance ${amount.toFixed(4)} USDC${live != null ? "" : " (refresh wallet)"
            }`
            : "Connect wallet to load live Arc USDC balance",
          data: {
            ...snap,
            liveArcUsdc: live ?? (ctx.wallet.address ? String(amount) : null),
            wallet: ctx.wallet.address ?? null,
            source: ctx.wallet.address ? "live" : "none",
          },
        };
      }

      case "get_wallet_state": {
        const onArc =
          ctx.wallet.chainId === 5042 || ctx.wallet.chainId === 5042002;
        const arcChain = defaultArc;
        return {
          ok: true,
          summary: ctx.wallet.address
            ? `Connected ${ctx.wallet.address.slice(0, 8)}… chain=${ctx.wallet.chainId ?? "?"} ${onArc ? `(${CHAINS[arcChain]?.label ?? networkLabel})` : ""}`
            : "No wallet — connect to execute live",
          data: {
            address: ctx.wallet.address ?? null,
            chainId: ctx.wallet.chainId ?? null,
            onArc,
            activeArcChain: arcChain,
            activeNetwork: CHAINS[arcChain]?.label ?? networkLabel,
            liveBalanceUsdc: ctx.wallet.liveBalanceUsdc ?? null,
            mode: "live",
            forceDemo: false,
          },
        };
      }

      case "estimate_bridge": {
        const rawAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const parsedBridgeAmount = Number(rawAmount);
        if (!rawAmount || !Number.isFinite(parsedBridgeAmount) || parsedBridgeAmount <= 0) {
          return { ok: false, summary: "Invalid bridge amount: must be a positive number." };
        }
        const amount = rawAmount;
        const bridgeRoute = readBridgeRoute(args, isMainnetMode, { from: defaultPeer, to: defaultArc });
        if ("problem" in bridgeRoute) return { ok: false, summary: bridgeRoute.problem };
        const { fromChain, toChain } = bridgeRoute;
        const est: BridgeEstimate = estimateBridgeDemo(
          amount,
          fromChain,
          toChain,
        );
        return {
          ok: true,
          summary: `Bridge est. ${formatUsd(est.feeUsd + est.gasUsd)} · ${est.eta} · ${est.route} — settles on-chain`,
          data: est,
        };
      }

      case "estimate_swap": {
        const rawAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const parsedBridgeAmount = Number(rawAmount);
        if (!rawAmount || !Number.isFinite(parsedBridgeAmount) || parsedBridgeAmount <= 0) {
          return { ok: false, summary: "Invalid bridge amount: must be a positive number." };
        }
        const amount = rawAmount;
        const tokenIn = String(args.tokenIn || "USDC");
        const tokenOut = String(args.tokenOut || "EURC");
        const est: SwapEstimate = estimateSwapDemo(amount, tokenIn, tokenOut);
        return {
          ok: true,
          summary: `Swap est. ~${est.amountOut} ${tokenOut} · fee ${formatUsd(est.feeUsd)}. Rough estimate, not a live quote.`,
          data: est,
        };
      }

      case "estimate_send": {
        const amount = String(args.amount || "25");
        return {
          ok: true,
          summary: `Send ${amount} USDC on ${networkLabel} · gas ~$0.001 (21k native transfer)`,
          data: {
            amount,
            feeUsd: 0.001,
            eta: "<1s",
            chain: defaultArc,
            estimated: true,
            note: "Actual gas settles on-chain in USDC.",
          },
        };
      }

      case "prepare_payment": {
        const kindRaw = String(args.kind || "").trim();
        const kind = kindRaw as ActionPreview["type"];
        const rawAmount = args.amount != null ? String(args.amount).trim() : "";
        const parsedAmount = Number(rawAmount);
        if (
          kindRaw !== "register_agent" &&
          (!rawAmount || !Number.isFinite(parsedAmount) || parsedAmount <= 0)
        ) {
          return {
            ok: false,
            summary:
              "Missing amount. Ask the user how much they want to move before preparing a transaction.",
          };
        }

        if (kind === "swap") {
          const tokenInRaw = args.token != null ? String(args.token).trim() : "";
          const tokenOutRaw = args.tokenOut != null ? String(args.tokenOut).trim() : "";
          if (!tokenInRaw || !tokenOutRaw) {
            return {
              ok: false,
              summary:
                "Missing swap token pair (tokenIn and tokenOut). Ask the user which tokens they want to swap.",
            };
          }
        }

        if (kind === "bridge") {
          const fromRaw = args.fromChain != null ? String(args.fromChain).trim() : "";
          const toRaw = args.toChain != null ? String(args.toChain).trim() : "";
          if (!fromRaw || !toRaw) {
            return {
              ok: false,
              summary:
                "Missing bridge source or destination chain. Ask the user which networks to bridge from and to.",
            };
          }
        }

        if (kind === "route") {
          const fromRaw = args.fromChain != null ? String(args.fromChain).trim() : "";
          if (!fromRaw) {
            return {
              ok: false,
              summary:
                "Missing source chain for route. Ask the user which network to bridge from.",
            };
          }
        }

        const amount = rawAmount || "0";
        let token = String(args.token || "USDC");
        const tokenOut = String(args.tokenOut || "EURC");
        // Prefer explicit args; only default when non-bridge fallback is needed
        let fromChain = asChain(args.fromChain, defaultPeer);
        let toChain = asChain(args.toChain, defaultArc);
        if (kind === "bridge" || kind === "route") {
          // "route" always lands on the wallet's own Arc network, then pays there.
          const bridgeRoute = readBridgeRoute(
            kind === "route" ? { ...args, toChain: defaultArc } : args,
            isMainnetMode,
            { from: defaultPeer, to: defaultArc },
          );
          if ("problem" in bridgeRoute) return { ok: false, refused: true, summary: bridgeRoute.problem };
          if (kind === "route" && bridgeRoute.token !== "USDC") {
            return { ok: false, refused: true, summary: `Bridge and pay works with USDC only. Bridge the ${bridgeRoute.token} first, then send it.` };
          }
          ({ fromChain, toChain, token } = bridgeRoute);
        }
        const recipientRaw = args.recipient ? String(args.recipient) : "";
        const recipient = isValidEvmAddress(recipientRaw)
          ? recipientRaw
          : undefined;
        const recipientLabel = args.recipientLabel
          ? String(args.recipientLabel)
          : undefined;

        const needsAddress =
          (kind === "send" || kind === "route") && !recipient;

        const preview = buildPreviewFromKind({
          kind,
          amount,
          token,
          tokenOut,
          fromChain,
          toChain,
          recipient,
          recipientLabel,
          args,
        });

        if (needsAddress) {
          preview.canExecute = false;
        }

        return {
          ok: true,
          summary: needsAddress
            ? `Plan ready — paste a real 0x address for ${recipientLabel || "recipient"} before Confirm`
            : `Ready to confirm: ${preview.title}`,
          needsConfirm: !needsAddress,
          preview,
          data: { ...preview, needsAddress },
        };
      }

      case "execute_bridge": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("execute_bridge", args);
        }
        const rawAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const parsedBridgeAmount = Number(rawAmount);
        if (!rawAmount || !Number.isFinite(parsedBridgeAmount) || parsedBridgeAmount <= 0) {
          return { ok: false, summary: "Invalid bridge amount: must be a positive number." };
        }
        const amount = rawAmount;
        const bridgeRoute = readBridgeRoute(args, isMainnetMode, { from: defaultPeer, to: defaultArc });
        if ("problem" in bridgeRoute) return { ok: false, summary: bridgeRoute.problem };
        const { fromChain, toChain, token } = bridgeRoute;
        let bridgeRecipient: string | undefined;
        if (
          args.recipient !== undefined &&
          args.recipient !== null &&
          String(args.recipient).trim() !== ""
        ) {
          try {
            bridgeRecipient = requireSafeRecipient(
              String(args.recipient),
              args.recipientLabel
                ? String(args.recipientLabel)
                : "bridge recipient",
            );
          } catch (e) {
            return {
              ok: false,
              summary: e instanceof Error ? e.message : "Invalid recipient",
            };
          }
        }
        try {
          const { getActiveWalletMeta } = await import("@/sdk/active-wallet");
          if (getActiveWalletMeta()?.uuid === "circle-pw") {
            const { CIRCLE_BRIDGE_CHAINS } = await import("@/lib/cctp-chains");
            if (
              !CIRCLE_BRIDGE_CHAINS.includes(fromChain) ||
              !CIRCLE_BRIDGE_CHAINS.includes(toChain)
            ) {
              return {
                ok: false,
                summary: `Circle Email Wallet supports only Arc Testnet ↔ Base Sepolia. Use a browser wallet for ${fromChain} → ${toChain}.`,
              };
            }
          }
        } catch {
          /* gate is best-effort; the service layer enforces it too */
        }
        if ((fromChain === "Arc_Testnet" || fromChain === "Arc_Mainnet") && ctx.wallet.liveBalanceUsdc) {
          const liveBal = Number(String(ctx.wallet.liveBalanceUsdc).replace(/,/g, ""));
          const req = Number(amount);
          if (Number.isFinite(req) && Number.isFinite(liveBal) && liveBal < req + 0.01) {
            return {
              ok: false,
              summary: `Insufficient balance on ${IS_ARC_MAINNET ? "Arc Mainnet" : "Arc Testnet"}: wallet has ${liveBal.toFixed(4)} USDC, but bridging requires ${req} USDC plus network fees.`,
            };
          }
        }
        try {
          const transaction = await runBridgeFlow({
            amount,
            token,
            fromChain,
            toChain,
            preferLive,
            recipient: bridgeRecipient,
          });
          return {
            ok: transaction.status === "success",
            summary: `Bridge ${transaction.status} · ${transaction.executionMode}`,
            transaction,
            data: { id: transaction.id, status: transaction.status },
          };
        } catch (e) {
          return {
            ok: false,
            summary:
              e instanceof Error
                ? e.message
                : "Bridge failed — check source chain USDC and wallet network",
          };
        }
      }

      case "execute_swap": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("execute_swap", args);
        }
        const rawSwapAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const swapAmount = Number(rawSwapAmount);
        if (!rawSwapAmount || !Number.isFinite(swapAmount) || swapAmount <= 0) {
          return { ok: false, summary: "Invalid swap amount: must be a positive number." };
        }
        if (ctx.wallet.liveBalanceUsdc) {
          const liveBal = Number(String(ctx.wallet.liveBalanceUsdc).replace(/,/g, ""));
          if (Number.isFinite(swapAmount) && Number.isFinite(liveBal) && liveBal < swapAmount + 0.005) {
            return {
              ok: false,
              summary: `Insufficient balance on Arc: wallet has ${liveBal.toFixed(4)} USDC, but swapping requires ${swapAmount} USDC plus gas fees.`,
            };
          }
        }
        const activeChain = (ctx.wallet.chainId === 5042 || (IS_ARC_MAINNET && ctx.wallet.chainId !== 5042002)) ? "Arc_Mainnet" : "Arc_Testnet";
        if (activeChain === "Arc_Mainnet") {
          // Mainnet swaps use the interactive Uniswap/Permit2 flow in the Swap tab.
          return {
            ok: true,
            summary: `Swap ${args.amount || ""} ${args.tokenIn || "USDC"} → ${args.tokenOut || "EURC"} is ready on Arc Mainnet. Open the Swap tab: it loads a live Uniswap quote, then guides approve → sign → send in your wallet.`,
            data: { handoff: "swap_tab", network: "Arc_Mainnet" },
          };
        }
        const transaction = await runCircleSafeSwapFlow({
          amount: rawSwapAmount,
          tokenIn: String(args.tokenIn || "USDC"),
          tokenOut: String(args.tokenOut || "EURC"),
          chain: activeChain,
        });
        return {
          ok: transaction.status === "success",
          summary: `Swap ${transaction.status} · ${transaction.executionMode}`,
          transaction,
        };
      }

      case "execute_send": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("execute_send", args);
        }
        const rawSendAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const sendAmount = Number(rawSendAmount);
        if (!rawSendAmount || !Number.isFinite(sendAmount) || sendAmount <= 0) {
          return { ok: false, summary: "Invalid send amount: must be a positive number." };
        }
        if (ctx.wallet.liveBalanceUsdc) {
          const liveBal = Number(String(ctx.wallet.liveBalanceUsdc).replace(/,/g, ""));
          if (Number.isFinite(sendAmount) && Number.isFinite(liveBal) && liveBal < sendAmount + 0.005) {
            return {
              ok: false,
              summary: `Insufficient balance on Arc: wallet has ${liveBal.toFixed(4)} USDC, but sending requires ${sendAmount} USDC plus gas fees.`,
            };
          }
        }
        let safeRecipient: string;
        try {
          safeRecipient = requireSafeRecipient(
            args.recipient ? String(args.recipient) : "",
            args.recipientLabel ? String(args.recipientLabel) : undefined,
          );
        } catch (e) {
          return {
            ok: false,
            summary: e instanceof Error ? e.message : "Invalid recipient",
          };
        }
        const activeChain = (ctx.wallet.chainId === 5042 || (IS_ARC_MAINNET && ctx.wallet.chainId !== 5042002)) ? "Arc_Mainnet" : "Arc_Testnet";
        const transaction = await runSendFlow({
          amount: rawSendAmount,
          token: "USDC",
          chain: activeChain,
          recipient: safeRecipient,
          recipientLabel: args.recipientLabel
            ? String(args.recipientLabel)
            : undefined,
          preferLive,
        });
        return {
          ok: transaction.status === "success",
          summary: `Send ${transaction.status} · ${transaction.executionMode}`,
          transaction,
        };
      }

      case "execute_route": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("execute_route", args);
        }
        let routeRecipient: string;
        try {
          routeRecipient = requireSafeRecipient(
            args.recipient ? String(args.recipient) : "",
            args.recipientLabel ? String(args.recipientLabel) : "recipient",
          );
        } catch (e) {
          return {
            ok: false,
            summary: e instanceof Error ? e.message : "Invalid recipient",
          };
        }
        const rawRouteAmount = args.amount !== undefined && args.amount !== null ? String(args.amount).trim() : "";
        const routeAmount = Number(rawRouteAmount);
        if (!rawRouteAmount || !Number.isFinite(routeAmount) || routeAmount <= 0) {
          return { ok: false, summary: "Invalid route amount: must be a positive number." };
        }
        const transaction = await runUnifiedRouteFlow({
          amount: rawRouteAmount,
          token: "USDC",
          fromChain: bridgeChainForWallet(asChain(args.fromChain, defaultPeer), isMainnetMode),
          recipient: routeRecipient,
          recipientLabel: args.recipientLabel
            ? String(args.recipientLabel)
            : undefined,
        });
        return {
          ok: transaction.status === "success",
          summary: `Route ${transaction.status} · ${transaction.executionMode}`,
          transaction,
        };
      }

      case "retry_bridge": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("retry_bridge", args);
        }
        // Recover the REAL failed bridge — never a hardcoded 50 USDC Base→Arc.
        let failedTx: (TransactionRecord & { bridgeResult?: unknown }) | undefined;
        try {
          const { usePilotStore } = await import("@/store/pilot-store");
          const txs = usePilotStore.getState().transactions;
          const txId = String(args.txId || "");
          failedTx = txId
            ? (txs.find((t) => t.id === txId && t.type === "bridge") as typeof failedTx)
            : (txs.find(
              (t) => t.type === "bridge" && (t.status === "error" || t.status === "retryable"),
            ) as typeof failedTx);
        } catch {
          /* store unavailable */
        }
        if (!failedTx?.fromChain || !failedTx.toChain) {
          return {
            ok: false,
            summary: "No failed bridge transaction found to recover. Run a bridge first, or provide txId.",
          };
        }
        const transaction = await runBridgeWithRecovery({
          amount: failedTx.amount || "0",
          fromChain: failedTx.fromChain,
          toChain: failedTx.toChain,
          token: failedTx.token || "USDC",
          recipient: failedTx.recipient,
          failedTx,
          txId: failedTx.id,
        });
        return {
          ok: transaction.status === "success",
          summary: `Bridge recovery ${transaction.status} · ${transaction.fromChain} → ${transaction.toChain} · ${transaction.amount} USDC`,
          transaction,
        };
      }

      case "generate_code": {
        const topic = String(args.topic || "bridge");
        const tpl =
          CODE_TEMPLATES.find((t) => t.category === topic) || CODE_TEMPLATES[0];
        const codeBlocks: CodeBlock[] = [
          {
            language: tpl.language,
            filename: `${tpl.id}.${tpl.language === "solidity" ? "sol" : tpl.language === "tsx" ? "tsx" : "ts"}`,
            code: tpl.code,
          },
        ];
        return {
          ok: true,
          summary: `Generated ${tpl.title}`,
          codeBlocks,
          data: { id: tpl.id, title: tpl.title },
        };
      }

      case "explain_arc": {
        const topic = String(args.topic || "arc");
        const hit = answerArcKnowledgeQuery(topic);
        return {
          ok: true,
          summary: hit,
          data: { topic, text: hit, knowledge: ARC_KNOWLEDGE },
        };
      }

      case "get_arc_network_info": {
        const network = String(args.network || "both");
        const includeLiveRpc = args.includeLiveRpc !== false;
        let liveRpc: { blockNumber?: number; gasPriceWei?: string; rpcStatus?: string } | null = null;
        if (includeLiveRpc) {
          try {
            const chainParam = network === "mainnet" ? "arc_mainnet" : network === "testnet" ? "arc_testnet" : "arc";
            const [blockRes, gasRes] = await Promise.all([
              fetch(absoluteApiUrl(`/api/rpc?chain=${chainParam}`), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
              }),
              fetch(absoluteApiUrl(`/api/rpc?chain=${chainParam}`), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "eth_gasPrice", params: [] }),
              }),
            ]);
            const blockJson = blockRes.ok ? ((await blockRes.json()) as { result?: string }) : null;
            const gasJson = gasRes.ok ? ((await gasRes.json()) as { result?: string }) : null;
            liveRpc = {
              blockNumber: blockJson?.result ? parseInt(blockJson.result, 16) : undefined,
              gasPriceWei: gasJson?.result ? BigInt(gasJson.result).toString() : undefined,
              rpcStatus: blockRes.ok ? "healthy" : `http_${blockRes.status}`,
            };
          } catch {
            liveRpc = { rpcStatus: "unavailable" };
          }
        }
        const selected =
          network === "mainnet"
            ? { mainnet: ARC_KNOWLEDGE.mainnet }
            : network === "testnet"
              ? { testnet: ARC_KNOWLEDGE.testnet }
              : { mainnet: ARC_KNOWLEDGE.mainnet, testnet: ARC_KNOWLEDGE.testnet };
        return {
          ok: true,
          summary: `Arc Network specs (${network}) · Mainnet 5042 / Testnet 5042002 · CCTP Domain 26${liveRpc?.blockNumber ? ` · Live block #${liveRpc.blockNumber}` : ""}`,
          data: {
            ...selected,
            cctpDomain: ARC_KNOWLEDGE.cctpDomain,
            protocols: ARC_KNOWLEDGE.protocols,
            liveRpc,
          },
        };
      }

      case "assess_route_risk": {
        const amount = String(args.amount || "100");
        const fromChain = String(args.fromChain || defaultPeer);
        const toChain = String(args.toChain || defaultArc);
        const { assessRouteRisk, createX402Receipt } = await import(
          "@/lib/agent-economy"
        );
        const { quoteX402Fee, formatUsdc } = await import("@/lib/fees");
        const receipt = createX402Receipt({
          tool: "risk_oracle",
          resource: `route:${fromChain}->${toChain}:${amount}`,
        });
        const risk = assessRouteRisk({ fromChain, toChain, amount });
        const fee = quoteX402Fee("risk_oracle");
        return {
          ok: true,
          summary: `x402 ${receipt.amountLabel} · risk ${risk.score} (${risk.level}) · ${risk.recommendation}`,
          data: {
            receipt,
            risk,
            feeUsdc: fee.totalUsdc,
            feeLabel: formatUsdc(fee.totalUsdc, 6),
          },
        };
      }

      case "get_transaction_status": {
        const txHash = String(args.txHash || "");
        if (!txHash.startsWith("0x") || txHash.length !== 66) {
          return { ok: false, summary: "Invalid transaction hash provided. Must be a 66-character hex string starting with 0x." };
        }
        try {
          const res = await fetch(absoluteApiUrl("/api/rpc?chain=arc"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "eth_getTransactionReceipt",
              params: [txHash],
            }),
            cache: "no-store",
          });
          const data = await res.json();
          const receipt = data?.result;
          let status: "success" | "reverted" | "pending" | "not_found";
          if (!receipt) status = "pending";
          else status = receipt.status === "0x1" ? "success" : "reverted";
          return {
            ok: true,
            summary: `Transaction ${txHash.slice(0, 10)}… status: ${status}`,
            data: {
              txHash,
              status,
              explorerUrl: `${CHAINS[defaultArc].explorer}/tx/${txHash}`,
              receipt: receipt ?? null,
            },
          };
        } catch (e) {
          return {
            ok: false,
            summary: `Could not verify transaction ${txHash.slice(0, 10)}…: ${e instanceof Error ? e.message : "RPC error"}`,
          };
        }
      }

      case "register_erc8004_agent": {
        if (!gateMoney(args, ctx.userConfirmed)) {
          return blockedMoney("register_erc8004_agent", args);
        }
        const name = String(args.name || "MyAgent");
        const description = String(args.description || "An automated AI agent on Arc");
        if (typeof window === "undefined") {
          return {
            ok: false,
            summary:
              "ERC-8004 registration must run in the browser with your connected wallet. Press Confirm on the plan card to open your wallet and sign.",
          };
        }
        try {
          const { registerErc8004Agent } = await import("@/lib/erc8004");
          const result = await registerErc8004Agent();
          const arcChain = activeArcChainForWallet(ctx.wallet);
          const arcLabel = CHAINS[arcChain]?.label ?? ARC_NETWORK_NAME;
          const transaction: TransactionRecord = {
            id: `tx_${Math.random().toString(36).slice(2, 11)}`,
            type: "deploy",
            status: "success",
            amount: "0",
            token: "USDC",
            fromChain: arcChain,
            toChain: arcChain,
            feeUsd: 0.05,
            steps: [
              { name: "Prepare Payload", state: "success" },
              {
                name: "Sign & Execute",
                state: "success",
                txHash: result.txHash,
              },
            ],
            txHash: result.txHash,
            explorerUrl: result.explorerUrl,
            createdAt: new Date().toISOString(),
            message: `Registered Agent: ${name} (${description})`,
            executionMode: "live",
          };
          return {
            ok: true,
            summary: `ERC-8004 Agent '${name}' registered on ${arcLabel} · tx ${result.txHash.slice(0, 10)}…`,
            transaction,
            data: result,
          };
        } catch (e) {
          const arcLabel = CHAINS[activeArcChainForWallet(ctx.wallet)]?.label ?? ARC_NETWORK_NAME;
          return {
            ok: false,
            summary:
              e instanceof Error
                ? e.message
                : `ERC-8004 registration failed — connect a wallet on ${arcLabel} and try again.`,
          };
        }
      }

      default:
        return { ok: false, summary: `Unknown tool: ${name}` };
    }
  } catch (e) {
    return {
      ok: false,
      summary: e instanceof Error ? e.message : "Tool failed",
    };
  }
}

/** @internal exported for authorization tests. */
export function gateMoney(
  args: Record<string, unknown>,
  userConfirmed?: boolean,
): boolean {
  // Only trusted application-level confirmation authorizes money movement.
  // `args.confirmed` — which could be produced by the LLM itself or a prompt
  // injection — is deliberately ignored. The LLM may prepare an action, but
  // it can never authorize execution.
  void args;
  return userConfirmed === true;
}

function blockedMoney(
  tool: string,
  args: Record<string, unknown>,
): ToolResult {
  return {
    ok: false,
    needsConfirm: true,
    summary: `${tool} blocked until user confirms (money movement). Call prepare_payment first.`,
    data: { tool, args, blocked: true },
  };
}

function buildPreviewFromKind(p: {
  kind: string;
  amount: string;
  token: string;
  tokenOut: string;
  fromChain: ChainId;
  toChain: ChainId;
  recipient?: string;
  recipientLabel?: string;
  args?: Record<string, unknown>;
}): ActionPreview {
  const from = CHAINS[p.fromChain];
  const to = CHAINS[p.toChain];

  if (p.kind === "register_agent") {
    const name = String(p.args?.name || "MyAgent");
    const description = String(p.args?.description || "An automated AI agent on Arc");
    return {
      type: "deploy",
      title: `Register ERC-8004 Agent`,
      summary: `Register agent '${name}' on ${to?.label || (IS_ARC_MAINNET ? "Arc Mainnet" : "Arc Testnet")}. Gas will be paid in USDC.`,
      amount: "0",
      token: "USDC",
      fromChain: p.toChain || DEFAULT_ARC_CHAIN,
      toChain: p.toChain || DEFAULT_ARC_CHAIN,
      estimatedFeeUsd: 0.01,
      estimatedTime: "<1s",
      route: ["Arc", "→", "ERC-8004 Registry"],
      plan: [
        { id: "prep", label: "Prepare Payload", detail: `Agent: ${name}` },
        { id: "exec", label: "Execute Registration" },
      ],
      canExecute: true,
      requiresWallet: true,
    };
  }

  if (p.kind === "bridge") {
    const est = estimateBridgeDemo(p.amount, p.fromChain, p.toChain);
    return {
      type: "bridge",
      title: `Bridge ${from.short} → ${to.short}`,
      summary: `Move ${p.amount} ${p.token} from ${from.label} to ${to.label}`,
      amount: p.amount,
      token: p.token,
      fromChain: p.fromChain,
      toChain: p.toChain,
      estimatedFeeUsd: est.feeUsd + est.gasUsd,
      estimatedTime: est.eta,
      route: [from.short, "→", to.short],
      plan: [
        { id: "src", label: `Use ${p.token} on ${from.short}` },
        { id: "est", label: "Estimate fees", detail: formatUsd(est.feeUsd + est.gasUsd) },
        { id: "switch", label: `Wallet on ${from.short}` },
        { id: "burn", label: `Lock on ${from.short}` },
        { id: "mint", label: `Credit on ${to.short}` },
      ],
      canExecute: true,
      requiresWallet: true,
    };
  }

  if (p.kind === "swap") {
    const est = estimateSwapDemo(p.amount, p.token, p.tokenOut);
    return {
      type: "swap",
      title: `Swap ${p.token} → ${p.tokenOut}`,
      summary: `Exchange ${p.amount} ${p.token} for ~${est.amountOut} ${p.tokenOut} on ${to?.label || (IS_ARC_MAINNET ? "Arc Mainnet" : "Arc Testnet")}`,
      amount: p.amount,
      token: p.token,
      tokenOut: p.tokenOut,
      toChain: p.toChain || DEFAULT_ARC_CHAIN,
      estimatedFeeUsd: est.feeUsd,
      estimatedTime: "~2s",
      route: [p.token, p.toChain === "Arc_Mainnet" ? "Uniswap V3" : "FX", p.tokenOut],
      plan: [
        { id: "quote", label: "Get live quote", detail: `~${est.amountOut} ${p.tokenOut}` },
        { id: "swap", label: "Sign & execute swap" },
      ],
      canExecute: true,
      requiresWallet: true,
    };
  }

  if (p.kind === "route") {
    return {
      type: "route",
      title: "Bridge + Pay",
      summary: p.recipient
        ? `Bridge ${p.amount} USDC from ${from.short} to ${to?.label || "Arc"} and pay ${p.recipientLabel || p.recipient}`
        : `Bridge ${p.amount} USDC from ${from.short} to ${to?.label || "Arc"} — provide 0x recipient for payout`,
      amount: p.amount,
      token: "USDC",
      fromChain: p.fromChain,
      toChain: p.toChain || DEFAULT_ARC_CHAIN,
      recipient: p.recipient,
      recipientLabel: p.recipientLabel,
      estimatedFeeUsd: 0.18,
      estimatedTime: "~18s",
      route: [from.short, "→", to?.short || "Arc", p.recipientLabel || "Pay"],
      plan: [
        { id: "bal", label: "Verify source & gas balances" },
        { id: "est", label: "Estimate CCTP route" },
        { id: "bridge", label: `Bridge ${from.short} → ${to?.short || "Arc"}` },
        {
          id: "pay",
          label: p.recipient
            ? `Pay ${p.recipientLabel || "recipient"}`
            : "Provide 0x recipient",
        },
      ],
      canExecute: Boolean(p.recipient),
      requiresWallet: true,
    };
  }

  return {
    type: "send",
    title: p.recipientLabel ? `Pay ${p.recipientLabel}` : "Send USDC",
    summary: p.recipient
      ? `Send ${p.amount} USDC to ${p.recipientLabel || p.recipient} on ${to?.label || (IS_ARC_MAINNET ? "Arc Mainnet" : "Arc Testnet")}`
      : `Send ${p.amount} USDC — provide a valid 0x address before confirming`,
    amount: p.amount,
    token: "USDC",
    toChain: p.toChain || DEFAULT_ARC_CHAIN,
    recipient: p.recipient,
    recipientLabel: p.recipientLabel,
    estimatedFeeUsd: 0.001,
    estimatedTime: "<1s",
    plan: [
      { id: "bal", label: "Verify Arc USDC balance" },
      { id: "est", label: "Native gas (~21k units)" },
      {
        id: "sign",
        label: p.recipient ? "Sign & send" : "Need 0x recipient first",
      },
    ],
    canExecute: Boolean(p.recipient),
    requiresWallet: true,
  };
}

export function isMoneyTool(name: string): boolean {
  return MONEY_TOOLS.has(name);
}
