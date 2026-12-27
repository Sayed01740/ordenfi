import { beforeEach, describe, expect, it, vi } from "vitest";

const waitForTransactionReceipt = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dapp/erc20", () => ({ arcPublicClient: () => ({ waitForTransactionReceipt }) }));

import { UnconfirmedSubmissionError, confirmArcTransaction, sendFundsTransaction } from "./arc-confirmation";

const HASH = `0x${"a".repeat(64)}`;
const SPED_UP = `0x${"b".repeat(64)}`;

describe("confirmArcTransaction", () => {
  beforeEach(() => { waitForTransactionReceipt.mockReset(); });

  it("reports a timeout as pending, not as a failure", async () => {
    waitForTransactionReceipt.mockRejectedValue(new Error("Timed out"));
    expect(await confirmArcTransaction(HASH, true)).toEqual({ status: "pending", hash: HASH });
  });

  it("returns the mined hash when the user sped the transaction up", async () => {
    waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason: "repriced" });
      return { status: "success", transactionHash: SPED_UP };
    });
    expect(await confirmArcTransaction(HASH, true)).toEqual({ status: "success", hash: SPED_UP });
  });

  it("does not report a cancelled transaction as a success", async () => {
    waitForTransactionReceipt.mockImplementation(async ({ onReplaced }) => {
      onReplaced({ reason: "cancelled" });
      return { status: "success", transactionHash: SPED_UP };
    });
    await expect(confirmArcTransaction(HASH, true)).rejects.toThrow("cancelled in wallet");
  });
});

describe("sendFundsTransaction", () => {
  const send = (request: () => Promise<unknown>) => sendFundsTransaction({ request }, {});

  it("flags failures where the wallet may already have sent the transaction", async () => {
    await expect(send(async () => { throw new Error("The request timed out."); })).rejects.toBeInstanceOf(UnconfirmedSubmissionError);
    await expect(send(async () => null)).rejects.toBeInstanceOf(UnconfirmedSubmissionError);
  });

  it("passes rejections and definite failures through unchanged", async () => {
    const rejected = { code: 4001, message: "User rejected the request." };
    await expect(send(async () => { throw rejected; })).rejects.toBe(rejected);
    await expect(send(async () => { throw new Error("execution reverted"); })).rejects.toThrow("execution reverted");
  });
});
