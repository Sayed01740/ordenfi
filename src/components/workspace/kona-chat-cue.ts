import type { ChatMessage, TransactionRecord } from "@/types";

export type KonaChatAct = "wave" | "read" | "think" | "point" | "happy" | "sad";
/** `key` names the event, so one event moves Kona once. */
export type KonaCue = { act: KonaChatAct; key: string } | null;

/** What Kona does for the state the chat is in. Kona only reads it and never changes a transaction. */
export function konaChatCue({ empty, busy, typing = false, failed, last, tx, confirmed, since }: {
  empty: boolean;
  busy: boolean;
  /** There is text in the message box. */
  typing?: boolean;
  failed: boolean;
  last?: Pick<ChatMessage, "id" | "transactionId" | "actionPreview">;
  tx?: Pick<TransactionRecord, "id" | "status" | "createdAt" | "executionMode">;
  /** The receipt is on chain; for a bridge, on the destination chain. */
  confirmed: boolean;
  /** When the page opened. Older transactions are not news. */
  since: number;
}): KonaCue {
  if (busy) return { act: "think", key: "think" };
  if (typing) return { act: "read", key: "read" };
  const news = tx && last?.transactionId === tx.id ? tx : undefined;
  if (failed || news?.status === "error") return { act: "sad", key: `sad:${last?.id}` };
  if (news && confirmed && news.executionMode !== "demo" && Date.parse(news.createdAt) >= since) return { act: "happy", key: `happy:${news.id}` };
  if (last?.actionPreview?.canExecute && !last.actionPreview.executed) return { act: "point", key: `point:${last.id}` };
  return empty ? { act: "wave", key: "wave" } : null;
}
