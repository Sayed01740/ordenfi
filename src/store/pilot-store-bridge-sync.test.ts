import { afterEach, expect, it, vi } from "vitest";
import type { TransactionRecord } from "@/types";
import { usePilotStore } from "./pilot-store";

const BURN = `0x${"a".repeat(64)}`;
const MINT = `0x${"b".repeat(64)}`;

const bridge = (fromChain: string, toChain: string) =>
  ({
    id: `bridge-${fromChain}`, type: "bridge", status: "success", amount: "5", token: "USDC",
    fromChain, toChain, txHash: MINT, steps: [], executionMode: "live",
    createdAt: "2026-12-27T00:00:00.000Z", bridgeResult: { burnTxHash: BURN, forwardTxHash: MINT },
  }) as unknown as TransactionRecord;

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["Arc_Mainnet", "Base", BURN],
  ["Base", "Arc_Mainnet", MINT],
])("reports the hash the server can verify for a %s to %s bridge", (from, to, expected) => {
  const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  usePilotStore.getState().addTransaction(bridge(from, to));
  const call = fetchMock.mock.calls.find(([url]) => url === "/api/transactions");
  expect(JSON.parse(call![1].body).txHash).toBe(expected);
  expect(usePilotStore.getState().transactions[0].txHash).toBe(MINT);
});
