import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { TransactionRecord } from "@/types";
import { usePilotStore } from "./pilot-store";

const WALLET = "0x1111111111111111111111111111111111111111";
const bridge = { id: "b1", type: "bridge", status: "pending", amount: "2", token: "USDC", steps: [], createdAt: "2026-12-29T00:00:00.000Z" } as TransactionRecord;

let answer: () => Response | Promise<Response>;
const holds = (amount: string) => Response.json({ balances: [{ amount }] });
const balanceReads = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).startsWith("/api/balances")).length;
const shown = () => usePilotStore.getState().liveBalanceUsdc;

beforeEach(() => {
  vi.useFakeTimers();
  answer = () => holds("100");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.startsWith("/api/balances") ? answer() : new Response("{}"))));
  usePilotStore.setState({ walletAddress: WALLET, walletChainId: 5042, liveBalanceUsdc: "100", transactions: [bridge] });
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reads again after a transaction, so an answer from an older block does not stay", async () => {
  usePilotStore.getState().addTransaction({ ...bridge, id: "s1", type: "send", status: "success" });
  await vi.advanceTimersByTimeAsync(0);
  expect(shown()).toBe("100");
  answer = () => holds("98");
  await vi.advanceTimersByTimeAsync(1_000);
  expect(shown()).toBe("98");
});

it("reads again when a bridge moves forward, but not for a message change", async () => {
  usePilotStore.getState().updateTransaction("b1", { message: "Waiting" });
  await vi.runAllTimersAsync();
  expect(balanceReads()).toBe(0);
  usePilotStore.getState().updateTransaction("b1", { txHash: `0x${"ab".repeat(32)}` });
  await vi.runAllTimersAsync();
  expect(balanceReads()).toBe(4);
});

it.each([
  ["the service is busy", () => Response.json({ error: "rate_limited" }, { status: 429 })],
  ["the network cannot be read", () => Response.json({ totalUsd: 0, balances: [] })],
])("keeps the last amount when %s", async (_, failed) => {
  answer = failed;
  usePilotStore.getState().refreshBalances();
  await vi.runAllTimersAsync();
  expect(shown()).toBe("100");
  expect(usePilotStore.getState().balances.totalUsd).toBe(100);
});

it("ignores a slow answer that arrives after a newer one, or after the wallet changed", async () => {
  const waiting: ((r: Response) => void)[] = [];
  answer = () => new Promise((resolve) => waiting.push(resolve));
  usePilotStore.getState().refreshBalances();
  usePilotStore.getState().refreshBalances();
  waiting[1](holds("98"));
  waiting[0](holds("100"));
  await vi.runAllTimersAsync();
  expect(shown()).toBe("98");
  usePilotStore.getState().refreshBalances();
  usePilotStore.setState({ walletAddress: "0x2222222222222222222222222222222222222222", liveBalanceUsdc: null });
  waiting[2](holds("98"));
  await vi.runAllTimersAsync();
  expect(shown()).toBeNull();
});
