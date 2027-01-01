import { describe, expect, it } from "vitest";
import type { ActionPreview } from "@/types";
import { konaChatCue } from "./kona-chat-cue";

const since = Date.parse("2027-01-01T10:00:00Z");
const tx = { id: "t1", status: "success" as const, createdAt: "2027-01-01T10:05:00Z", executionMode: "live" as const };
const base = { empty: false, busy: false, failed: false, confirmed: false, since };
const preview = { type: "send", title: "Send", summary: "", canExecute: true } as ActionPreview;
const act = (state: Partial<Parameters<typeof konaChatCue>[0]>) => konaChatCue({ ...base, ...state })?.act;

describe("konaChatCue", () => {
  it("greets an empty chat and rests in a quiet one", () => {
    expect(act({ empty: true })).toBe("wave");
    expect(act({ last: { id: "m1" } })).toBeUndefined();
  });

  it("thinks while work is going on, whatever else is true", () => {
    expect(act({ empty: true, busy: true, failed: true })).toBe("think");
  });

  it("looks at the message box while there is text in it", () => {
    expect(act({ empty: true, typing: true })).toBe("read");
    expect(act({ typing: true, failed: true })).toBe("read");
    expect(act({ typing: true, busy: true })).toBe("think");
  });

  it("points at a card only while it waits for the user", () => {
    expect(act({ last: { id: "m1", actionPreview: preview } })).toBe("point");
    expect(act({ last: { id: "m1", actionPreview: { ...preview, executed: true } } })).toBeUndefined();
    expect(act({ last: { id: "m1", actionPreview: { ...preview, canExecute: false } } })).toBeUndefined();
  });

  it("is happy only once the transaction is confirmed", () => {
    const last = { id: "m2", transactionId: "t1" };
    expect(act({ last, tx: { ...tx, status: "submitted" as never } })).toBeUndefined();
    expect(act({ last, tx })).toBeUndefined();
    expect(act({ last, tx, confirmed: true })).toBe("happy");
  });

  it("does not celebrate old, demo or already discussed transactions", () => {
    const last = { id: "m2", transactionId: "t1" };
    expect(act({ last, tx: { ...tx, createdAt: "2027-01-01T09:00:00Z" }, confirmed: true })).toBeUndefined();
    expect(act({ last, tx: { ...tx, executionMode: "demo" as const }, confirmed: true })).toBeUndefined();
    expect(act({ last: { id: "m3" }, tx, confirmed: true })).toBeUndefined();
  });

  it("is sad when the chat or the transaction fails", () => {
    expect(act({ failed: true })).toBe("sad");
    expect(act({ last: { id: "m2", transactionId: "t1" }, tx: { ...tx, status: "error" as const } })).toBe("sad");
  });
});
