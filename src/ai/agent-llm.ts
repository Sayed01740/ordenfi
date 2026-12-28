/**
 * Optional LLM tool-calling loop (Claude / BazaarLink / xAI).
 * Falls back to local agent-loop when no key or on failure.
 */

import {
  AGENT_TOOL_DEFINITIONS,
  executeTool,
  isMoneyTool,
  type ToolResult,
  type WalletContext,
} from "@/ai/tools";
import { runAgentLoop, assertToolMatchesConfirmedPreview, type AgentEvent, type AgentRunResult } from "@/ai/agent-loop";
import { parseIntent } from "@/ai/intent";
import type { ActionPreview, ChatMessage, CodeBlock, TransactionRecord } from "@/types";
import {
  listLlmConfigs,
  resolveLlmConfig,
  type LlmConfig,
} from "@/lib/llm-config";
import {
  getAgentSystemPrompt,
  anthropicMessages,
  type ClaudeMessage,
} from "@/lib/claude-client";
import { ARC_CHAIN_ID, ARC_NETWORK_NAME, IS_ARC_MAINNET } from "@/lib/arc-chain";
import { uid } from "@/lib/utils";
import { isRecipientFromUser, normalizeTurns, type ChatTurn } from "@/ai/chat-history";
import { readChatReply, REPLY_CUT_SHORT, withBackup } from "@/ai/chat-stream";
import { toolLabel } from "@/ai/status-labels";

/** Ask a second time when the model has not started answering by then. */
const BACKUP_AFTER_MS = 3_000;

type ChatMsg = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
};

/** Status codes where trying another model may help */
function shouldTryNextModel(status: number): boolean {
  return (
    status === 402 ||
    status === 403 ||
    status === 404 ||
    status === 410 ||
    status === 429 ||
    status === 503
  );
}

async function chatCompletionsOpenAi(
  llm: LlmConfig,
  model: string,
  messages: ChatMsg[],
  opts?: { withTools?: boolean; timeoutMs?: number; signal?: AbortSignal; onText?: (text: string) => void },
): Promise<
  | { ok: true; message: ChatMsg & { tool_calls?: ChatMsg["tool_calls"] } }
  | { ok: false; status: number; body: string }
> {
  const withTools = opts?.withTools !== false;
  const timeoutMs = opts?.timeoutMs ?? 45_000;
  // The backup goes to another model: it has its own rate limit and its own queue.
  const backupModel = llm.modelFallbacks.find((m) => m !== model) ?? model;
  const body: Record<string, unknown> = {
    temperature: 0.3,
    messages,
    stream: true,
  };
  if (withTools) {
    body.tools = AGENT_TOOL_DEFINITIONS;
    body.tool_choice = "auto";
  }

  const request = async (onText: (text: string) => void, attempt: AbortSignal, index: 0 | 1): Promise<
    { ok: true; message: ChatMsg } | { ok: false; status: number; body: string }
  > => {
    try {
      const res = await fetch(llm.chatCompletionsUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${llm.apiKey}`,
          "Content-Type": "application/json",
          ...(llm.extraHeaders || {}),
        },
        body: JSON.stringify({ ...body, model: index ? backupModel : model }),
        signal: AbortSignal.any([
          attempt,
          AbortSignal.timeout(timeoutMs),
          ...(opts?.signal ? [opts.signal] : []),
        ]),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        return { ok: false, status: res.status, body: errBody.slice(0, 300) };
      }
      const message = await readChatReply(res, onText);
      return message ? { ok: true, message } : { ok: false, status: 502, body: "empty_choice" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "fetch_failed";
      return { ok: false, status: 504, body: msg.slice(0, 200) };
    }
  };
  const result = await withBackup(request, (text) => opts?.onText?.(text), BACKUP_AFTER_MS);
  if (result.ok || result.body !== REPLY_CUT_SHORT || opts?.signal?.aborted) return result;
  // Keep showing the unfinished text while the whole reply is fetched again.
  return request(() => {}, new AbortController().signal, 1);
}

async function runAnthropicAgentLoop(input: {
  message: string;
  execute?: boolean;
  wallet?: WalletContext;
  onEvent?: (e: AgentEvent) => void;
  history?: ChatTurn[];
  signal?: AbortSignal;
  llm: LlmConfig;
}): Promise<AgentRunResult | null> {
  const { llm } = input;
  const wallet = input.wallet || {};
  const execute = Boolean(input.execute);
  const onEvent = input.onEvent;
  const toolTrace: AgentRunResult["toolTrace"] = [];
  let transaction: TransactionRecord | undefined;
  let codeBlocks: CodeBlock[] | undefined;
  let preview: ActionPreview | undefined;

  const walletNote = `Wallet context: ${JSON.stringify({
    address: wallet.address ?? null,
    chainId: wallet.chainId ?? null,
    liveBalanceUsdc: wallet.liveBalanceUsdc ?? null,
    activeNetwork: ARC_NETWORK_NAME,
    activeArcChainId: ARC_CHAIN_ID,
    defaultArcChain: IS_ARC_MAINNET ? "Arc_Mainnet" : "Arc_Testnet",
    defaultPeerChain: IS_ARC_MAINNET ? "Base" : "Base_Sepolia",
    userConfirmedExecute: execute,
  })}`;

  const userText = execute
    ? `${input.message}\n\n[USER CONFIRMED EXECUTE — you may set confirmed=true on execute_* tools]\n${walletNote}`
    : `${input.message}\n\n[DO NOT execute money tools yet — plan or answer only]\n${walletNote}`;

  const messages: ClaudeMessage[] = normalizeTurns([...(execute ? [] : input.history || []), { role: "user", content: userText }]);

  let activeModel = llm.model;
  const models = llm.modelFallbacks?.length
    ? llm.modelFallbacks
    : [llm.model];

  try {
    for (let round = 0; round < 6; round++) {
      onEvent?.({
        type: "status",
        message: "Thinking…",
      });

      let lastErr = "";
      let response: Awaited<ReturnType<typeof anthropicMessages>> | null = null;

      const tryModels =
        round === 0
          ? models
          : [activeModel, ...models.filter((m) => m !== activeModel)];

      for (const model of tryModels) {
        const result = await anthropicMessages(llm, {
          model,
          system: getAgentSystemPrompt(wallet.networkMode, wallet.chainId),
          messages,
          withTools: true,
          temperature: 0.3,
          maxTokens: 4096,
        });
        if (result.ok) {
          activeModel = model;
          response = result;
          break;
        }
        lastErr = `${result.status} ${result.body}`;
        console.warn(
          `[agent-llm] anthropic model=${model}`,
          result.status,
          result.body,
        );
        if (result.status === 401) return null;
        if (!shouldTryNextModel(result.status) && round > 0) break;
        onEvent?.({
          type: "status",
          message: "Still thinking…",
        });
      }

      if (!response || !response.ok) {
        console.warn("[agent-llm] anthropic all models failed", lastErr);
        return null;
      }

      if (!response.toolUses.length) {
        const text = response.text || "Done.";
        const message: ChatMessage = {
          id: uid("msg"),
          role: "assistant",
          content: text,
          createdAt: new Date().toISOString(),
          actionPreview: preview,
          codeBlocks,
          transactionId: transaction?.id,
        };
        onEvent?.({
          type: "message",
          content: text,
          actionPreview: preview,
          codeBlocks,
        });
        if (transaction) {
          onEvent?.({ type: "transaction", transaction });
        }
        onEvent?.({ type: "done", message, transaction });
        return { message, transaction, toolTrace };
      }

      // Assistant turn with tool_use blocks
      messages.push({
        role: "assistant",
        content: response.rawContent,
      });

      const toolResults: ClaudeMessage["content"] = [];

      for (const call of response.toolUses) {
        const name = call.name;
        const args: Record<string, unknown> = { ...call.input };

        // Authorization comes ONLY from the trusted application layer
        // (userConfirmed=execute). The LLM can never set confirmed itself.
        if (execute && isMoneyTool(name)) {
          const check = assertToolMatchesConfirmedPreview(name, args, (input as { confirmedPreview?: Record<string, unknown> }).confirmedPreview, Boolean(transaction));
          if (!check.ok) {
            onEvent?.({ type: "tool", name, summary: check.reason, ok: false });
            (toolResults as Array<Record<string, unknown>>).push({
              type: "tool_result",
              tool_use_id: call.id,
              content: JSON.stringify({ ok: false, summary: check.reason }),
            });
            continue;
          }
        }

        onEvent?.({ type: "status", message: `${toolLabel(name)}…` });
        const result: ToolResult =
          name === "prepare_payment" && !isRecipientFromUser(args.recipient, input.message, input.history, wallet.address)
            ? { ok: false, summary: "The user has not given this recipient address. Ask them for the full 0x address." }
            : await executeTool(name, args, { wallet, userConfirmed: execute });

        toolTrace.push({ name, summary: result.summary, ok: result.ok });
        onEvent?.({
          type: "tool",
          name,
          summary: result.summary,
          ok: result.ok,
        });

        if (result.preview) {
          preview = result.preview;
          onEvent?.({ type: "confirm", preview: result.preview });
        }
        if (result.transaction) {
          transaction = result.transaction;
          onEvent?.({ type: "transaction", transaction: result.transaction });
        }
        if (result.codeBlocks) codeBlocks = result.codeBlocks;

        (toolResults as Array<Record<string, unknown>>).push({
          type: "tool_result",
          tool_use_id: call.id,
          content: JSON.stringify({
            ok: result.ok,
            summary: result.summary,
            needsConfirm: result.needsConfirm,
            data: result.data,
            hasTransaction: Boolean(result.transaction),
            hasCode: Boolean(result.codeBlocks?.length),
          }),
          is_error: !result.ok,
        });
      }

      messages.push({ role: "user", content: toolResults });
    }

    const message: ChatMessage = {
      id: uid("msg"),
      role: "assistant",
      content: preview
        ? "Your plan is ready. Check it below."
        : "I got stuck on that one. Could you say it a different way?",
      createdAt: new Date().toISOString(),
      actionPreview: preview,
      codeBlocks,
      transactionId: transaction?.id,
    };
    onEvent?.({ type: "done", message, transaction });
    return { message, transaction, toolTrace };
  } catch (e) {
    console.warn("[agent-llm] anthropic failed", e);
    return null;
  }
}

async function runOpenAiCompatAgentLoop(input: {
  message: string;
  execute?: boolean;
  wallet?: WalletContext;
  onEvent?: (e: AgentEvent) => void;
  history?: ChatTurn[];
  signal?: AbortSignal;
  llm: LlmConfig;
}): Promise<AgentRunResult | null> {
  const { llm } = input;
  const wallet = input.wallet || {};
  const execute = Boolean(input.execute);
  const onEvent = input.onEvent;
  const toolTrace: AgentRunResult["toolTrace"] = [];
  let transaction: TransactionRecord | undefined;
  let codeBlocks: CodeBlock[] | undefined;
  let preview: ActionPreview | undefined;

  const isMainnet =
    wallet.chainId === 5042
      ? true
      : wallet.chainId === 5042002
        ? false
        : wallet.networkMode === "mainnet"
          ? true
          : wallet.networkMode === "testnet"
            ? false
            : IS_ARC_MAINNET;
  const arcChainId = isMainnet ? 5042 : 5042002;
  const arcNetworkName = isMainnet ? "Arc Mainnet" : "Arc Testnet";
  const activeArcChain = isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
  const activePeerChain = isMainnet ? "Base" : "Base_Sepolia";

  const walletNote = `Wallet context: ${JSON.stringify({
    address: wallet.address ?? null,
    chainId: wallet.chainId ?? null,
    liveBalanceUsdc: wallet.liveBalanceUsdc ?? null,
    networkMode: wallet.networkMode ?? (isMainnet ? "mainnet" : "testnet"),
    activeNetwork: arcNetworkName,
    activeArcChainId: arcChainId,
    defaultArcChain: activeArcChain,
    defaultPeerChain: activePeerChain,
    forceDemo: wallet.forceDemo ?? false,
    userConfirmedExecute: execute,
  })}`;

  const messages: ChatMsg[] = [
    {
      role: "system",
      content: [
        getAgentSystemPrompt(wallet.networkMode, wallet.chainId),
        execute
          ? "The user confirmed this action: you may set confirmed=true on execute_* tools."
          : "Do not call execute_* tools in this turn: only answer or prepare a plan.",
        walletNote,
      ].join("\n\n"),
    },
    ...normalizeTurns([
      ...(execute ? [] : input.history || []),
      { role: "user", content: input.message },
    ]),
  ];

  let activeModel = llm.model;
  // Prefer primary model only — long fallback chains hang on slow gateways
  const models = [llm.model];

  try {
    for (let round = 0; round < 6; round++) {
      onEvent?.({
        type: "status",
        message: "Thinking…",
      });

      let choice: (ChatMsg & { tool_calls?: ChatMsg["tool_calls"] }) | null =
        null;
      let lastErr = "";

      for (const model of models) {
        // Try with tools first; if gateway hangs/fails, retry without tools
        let result = await chatCompletionsOpenAi(llm, model, messages, {
          withTools: true,
          timeoutMs: 40_000,
          signal: input.signal,
          onText: (content) => onEvent?.({ type: "partial", content }),
        });
        if (input.signal?.aborted) return null;
        if (!result.ok && (result.status === 504 || result.status >= 500)) {
          onEvent?.({
            type: "status",
            message: "Still thinking…",
          });
          result = await chatCompletionsOpenAi(llm, model, messages, {
            withTools: false,
            timeoutMs: 40_000,
            signal: input.signal,
            onText: (content) => onEvent?.({ type: "partial", content }),
          });
        }
        if (result.ok) {
          activeModel = model;
          choice = result.message;
          break;
        }
        lastErr = `${result.status} ${result.body}`;
        console.warn(
          `[agent-llm] ${llm.provider} model=${model} error`,
          result.status,
          result.body,
        );
        if (result.status === 401) return null;
        if (!shouldTryNextModel(result.status) && result.status !== 504) {
          break;
        }
        onEvent?.({
          type: "status",
          message: "Still thinking…",
        });
      }

      if (!choice) {
        console.warn("[agent-llm] all models failed", lastErr);
        return null;
      }

      const toolCalls = choice.tool_calls as ChatMsg["tool_calls"];

      if (!toolCalls?.length) {
        const text =
          typeof choice.content === "string" && choice.content.trim()
            ? choice.content
            : "Done.";

        const message: ChatMessage = {
          id: uid("msg"),
          role: "assistant",
          content: text,
          createdAt: new Date().toISOString(),
          actionPreview: preview,
          codeBlocks,
          transactionId: transaction?.id,
        };

        onEvent?.({
          type: "message",
          content: text,
          actionPreview: preview,
          codeBlocks,
        });
        if (transaction) {
          onEvent?.({ type: "transaction", transaction });
        }
        onEvent?.({ type: "done", message, transaction });

        return { message, transaction, toolTrace };
      }

      messages.push({
        role: "assistant",
        content: choice.content ?? null,
        tool_calls: toolCalls,
      });

      for (const call of toolCalls) {
        const name = call.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          args = {};
        }

        // Authorization comes ONLY from the trusted application layer
        // (userConfirmed=execute). The LLM can never set confirmed itself.
        if (execute && isMoneyTool(name)) {
          const check = assertToolMatchesConfirmedPreview(name, args, (input as { confirmedPreview?: Record<string, unknown> }).confirmedPreview, Boolean(transaction));
          if (!check.ok) {
            onEvent?.({ type: "tool", name, summary: check.reason, ok: false });
            messages.push({
              role: "tool",
              tool_call_id: call.id,
              name,
              content: JSON.stringify({ ok: false, summary: check.reason }),
            });
            continue;
          }
        }

        onEvent?.({ type: "status", message: `${toolLabel(name)}…` });
        const result: ToolResult =
          name === "prepare_payment" && !isRecipientFromUser(args.recipient, input.message, input.history, wallet.address)
            ? { ok: false, summary: "The user has not given this recipient address. Ask them for the full 0x address." }
            : await executeTool(name, args, { wallet, userConfirmed: execute });

        toolTrace.push({ name, summary: result.summary, ok: result.ok });
        onEvent?.({
          type: "tool",
          name,
          summary: result.summary,
          ok: result.ok,
        });

        if (result.preview) {
          preview = result.preview;
          onEvent?.({ type: "confirm", preview: result.preview });
        }
        if (result.transaction) {
          transaction = result.transaction;
          onEvent?.({ type: "transaction", transaction: result.transaction });
        }
        if (result.codeBlocks) codeBlocks = result.codeBlocks;

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name,
          content: JSON.stringify({
            ok: result.ok,
            summary: result.summary,
            needsConfirm: result.needsConfirm,
            data: result.data,
            hasTransaction: Boolean(result.transaction),
            hasCode: Boolean(result.codeBlocks?.length),
          }),
        });
      }
    }

    const message: ChatMessage = {
      id: uid("msg"),
      role: "assistant",
      content: preview
        ? "Your plan is ready. Check it below."
        : "I got stuck on that one. Could you say it a different way?",
      createdAt: new Date().toISOString(),
      actionPreview: preview,
      codeBlocks,
      transactionId: transaction?.id,
    };
    onEvent?.({ type: "done", message, transaction });
    return { message, transaction, toolTrace };
  } catch (e) {
    console.warn("[agent-llm] openai-compat failed", e);
    return null;
  }
}

export async function runLlmAgentLoop(input: {
  message: string;
  execute?: boolean;
  confirmedPreview?: Record<string, unknown>;
  wallet?: WalletContext;
  onEvent?: (e: AgentEvent) => void;
  history?: ChatTurn[];
  signal?: AbortSignal;
}): Promise<AgentRunResult | null> {
  const providers = listLlmConfigs();
  if (!providers.length) return null;

  // Try HCNSEC / OpenAI-compat first, then Anthropic Messages, then others
  for (const llm of providers) {
    const usesMessagesApi = llm.provider === "anthropic";

    const result = usesMessagesApi
      ? await runAnthropicAgentLoop({ ...input, llm })
      : await runOpenAiCompatAgentLoop({ ...input, llm });

    if (result) return result;
    if (input.signal?.aborted) return null;

    console.warn(
      `[agent-llm] provider ${llm.provider} failed — trying next if available`,
    );
  }

  return null;
}

const MONEY_INTENTS = new Set(["swap", "send", "bridge", "route", "register_agent"]);

function isMoneyCommand(message: string): boolean {
  try {
    return MONEY_INTENTS.has(parseIntent(message).type);
  } catch {
    return /\b(swap|bridge|send|pay|transfer|convert|register)\b/i.test(message);
  }
}

/**
 * Prefer LLM for natural language.
 * Money commands ALWAYS get a Confirm card (actionPreview).
 */
export async function runSmartAgent(input: {
  message: string;
  execute?: boolean;
  confirmedPreview?: Record<string, unknown>;
  wallet?: WalletContext;
  onEvent?: (e: AgentEvent) => void;
  history?: ChatTurn[];
  signal?: AbortSignal;
}): Promise<AgentRunResult> {
  const money = !input.execute && isMoneyCommand(input.message);

  if (money) {
    input.onEvent?.({
      type: "status",
      message: "Preparing your plan…",
    });
    const local = await runAgentLoop(input);
    if (local.refused) return local;

    if (local.message.actionPreview) {
      try {
        const llm = await runLlmAgentLoop({
          ...input,
          message: `${input.message}\n\n[Internal: a confirm card was already built for ${ARC_NETWORK_NAME} (chain ${ARC_CHAIN_ID}). Write a short helpful plan summary for the user. Never refer to Arc Testnet when active network is ${ARC_NETWORK_NAME}. Do not invent tx hashes. Mention they must press Confirm & open wallet to sign.]`,
        });
        if (llm?.message?.content) {
          const content = llm.message.content.trim();
          const message = {
            ...local.message,
            content:
              content ||
              local.message.content ||
              "Plan ready. Press **Confirm & open wallet** to sign.",
            actionPreview: local.message.actionPreview,
            toolTrace: [
              ...(local.toolTrace || []),
              ...(llm.toolTrace || []),
            ],
          };
          input.onEvent?.({
            type: "message",
            content: message.content,
            actionPreview: message.actionPreview,
          });
          input.onEvent?.({
            type: "confirm",
            preview: message.actionPreview!,
          });
          input.onEvent?.({
            type: "done",
            message,
            transaction: local.transaction,
          });
          return {
            message,
            transaction: local.transaction,
            toolTrace: message.toolTrace || local.toolTrace,
          };
        }
      } catch {
        /* keep local */
      }
      return local;
    }

    const llm = await runLlmAgentLoop(input);
    if (llm?.message.actionPreview) return llm;
    return local;
  }

  // Chat / help / balances: HCNSEC / Claude first
  const llm = await runLlmAgentLoop(input);
  if (llm) {
    if (!llm.message.actionPreview && isMoneyCommand(input.message)) {
      input.onEvent?.({
        type: "status",
        message: "Adding confirm card…",
      });
      const local = await runAgentLoop(input);
      if (local.message.actionPreview) {
        return {
          message: {
            ...llm.message,
            actionPreview: local.message.actionPreview,
            content:
              llm.message.content ||
              local.message.content ||
              "Plan ready. Confirm to open wallet.",
          },
          transaction: local.transaction,
          toolTrace: [
            ...(llm.toolTrace || []),
            ...(local.toolTrace || []),
          ],
        };
      }
    }
    return llm;
  }

  const local = await runAgentLoop(input);
  // The built-in agent only knows a few commands; don't blame the user's wording for our outage.
  if (local.message.intent === "unknown" && listLlmConfigs().length) {
    local.message = {
      ...local.message,
      content: "Sorry, I can't answer that right now. Please send it again in a minute. Balances, swaps and sends still work.",
    };
  }
  return local;
}
