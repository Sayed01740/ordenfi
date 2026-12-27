import { describe, expect, it } from "vitest";
import type { TransactionRecord } from "@/types";
import {
  computeSuccessRate,
  computeTxUsdVolume,
  filterCompletedUsdcTransactions,
  filterCompletedUsdTransactions,
  isUsdcInputTx,
  selectAnalyticsTransactions,
} from "./analytics-volume";

function makeTx(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: "tx_1",
    type: "send",
    status: "success",
    amount: "10",
    token: "USDC",
    fromChain: "Arc_Mainnet",
    toChain: "Arc_Mainnet",
    createdAt: "2026-12-07T12:00:00.000Z",
    executionMode: "live",
    steps: [],
    ...overrides,
  };
}

describe("analytics-volume", () => {
  it("does not treat non-USDC input swaps (e.g. ASTOCK -> USDC) as USDC input volume", () => {
    expect(isUsdcInputTx({ token: "USDC" })).toBe(true);
    expect(isUsdcInputTx({ token: "USDC.e" })).toBe(true);
    expect(isUsdcInputTx({ token: "ASTOCK" })).toBe(false);
    expect(isUsdcInputTx({ token: "EURC" })).toBe(false);
  });

  it("filters out demo, testnet, failed, and non-USDC-input transactions in mainnet mode", () => {
    const txs: TransactionRecord[] = [
      makeTx({ id: "live_send", amount: "3.50", token: "USDC" }),
      makeTx({ id: "live_bridge", type: "bridge", amount: "100", token: "USDC", fromChain: "Arc_Mainnet", toChain: "Base" }),
      makeTx({ id: "astock_swap", type: "swap", amount: "2000", token: "ASTOCK", tokenOut: "USDC" }),
      makeTx({ id: "testnet_tx", amount: "500", token: "USDC", fromChain: "Arc_Testnet", toChain: "Arc_Testnet" }),
      makeTx({ id: "sepolia_tx", amount: "250", token: "USDC", fromChain: "Base_Sepolia", toChain: "Arc_Testnet" }),
      makeTx({ id: "tx_demo_1", amount: "100", token: "USDC", executionMode: "demo" }),
      makeTx({ id: "failed_tx", amount: "50", token: "USDC", status: "error" }),
    ];

    const mainnet = filterCompletedUsdcTransactions(txs, "mainnet");
    expect(mainnet.map((t) => t.id)).toEqual(["live_send", "live_bridge"]);

    const testnet = filterCompletedUsdcTransactions(txs, "testnet");
    expect(testnet.map((t) => t.id)).toEqual(["testnet_tx", "sepolia_tx"]);
  });

  it("includes non-USDC swaps in USD volume when amountUsd is explicitly recorded", () => {
    const txs: TransactionRecord[] = [
      makeTx({ id: "usdc_send", amount: "10", token: "USDC" }),
      makeTx({ id: "eurc_swap", type: "swap", amount: "100", amountUsd: 108.5, token: "EURC", tokenOut: "USDC" }),
      makeTx({ id: "astock_swap", type: "swap", amount: "2000", token: "ASTOCK", tokenOut: "USDC" }),
    ];

    expect(computeTxUsdVolume(txs[0])).toBe(10);
    expect(computeTxUsdVolume(txs[1])).toBe(108.5);
    expect(computeTxUsdVolume(txs[2])).toBe(0);

    const usdTxs = filterCompletedUsdTransactions(txs, "mainnet");
    expect(usdTxs.map((t) => t.id)).toEqual(["usdc_send", "eurc_swap"]);
  });

  it("scopes wallet statistics to live activity on the selected network", () => {
    const main = makeTx({ id: "a" });
    const test = makeTx({ id: "b", fromChain: "Arc_Testnet", toChain: "Arc_Testnet" });
    const demo = makeTx({ id: "tx_demo_1", executionMode: "demo" });
    expect(selectAnalyticsTransactions([main, test, demo], "mainnet")).toEqual([main]);
    expect(selectAnalyticsTransactions([main, test, demo], "testnet")).toEqual([test]);
    expect(selectAnalyticsTransactions([demo], "mainnet")).toEqual([demo]);
  });

  it("does not count pending transactions as failures", () => {
    const txs = [makeTx({}), makeTx({ status: "pending" }), makeTx({ status: "error" })];
    expect(computeSuccessRate(txs)).toEqual({ succeeded: 1, finished: 2, rate: 50 });
    expect(computeSuccessRate([makeTx({ status: "pending" })]).rate).toBeNull();
  });
});
