import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TransactionRecord } from "@/types";
import { usePilotStore } from "./pilot-store";

const tx = (id: string) => ({ id, type: "send", status: "success", amount: "1", token: "USDC", steps: [], createdAt: "2026-12-29T00:00:00.000Z" }) as TransactionRecord;
const store = () => usePilotStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
  usePilotStore.setState({ transactions: [], konaTxId: null });
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("remembers Kona's own transaction, also after one made by hand", () => {
  store().addTransaction(tx("manual-1"));
  expect(store().konaTxId).toBeNull();
  store().addKonaTransaction(tx("kona-1"));
  store().addTransaction(tx("manual-2"));
  expect(store().konaTxId).toBe("kona-1");
  expect(store().transactions.map((item) => item.id)).toEqual(["manual-2", "kona-1", "manual-1"]);
});

it("forgets it when the chat is cleared", () => {
  store().addKonaTransaction(tx("kona-1"));
  store().resetChat();
  expect(store().konaTxId).toBeNull();
  expect(store().transactions).toHaveLength(1);
});
