import type { ChatMessage } from "@/types";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export const HISTORY_MAX_TURNS = 12;
export const HISTORY_MAX_CHARS = 1500;
const HISTORY_MAX_BYTES = 8 * 1024;

/** The latest turns that fit, oldest first. Long replies are shortened, not dropped. */
export function toChatHistory(messages: Pick<ChatMessage, "role" | "content">[]): ChatTurn[] {
  const encoder = new TextEncoder();
  const turns: ChatTurn[] = [];
  let bytes = 0;
  for (const message of messages.slice(-HISTORY_MAX_TURNS).reverse()) {
    const content = message.content?.trim().slice(0, HISTORY_MAX_CHARS);
    if (!content || (message.role !== "user" && message.role !== "assistant")) continue;
    bytes += encoder.encode(content).length;
    if (bytes > HISTORY_MAX_BYTES) break;
    turns.unshift({ role: message.role, content });
  }
  return normalizeTurns(turns);
}

/** Models expect the first turn to be the user's and the roles to alternate. */
export function normalizeTurns(turns: ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const turn of turns) {
    const last = out[out.length - 1];
    if (!last && turn.role !== "user") continue;
    if (last?.role === turn.role) last.content += `\n\n${turn.content}`;
    else out.push({ ...turn });
  }
  return out;
}

/**
 * A recipient must be an address the user typed (or their own wallet). Without
 * this the model could copy a token or contract address out of the conversation.
 */
export function isRecipientFromUser(
  recipient: unknown,
  message: string,
  history: ChatTurn[] = [],
  ownAddress?: string | null,
): boolean {
  const address = typeof recipient === "string" ? recipient.trim().toLowerCase() : "";
  if (!address) return true;
  if (ownAddress && address === ownAddress.toLowerCase()) return true;
  return [message, ...history.filter((t) => t.role === "user").map((t) => t.content)]
    .some((text) => text.toLowerCase().includes(address));
}
