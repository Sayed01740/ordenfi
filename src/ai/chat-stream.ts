/** Reads OpenAI-compatible chat replies, streamed or not. */

export type StreamedToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
export type StreamedMessage = {
  role: "assistant";
  content: string | null;
  tool_calls?: StreamedToolCall[];
};
type ToolCallDelta = {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
  [key: string]: unknown;
};

function addToolCall(calls: StreamedToolCall[], delta: ToolCallDelta) {
  const { index, function: fn, ...rest } = delta;
  const sameId = delta.id ? calls.find((c) => c.id === delta.id) : undefined;
  // Some gateways send several complete calls that all carry index 0, so a new id starts a new call.
  const call = sameId ?? (delta.id ? undefined : calls[index ?? calls.length - 1]);
  if (call) {
    call.function.name ||= fn?.name || "";
    call.function.arguments += fn?.arguments || "";
    return;
  }
  // Extra fields (such as Gemini's thought signature) must be sent back unchanged.
  calls.push({
    ...rest,
    id: delta.id || `call_${calls.length}`,
    type: "function",
    function: { name: fn?.name || "", arguments: fn?.arguments || "" },
  });
}

/** The connection closed before the model said it was finished. */
export const REPLY_CUT_SHORT = "reply_cut_short";

/** `onText` gets all the text so far each time more arrives. Null means an empty reply. */
export async function readChatReply(
  res: Response,
  onText?: (textSoFar: string) => void,
): Promise<StreamedMessage | null> {
  if (!res.body || (res.headers.get("content-type") || "").includes("application/json")) {
    const data = await res.json();
    const message = data?.choices?.[0]?.message as StreamedMessage | undefined;
    if (message?.content && !message.tool_calls?.length) onText?.(message.content);
    return message ?? null;
  }

  const calls: StreamedToolCall[] = [];
  let text = "";
  let buffer = "";
  let finished = false;
  const readLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const raw = line.slice(5).trim();
    if (raw === "[DONE]") {
      finished = true;
      return;
    }
    if (!raw) return;
    let chunk;
    try {
      chunk = JSON.parse(raw);
    } catch {
      return;
    }
    if (chunk?.error) throw new Error(String(chunk.error.message || "stream_error").slice(0, 200));
    if (chunk?.choices?.[0]?.finish_reason) finished = true;
    const delta = chunk?.choices?.[0]?.delta;
    for (const call of delta?.tool_calls ?? []) addToolCall(calls, call);
    if (typeof delta?.content === "string" && delta.content) {
      text += delta.content;
      onText?.(text);
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? "" : lines.pop() || "";
    lines.forEach(readLine);
    if (done) break;
  }
  if (!finished) throw new Error(REPLY_CUT_SHORT);
  if (!text && !calls.length) return null;
  return { role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) };
}

/**
 * Reply times vary a lot between similar requests. If the first attempt fails, or
 * nothing has arrived after `delayMs`, start a second one and keep whichever answers first.
 */
export function withBackup<T extends { ok: boolean }>(
  run: (onText: (text: string) => void, signal: AbortSignal, attempt: 0 | 1) => Promise<T>,
  onText: (text: string) => void,
  delayMs: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const attempts: AbortController[] = [];
    let winner: AbortController | null = null;
    let pending = 0;
    const win = (attempt: AbortController) => {
      winner = attempt;
      clearTimeout(timer);
      for (const other of attempts) if (other !== attempt) other.abort();
    };
    const settle = (attempt: AbortController, finish: () => void, failed: boolean) => {
      pending--;
      if (!winner && failed && attempts.length === 1) {
        clearTimeout(timer);
        launch();
      } else if (winner === attempt || (!winner && !pending)) {
        clearTimeout(timer);
        finish();
      }
    };
    const launch = () => {
      const attempt = new AbortController();
      const index = attempts.push(attempt) === 1 ? 0 : 1;
      pending++;
      run((text) => {
        if (!winner) win(attempt);
        if (winner === attempt) onText(text);
      }, attempt.signal, index).then(
        (result) => {
          if (!winner && result.ok) win(attempt);
          settle(attempt, () => resolve(result), !result.ok);
        },
        (error) => settle(attempt, () => reject(error), true),
      );
    };
    const timer = setTimeout(launch, delayMs);
    launch();
  });
}
