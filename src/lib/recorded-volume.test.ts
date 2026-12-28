import { beforeEach, expect, it, vi } from "vitest";

const WALLET = "0x" + "1a".repeat(20);
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const send = (n: number) => ({
  id: `tx_${n}`, type: "send", status: "success", amount: "10", token: "USDC", fromChain: "Arc_Mainnet", toChain: "Arc_Mainnet",
  txHash: hash(n), walletAddress: WALLET, executionMode: "live", steps: [], createdAt: "2026-12-20T00:00:00.000Z",
});

const mocks = vi.hoisted(() => ({ db: true, d1: true, findMany: vi.fn(), listD1: vi.fn() }));
vi.mock("@/lib/db", () => ({ isDbConfigured: () => mocks.db, getPrisma: () => ({ transaction: { findMany: mocks.findMany } }) }));
vi.mock("@/lib/d1-tx-store", () => ({ isD1TxStoreConfigured: () => mocks.d1, listTransactionsFromD1: mocks.listD1 }));
vi.mock("@/lib/arc-rpc-server", () => ({
  createArcReadClient: vi.fn(),
  withArcRpc: vi.fn(),
  durableChainFact: async () => ({ parties: [WALLET], usdc: 10 }),
}));

let volume: typeof import("./recorded-volume");
beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(mocks, { db: true, d1: true });
  mocks.findMany.mockResolvedValue([]);
  mocks.listD1.mockResolvedValue([send(1), send(2)]);
  volume = await import("./recorded-volume");
});

const total = async () => {
  volume.invalidateRecordedVolume();
  const { sendUsdc, partial } = await volume.getRecordedVolume(new Set());
  return { sendUsdc, partial };
};

it("a new empty database leaves the total as it was", async () => {
  mocks.db = false;
  const before = await total();
  expect(before).toEqual({ sendUsdc: 20, partial: false });
  mocks.db = true;
  expect(await total()).toEqual(before);
});

it("counts a transaction saved in both stores once", async () => {
  mocks.findMany.mockResolvedValue([send(2), send(3)]);
  expect(await total()).toEqual({ sendUsdc: 30, partial: false });
});

it("keeps the older store's total when the database has no tables", async () => {
  mocks.findMany.mockRejectedValue(new Error("relation does not exist"));
  expect(await total()).toEqual({ sendUsdc: 20, partial: true });
});

it("uses what it last read from a store that stops answering", async () => {
  mocks.findMany.mockResolvedValue([send(3)]);
  expect((await total()).sendUsdc).toBe(30);
  mocks.listD1.mockRejectedValue(new Error("offline"));
  expect(await total()).toEqual({ sendUsdc: 30, partial: false });
});
