import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ getBlockNumber: vi.fn(), getLogs: vi.fn(), getBlock: vi.fn() }));
vi.mock("@/lib/arc-rpc-server", () => ({
  createArcReadClient: () => rpc,
  withArcRpc: (read: () => unknown) => read(),
  durableChainFact: (_key: string, read: () => unknown) => read(),
}));
import { readInvoicePayments } from "./invoice-payments";

const ref = "a".repeat(32);
const log = (tag: string, blockNumber: bigint) => ({
  args: { tag, recipient: "0x1111111111111111111111111111111111111111", user: "0x2222222222222222222222222222222222222222", amountIn: 5n }, blockNumber, transactionHash: "0xabc", removed: false,
});

describe("readInvoicePayments", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS", "0x11a77a75f468e57fa8c009f54764e389b4f3fe32");
    rpc.getLogs.mockReset().mockResolvedValue([]);
    rpc.getBlock.mockResolvedValue({ timestamp: 1_798_000_000n });
    rpc.getBlockNumber.mockResolvedValue(38_635_100n);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("covers every block once up to the head and keeps invoice tags only", async () => {
    rpc.getLogs.mockImplementation(async ({ fromBlock }: { fromBlock: bigint }) =>
      fromBlock === 38_630_000n ? [log("ordenfi.xyz:send", fromBlock), log(`ordenfi.xyz:inv:${ref}`, fromBlock)] : []);
    const page = await readInvoicePayments(38_617_123);
    expect(rpc.getLogs.mock.calls.map(([q]) => [Number(q.fromBlock), Number(q.toBlock)])).toEqual([[38_610_000, 38_619_999], [38_620_000, 38_629_999], [38_630_000, 38_635_100]]);
    expect(page).toMatchObject({ next: 38_630_000, complete: true, payments: [{ ref, amount: "5", block: 38_630_000 }] });
  });

  it("does not keep a range that may still change", async () => {
    rpc.getBlockNumber.mockResolvedValue(38_620_050n);
    expect((await readInvoicePayments(1)).next).toBe(38_610_000);
    expect(rpc.getLogs.mock.calls.map(([q]) => Number(q.toBlock))).toEqual([38_619_999, 38_620_050]);
  });

  it("throws when a range cannot be read", async () => {
    rpc.getLogs.mockRejectedValue(new Error("rate limited"));
    await expect(readInvoicePayments(38_617_123)).rejects.toThrow();
  });
});
