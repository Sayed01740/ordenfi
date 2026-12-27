import { describe, expect, it, vi } from "vitest";
import { trySendBatchCalls, type Eip5792Provider } from "./eip5792-batch";

const FROM = "0x1111111111111111111111111111111111111111";
const CHAIN = "0x13b2"; // 5042
const TX_HASH = ("0x" + "a".repeat(64)) as `0x${string}`;

describe("trySendBatchCalls (EIP-5792)", () => {
  it("returns supported:false cleanly on EOA wallets without wallet_getCapabilities", async () => {
    const provider: Eip5792Provider = {
      request: vi.fn().mockRejectedValue({ code: -32601, message: "Method not found" }),
    };
    const res = await trySendBatchCalls(provider, {
      chainIdHex: CHAIN,
      from: FROM,
      calls: [
        { to: FROM, data: "0x01" },
        { to: FROM, data: "0x02" },
      ],
    });
    expect(res).toEqual({ supported: false });
  });

  it("batches calls into a single wallet_sendCalls signature when atomic is supported", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "wallet_getCapabilities") {
        return { [CHAIN]: { atomic: { status: "supported" } } };
      }
      if (method === "wallet_sendCalls") {
        return { id: "batch-123" };
      }
      if (method === "wallet_getCallsStatus") {
        return {
          status: 200,
          receipts: [{ transactionHash: TX_HASH, status: "0x1" }],
        };
      }
      return null;
    });

    const res = await trySendBatchCalls(
      { request },
      {
        chainIdHex: CHAIN,
        from: FROM,
        calls: [
          { to: FROM, data: "0x01" },
          { to: FROM, data: "0x02" },
        ],
        pollIntervalMs: 1,
      },
    );

    expect(res).toEqual({ supported: true, callId: "batch-123", txHash: TX_HASH });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ method: "wallet_sendCalls" }),
    );
  });

  it("re-throws immediately on user rejection (code 4001) without falling back", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "wallet_getCapabilities") {
        return { [CHAIN]: { atomic: { status: "ready" } } };
      }
      if (method === "wallet_sendCalls") {
        throw { code: 4001, message: "User rejected the request." };
      }
      return null;
    });

    await expect(
      trySendBatchCalls(
        { request },
        {
          chainIdHex: CHAIN,
          from: FROM,
          calls: [
            { to: FROM, data: "0x01" },
            { to: FROM, data: "0x02" },
          ],
        },
      ),
    ).rejects.toMatchObject({ code: 4001 });
  });

  it("never reports an accepted batch as unsupported, so callers cannot send it twice", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => {
      if (method === "wallet_getCapabilities") return { [CHAIN]: { atomic: { status: "supported" } } };
      if (method === "wallet_sendCalls") return { id: "batch-123" };
      throw { code: -32601, message: "Method not found" };
    });
    await expect(
      trySendBatchCalls({ request }, {
        chainIdHex: CHAIN,
        from: FROM,
        calls: [{ to: FROM, data: "0x01" }, { to: FROM, data: "0x02" }],
        pollIntervalMs: 1,
      }),
    ).rejects.toMatchObject({ name: "UnconfirmedSubmissionError" });
  });
});
