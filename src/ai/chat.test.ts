import { describe, expect, it } from "vitest";
import { isRecipientFromUser, toChatHistory, HISTORY_MAX_TURNS } from "@/ai/chat-history";
import { readChatReply, REPLY_CUT_SHORT, withBackup } from "@/ai/chat-stream";

const sse = (...chunks: unknown[]) =>
  new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n", {
    headers: { "content-type": "text/event-stream" },
  });
const delta = (d: unknown) => ({ choices: [{ delta: d }] });

describe("chat history", () => {
  it("keeps the latest turns, starts with the user and alternates roles", () => {
    const history = toChatHistory([
      { role: "assistant", content: "welcome" },
      { role: "user", content: "a" },
      { role: "user", content: "b" },
      { role: "assistant", content: "c" },
    ]);
    expect(history).toEqual([{ role: "user", content: "a\n\nb" }, { role: "assistant", content: "c" }]);
  });

  it("stays inside the request limits for long Bengali chats", () => {
    const history = toChatHistory(Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content: "আ".repeat(5000) })));
    expect(history.length).toBeLessThanOrEqual(HISTORY_MAX_TURNS);
    expect(new TextEncoder().encode(JSON.stringify(history)).length).toBeLessThan(10_000);
    expect(history.every((t) => t.content.length <= 2000)).toBe(true);
  });

  it("accepts a recipient only when the user typed it", () => {
    const a = `0x${"aB".repeat(20)}`;
    expect(isRecipientFromUser(a, `send 1 to ${a.toLowerCase()}`)).toBe(true);
    expect(isRecipientFromUser(a, "same again", [{ role: "user", content: `send 1 to ${a}` }])).toBe(true);
    expect(isRecipientFromUser(a, "send 1 there", [{ role: "assistant", content: a }])).toBe(false);
    expect(isRecipientFromUser(a, "to my wallet", [], a)).toBe(true);
    expect(isRecipientFromUser(undefined, "swap")).toBe(true);
  });
});

describe("chat replies", () => {
  it("reports the text so far as it streams", async () => {
    const seen: string[] = [];
    const reply = await readChatReply(sse(delta({ content: "Hel" }), delta({ content: "lo" })), (t) => seen.push(t));
    expect(seen).toEqual(["Hel", "Hello"]);
    expect(reply).toEqual({ role: "assistant", content: "Hello" });
  });

  it("joins split tool calls, separates calls sharing an index and keeps extra fields", async () => {
    const reply = await readChatReply(sse(
      delta({ tool_calls: [{ index: 0, id: "x", extra_content: { sig: 1 }, function: { name: "one", arguments: "{\"a\"" } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }),
      delta({ tool_calls: [{ index: 0, id: "y", function: { name: "two", arguments: "{}" } }] }),
    ));
    expect(reply?.tool_calls).toEqual([
      { id: "x", type: "function", extra_content: { sig: 1 }, function: { name: "one", arguments: "{\"a\":1}" } },
      { id: "y", type: "function", function: { name: "two", arguments: "{}" } },
    ]);
  });

  it("also reads a plain JSON reply, and treats an empty stream as no reply", async () => {
    expect((await readChatReply(Response.json({ choices: [{ message: { role: "assistant", content: "Hi" } }] })))?.content).toBe("Hi");
    expect(await readChatReply(sse())).toBeNull();
  });

  it("does not accept a reply that was cut off", async () => {
    const cut = (body: string) => new Response(body, { headers: { "content-type": "text/event-stream" } });
    const text = `data: ${JSON.stringify(delta({ content: "Half a sen" }))}\n\n`;
    await expect(readChatReply(cut(text))).rejects.toThrow(REPLY_CUT_SHORT);
    const stop = `data: ${JSON.stringify({ choices: [{ delta: { content: "." }, finish_reason: "stop" }] })}`;
    expect((await readChatReply(cut(text + stop)))?.content).toBe("Half a sen.");
  });

  it("uses a second attempt when the first is slow, and only one of them writes", async () => {
    const seen: string[] = [];
    let n = 0;
    const result = await withBackup(async (onText, signal) => {
      const id = ++n;
      await new Promise((r) => setTimeout(r, id === 1 ? 80 : 5));
      onText(`from ${id}`);
      return { ok: true, id, aborted: signal.aborted };
    }, (t) => seen.push(t), 10);
    await new Promise((r) => setTimeout(r, 100));
    expect(result).toMatchObject({ id: 2, aborted: false });
    expect(seen).toEqual(["from 2"]);
  });

  it("starts the second attempt at once when the first fails, and reports failure only after both", async () => {
    const started = Date.now();
    const tried: number[] = [];
    const good = await withBackup(async (_text, _signal, attempt) => { tried.push(attempt); return { ok: attempt === 1 }; }, () => {}, 5_000);
    const bad = await withBackup(async (_text, _signal, attempt) => { tried.push(attempt); return { ok: false }; }, () => {}, 5_000);
    expect([good.ok, bad.ok, tried]).toEqual([true, false, [0, 1, 0, 1]]);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
