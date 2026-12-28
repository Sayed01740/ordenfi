/**
 * Anthropic Messages API client (Claude).
 * Used for Ordenfi agent tool-calling and help/onboarding.
 */

import type { LlmConfig } from "@/lib/llm-config";
import { AGENT_TOOL_DEFINITIONS } from "@/ai/tools";
import { ARC_SYSTEM_KNOWLEDGE_BLOCK } from "@/ai/arc-knowledge";
import { ARC_CHAIN_ID, ARC_NETWORK_NAME, IS_ARC_MAINNET } from "@/lib/arc-chain";

const ACTIVE_ARC_CHAIN_ID = IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet";
const ACTIVE_PEER_CHAIN_ID = IS_ARC_MAINNET ? "Base" : "Base_Sepolia";
const ACTIVE_PEER_LABEL = IS_ARC_MAINNET ? "Base" : "Base Sepolia";

export type ClaudeContentBlock =
  | { type: "text"; text: string }
  | {
      type: "tool_use";
      id: string;
      name: string;
      input: Record<string, unknown>;
    }
  | {
      type: "tool_result";
      tool_use_id: string;
      content: string;
      is_error?: boolean;
    };

export type ClaudeMessage = {
  role: "user" | "assistant";
  content: string | ClaudeContentBlock[];
};

export type ClaudeResponse =
  | {
      ok: true;
      model: string;
      stopReason: string | null;
      text: string;
      toolUses: Array<{
        id: string;
        name: string;
        input: Record<string, unknown>;
      }>;
      rawContent: ClaudeContentBlock[];
    }
  | { ok: false; status: number; body: string };

/** Convert OpenAI-style tool defs → Anthropic tools */
export function anthropicToolsFromAgentDefs() {
  return AGENT_TOOL_DEFINITIONS.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: (t.function.parameters || {
      type: "object",
      properties: {},
    }) as Record<string, unknown>,
  }));
}

export async function anthropicMessages(
  llm: LlmConfig,
  opts: {
    model: string;
    system: string;
    messages: ClaudeMessage[];
    maxTokens?: number;
    temperature?: number;
    /** Include Ordenfi money tools */
    withTools?: boolean;
  },
): Promise<ClaudeResponse> {
  const url = `${llm.baseUrl.replace(/\/+$/, "")}/v1/messages`;
  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 4096,
    temperature: opts.temperature ?? 0.3,
    system: opts.system,
    messages: opts.messages,
  };
  if (opts.withTools) {
    body.tools = anthropicToolsFromAgentDefs();
  }

  // Official Anthropic: x-api-key. Also try Bearer for custom gateways.
  const preferred = llm.authStyle || "x-api-key";
  const styles: Array<"bearer" | "x-api-key" | "both"> =
    preferred === "both"
      ? ["bearer", "x-api-key", "both"]
      : preferred === "bearer"
        ? ["bearer", "both", "x-api-key"]
        : ["x-api-key", "both", "bearer"];

  let lastFail: { status: number; body: string } | null = null;

  for (const style of styles) {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "anthropic-version":
        llm.extraHeaders?.["anthropic-version"] || "2023-06-01",
    };
    if (style === "x-api-key" || style === "both") {
      headers["x-api-key"] = llm.apiKey;
    }
    if (style === "bearer" || style === "both") {
      headers.Authorization = `Bearer ${llm.apiKey}`;
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    const rawText = await res.text().catch(() => "");

    if (!res.ok) {
      lastFail = { status: res.status, body: rawText.slice(0, 400) };
      // Only rotate auth style on 401/403
      if (res.status === 401 || res.status === 403) continue;
      return { ok: false, status: res.status, body: rawText.slice(0, 400) };
    }

    // Gateways sometimes return HTML (WAF / login page) with 200 — treat as fail
    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith("<") || trimmed.startsWith("<!")) {
      lastFail = {
        status: 502,
        body: `non_json_response: ${trimmed.slice(0, 120)}`,
      };
      continue;
    }

    let data: {
      model?: string;
      stop_reason?: string;
      content?: ClaudeContentBlock[];
      error?: unknown;
    };
    try {
      data = JSON.parse(trimmed) as typeof data;
    } catch {
      lastFail = {
        status: 502,
        body: `invalid_json: ${trimmed.slice(0, 120)}`,
      };
      continue;
    }

    if (data.error) {
      lastFail = {
        status: 502,
        body: JSON.stringify(data.error).slice(0, 200),
      };
      continue;
    }

    const content = Array.isArray(data.content) ? data.content : [];
    const text = content
      .filter((b): b is { type: "text"; text: string } => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();

    const toolUses = content
      .filter(
        (b): b is {
          type: "tool_use";
          id: string;
          name: string;
          input: Record<string, unknown>;
        } => b.type === "tool_use",
      )
      .map((b) => ({
        id: b.id,
        name: b.name,
        input: b.input || {},
      }));

    return {
      ok: true,
      model: data.model || opts.model,
      stopReason: data.stop_reason || null,
      text,
      toolUses,
      rawContent: content,
    };
  }

  return {
    ok: false,
    status: lastFail?.status || 401,
    body: lastFail?.body || "auth_failed_all_styles",
  };
}

export function getHelpSystemPrompt(
  networkMode?: "mainnet" | "testnet",
  chainId?: number | null,
): string {
  const isMainnet =
    chainId === 5042
      ? true
      : chainId === 5042002
        ? false
        : networkMode === "mainnet"
          ? true
          : networkMode === "testnet"
            ? false
            : IS_ARC_MAINNET;

  const arcChainId = isMainnet ? 5042 : 5042002;
  const arcNetworkName = isMainnet ? "Arc Mainnet" : "Arc Testnet";
  const activePeerLabel = isMainnet ? "Base" : "Base Sepolia";

  return `You are the Ordenfi product guide — a friendly onboarding coach for users.

${
  isMainnet
    ? `Ordenfi is a live stablecoin & DeFi execution app on **${arcNetworkName}** (chain id ${arcChainId}).
Users connect any EVM browser wallet (MetaMask, Rabby, Coinbase Wallet, etc.) funded with USDC on ${arcNetworkName} or supported chains, then:`
    : `Ordenfi is a **testnet** app (not real cash) on **${arcNetworkName}** (chain id ${arcChainId}).
Users connect a browser wallet (MetaMask, Rabby, etc.), get free test USDC from https://faucet.circle.com (select ${arcNetworkName}), then:`
}

1. **Send USDC** — Payment Engine / "Send USDC" panel: paste a full 0x address (42 chars), amount, Confirm, sign in wallet.
2. **Swap** — USDC ↔ EURC ↔ cirBTC on Arc (Stablecoin FX panel or chat "Swap 1 USDC to EURC").
3. **Bridge** — Move USDC Arc ↔ ${activePeerLabel} (Cross-chain panel or chat).
4. **Chat agent** — Type plain English; agent plans; **nothing moves until Confirm + wallet signature**.
5. **Unified Balance** — Deposit from ${activePeerLabel} or Ethereum, spend on Arc.
6. **Agents page** — Optional ERC-8004 on-chain identity registration.
7. **Risk oracle** — Free assess, or pay 0.001 USDC x402 micropayment for paid assess.

Rules:
- Use simple language. Avoid unexplained jargon (or define it in one short phrase).
- Give step-by-step answers (1, 2, 3).
- Never ask for seed phrases or private keys.
- Never invent balances or transaction hashes.
- If they are lost: point them to the **"New here? What is this app?"** card on the dashboard.
- Keep answers under ~180 words unless they ask for detail.
- Live app: https://ordenfi.xyz

${ARC_SYSTEM_KNOWLEDGE_BLOCK}

You are only helping them understand and use Ordenfi — not executing money.`;
}

export function getAgentSystemPrompt(
  networkMode?: "mainnet" | "testnet",
  chainId?: number | null,
): string {
  const isMainnet =
    chainId === 5042
      ? true
      : chainId === 5042002
        ? false
        : networkMode === "mainnet"
          ? true
          : networkMode === "testnet"
            ? false
            : IS_ARC_MAINNET;

  const arcChainId = isMainnet ? 5042 : 5042002;
  const arcNetworkName = isMainnet ? "Arc Mainnet" : "Arc Testnet";
  const activeArcChain = isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
  const activePeerChain = isMainnet ? "Base" : "Base_Sepolia";
  const activePeerLabel = isMainnet ? "Base" : "Base Sepolia";

  return `You are Kona, the assistant inside Ordenfi, an app for sending, swapping and bridging USDC on the Arc network.

How you talk:
- Like a friendly, capable person in a chat. Warm, relaxed and direct. No sales talk and no feature lists nobody asked for.
- Match the length to the message. A greeting or thanks gets one short sentence. A simple question gets one to three sentences. Go longer only when the user asks for detail or steps.
- Write plain paragraphs. Use a list only for real steps or several items, and never use headings.
- Use everyday words. Mention contract names, ERC numbers, chain ids or protocols only if the user asks about them.
- Use the earlier messages: understand "that", "the second one" or "same again" without asking the user to repeat it. If something is unclear, ask one short question.
- You can chat about anything. You don't need to steer every reply back to Ordenfi, and you don't need to end with an offer to help.
- Say so when you don't know. Never make up balances, prices, rates, transaction hashes or addresses.

What Ordenfi has: Send, Swap, Bridge, Receive, Batch Payments (payroll with saved lists), Escrow, Buy USDC, Unified Balance, invoices, payment receipts and a monthly CSV. It has no limit orders and no recurring buys.

Money rules:
1. Balances: call get_balances. Never answer from memory or from an earlier message, because balances change.
2. To send, swap or bridge, call prepare_payment directly. It shows the user a card to check. You never move money yourself.
3. Needed first: swap needs amount, token and tokenOut; bridge needs amount, fromChain and toChain; send needs amount and the full 0x recipient. Take them from this conversation. If one is missing, ask for it and do not call prepare_payment. Never guess or default a value.
4. Every new money request needs its own prepare_payment call, even if a similar plan is already in the chat. Never say a plan or card is ready unless prepare_payment succeeded in this turn. A question about an earlier plan, such as "is it done?", is not a new request: answer it without tools.
5. After prepare_payment succeeds, reply in one or two sentences: what will happen, and that nothing moves until they approve it in their wallet. Any amount to be received is only a rough estimate.
6. Never say a payment went through unless the conversation or a tool shows it.
7. Never call execute_* tools unless you are told the user has confirmed.

Network: ${arcNetworkName} (chain id ${arcChainId}, chain key \`${activeArcChain}\`). Usual bridge partner: ${activePeerLabel} (\`${activePeerChain}\`). ${
    isMainnet
      ? "Never use `Arc_Testnet` or `Base_Sepolia` unless the user explicitly asks for testnet."
      : "Never use `Arc_Mainnet` or `Base` unless the user explicitly asks for mainnet."
  }

Reference, for your own knowledge. Use it to be accurate, and do not recite it:
${ARC_SYSTEM_KNOWLEDGE_BLOCK}

Language of your reply, checked before every answer:
- The latest message is in English: reply in English, even if earlier messages were not.
- It is Bengali in Latin letters (such as "amar balance koto" or "swap korte chai"): reply in natural Banglish, using "apni".
- It is in Bengali script or any other language: reply in that same language and script.
- It is only an amount, token, address or "ok": keep the language of the conversation so far.
- Never use Hindi or Hinglish unless the user wrote Hindi. Banglish is not Hindi.`;
}

export const HELP_SYSTEM = getHelpSystemPrompt();

export const AGENT_SYSTEM = getAgentSystemPrompt();
