import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KitError } from "@circle-fin/app-kit";

const HASH = `0x${"ab".repeat(32)}`;
const WALLET = "0x1111111111111111111111111111111111111111";
const RECIPIENT = "0x2222222222222222222222222222222222222222";

const mocks = vi.hoisted(() => ({
  deposit: vi.fn(),
  spend: vi.fn(),
  getBalances: vi.fn(),
  verify: vi.fn(),
  walletSend: vi.fn(),
  bridge: vi.fn(),
}));
vi.mock("@/sdk/appkit-client", () => ({
  getAppKitLoadError: () => null,
  getAppKit: async () => ({ unifiedBalance: { deposit: mocks.deposit, spend: mocks.spend, getBalances: mocks.getBalances } }),
}));
vi.mock("@/sdk/wallet-adapter", () => ({
  createAppKitAdapterFromBrowser: async () => ({ adapter: "adapter", address: WALLET, provider: {} }),
  getInjectedProvider: async () => ({}),
  requestAccounts: async () => [WALLET],
  switchToChainId: async () => 0,
}));
vi.mock("@/lib/tx-verify", async (original) => ({ ...(await original<object>()), verifyReceiptOnChain: mocks.verify }));
vi.mock("@/blockchain/live-send", () => ({ liveSendUsdcOnArc: mocks.walletSend, liveSendErc20OnArc: mocks.walletSend }));
vi.mock("@/blockchain/bridge-kit-service", () => ({ runBridgeKitFlow: mocks.bridge, runBridgeKitRecovery: mocks.bridge }));

import { runUnifiedDeposit, runUnifiedGetBalances, runUnifiedSpend } from "./appkit-service";

const kitError = (type: "BALANCE" | "NETWORK", name: string) =>
  new KitError({ code: type === "BALANCE" ? 9001 : 3002, name, type, recoverability: "FATAL", message: name });

beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.verify.mockResolvedValue({ status: "success" });
});
afterEach(() => {
  // No failure may ever move the money some other way.
  expect(mocks.walletSend).not.toHaveBeenCalled();
  expect(mocks.bridge).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Unified Balance deposit", () => {
  it("uses Circle's name for Arc Mainnet", async () => {
    mocks.deposit.mockResolvedValue({ txHash: HASH });
    const tx = await runUnifiedDeposit({ amount: "5", fromChain: "Arc_Mainnet" });
    expect(mocks.deposit.mock.calls[0][0]).toMatchObject({ from: { chain: "Arc" }, amount: "5", token: "USDC" });
    expect(tx).toMatchObject({ status: "success", fromChain: "Arc_Mainnet", toChain: "Arc_Mainnet", txHash: HASH });
  });

  it("does not bridge instead when the deposit fails", async () => {
    mocks.deposit.mockRejectedValue(kitError("NETWORK", "NETWORK_TIMEOUT"));
    await expect(runUnifiedDeposit({ amount: "5", fromChain: "Base" })).rejects.toThrow(/Check your wallet activity before trying again/);
  });

  it.each([["reverted", /failed on-chain/], ["not_found", /Do not repeat it/]])("does not report a %s deposit as done", async (status, message) => {
    mocks.deposit.mockResolvedValue({ txHash: HASH });
    mocks.verify.mockResolvedValue({ status });
    await expect(runUnifiedDeposit({ amount: "5", fromChain: "Base" })).rejects.toThrow(message);
  });
});

describe("Unified Balance spend", () => {
  const spend = (useForwarder: boolean) => runUnifiedSpend({ amount: "5", recipient: RECIPIENT, toChain: "Base", useForwarder });

  it("does not pass the wallet address, which Circle refuses", async () => {
    mocks.spend.mockResolvedValue({ txHash: HASH });
    const tx = await spend(true);
    expect(mocks.spend).toHaveBeenCalledWith({
      amount: "5", token: "USDC", from: { adapter: "adapter" }, to: { chain: "Base", recipientAddress: RECIPIENT, useForwarder: true },
    });
    expect(tx).toMatchObject({ toChain: "Base", recipient: RECIPIENT, txHash: HASH });
  });

  it("says nothing was sent when the Gateway balance is too low", async () => {
    mocks.spend.mockRejectedValue(kitError("BALANCE", "BALANCE_INSUFFICIENT_TOKEN"));
    await expect(spend(true)).rejects.toThrow(/Nothing was sent/);
  });

  it("warns instead of paying from the wallet when the result is unknown", async () => {
    mocks.spend.mockRejectedValue(kitError("NETWORK", "NETWORK_TIMEOUT"));
    await expect(spend(false)).rejects.toThrow(/Check your Gateway balance and the recipient/);
  });
});

describe("Gateway balance", () => {
  it("asks in the format Circle accepts", async () => {
    mocks.getBalances.mockResolvedValue({ totalConfirmedBalance: "12.500000" });
    await expect(runUnifiedGetBalances(WALLET, true)).resolves.toEqual({ totalUsdc: "12.500000" });
    expect(mocks.getBalances).toHaveBeenCalledWith({ token: "USDC", sources: { address: WALLET }, networkType: "mainnet" });
  });

  it("does not show an unreadable answer as zero", async () => {
    mocks.getBalances.mockResolvedValue({});
    await expect(runUnifiedGetBalances(WALLET, true)).rejects.toThrow(/did not return/);
  });
});
