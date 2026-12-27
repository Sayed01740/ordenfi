import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeEventTopics, erc20Abi, keccak256, toHex, TransactionReceiptNotFoundError, type Address, type Hex } from "viem";
import { ARC_MAINNET_ROUTER_BASELINE as BASE, BASELINE_ROUTER_TX_HASHES } from "./protocol-volume-baseline";

const ROUTER = "0x11a77a75f468e57fa8c009f54764e389b4f3fe32";
const USDC = "0x3600000000000000000000000000000000000000";
const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";
const WALLET = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const NATIVE_LOG = "0xfffffffffffffffffffffffffffffffffffffffe";
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

const chain = vi.hoisted(() => ({ head: 0, logs: [] as Array<Record<string, unknown>>, failFrom: null as number | null, receipts: new Map<string, unknown>(), receiptsDown: false }));
const store = vi.hoisted(() => ({ configured: true, list: vi.fn() }));

vi.mock("viem", async (original) => ({
  ...(await original<typeof import("viem")>()),
  createPublicClient: () => ({
    getBlockNumber: async () => BigInt(chain.head),
    getTransactionReceipt: async ({ hash: h }: { hash: Hex }) => {
      if (chain.receiptsDown) throw new Error("rate limit exceeded");
      const receipt = chain.receipts.get(h);
      if (!receipt) throw new TransactionReceiptNotFoundError({ hash: h });
      return receipt;
    },
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      if (chain.failFrom !== null && Number(toBlock) >= chain.failFrom) throw new Error("rate limit exceeded");
      return chain.logs.filter((l) => (l.blockNumber as bigint) >= fromBlock && (l.blockNumber as bigint) <= toBlock);
    },
  }),
}));
vi.mock("@/lib/db", () => ({ isDbConfigured: () => false, getPrisma: vi.fn() }));
vi.mock("@/lib/d1-tx-store", () => ({
  isD1TxStoreConfigured: () => store.configured,
  listTransactionsFromD1: store.list,
}));

function swapLogs(block: number, txHash: string, tokenIn: string, amountIn: bigint, tokenOut: string, grossOut: bigint) {
  const common = { blockNumber: BigInt(block), transactionHash: txHash };
  return [
    { ...common, logIndex: 1, eventName: "OrdenFiAction", args: { actionType: keccak256(toHex("SWAP")), tokenIn, amountIn, tag: "ordenfi.xyz:swap" } },
    { ...common, logIndex: 2, eventName: "SwapExecutedV2", args: { tokenOut, grossOut } },
  ];
}

function transfer(emitter: string, from: string, to: string, value: bigint) {
  return {
    address: emitter as Address,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from: from as Address, to: to as Address } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
  };
}

/** A successful transaction from `from` moving `usdc`, logged both ways like Arc does. */
function putReceipt(txHash: string, usdc: bigint, from = WALLET, status = "success") {
  chain.receipts.set(txHash, {
    status,
    from,
    logs: [transfer(NATIVE_LOG, from, OTHER, usdc * 10n ** 18n), transfer(USDC, from, OTHER, usdc * 10n ** 6n)],
  });
}

const record = (txHash: string, amount: string) => ({
  walletAddress: WALLET,
  id: txHash, type: "swap", status: "success", amount, token: "USDC", tokenOut: "EURC",
  fromChain: "Arc_Mainnet", toChain: "Arc_Mainnet", txHash, executionMode: "live", steps: [], createdAt: "2026-12-26T00:00:00.000Z",
});

async function load() {
  vi.resetModules();
  return import("./protocol-volume");
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS", ROUTER);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  chain.head = BASE.blockNumber + 100;
  chain.logs = [];
  chain.failFrom = null;
  chain.receipts.clear();
  chain.receiptsDown = false;
  store.configured = true;
  store.list.mockReset().mockResolvedValue([]);
});

describe("live protocol volume", () => {
  it("counts a router swap once when the app also recorded it", async () => {
    chain.logs = swapLogs(BASE.blockNumber + 5, hash(1), USDC, 10_000_000n, EURC, 9_000_000n);
    putReceipt(hash(2), 3n);
    store.list.mockResolvedValue([record(hash(1), "10"), record(BASELINE_ROUTER_TX_HASHES[0], "7"), record(hash(2), "3")]);
    const { getArcMainnetProtocolVolume } = await load();
    const res = await getArcMainnetProtocolVolume();
    expect(res?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 10, 6);
    expect(res?.recordedUsdc).toBe(3);
    expect(res?.totalUsdc).toBeCloseTo(BASE.totalUsdc + 13, 6);
  });

  it("values a non-USDC input swap by its USDC output", async () => {
    chain.logs = swapLogs(BASE.blockNumber + 5, hash(1), EURC, 5_000_000n, USDC, 5_800_000n);
    const { getArcMainnetProtocolVolume } = await load();
    expect((await getArcMainnetProtocolVolume())?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 5.8, 6);
  });

  it("does not move past a block range it failed to read", async () => {
    chain.head = BASE.blockNumber + 15_000;
    chain.failFrom = BASE.blockNumber + 10_001;
    chain.logs = swapLogs(BASE.blockNumber + 12_000, hash(1), USDC, 10_000_000n, EURC, 9_000_000n);
    const { getArcMainnetProtocolVolume } = await load();
    const first = await getArcMainnetProtocolVolume();
    expect(first?.lastScannedBlock).toBe(BASE.blockNumber + 10_000);
    expect(first?.degraded).toBe(true);

    chain.failFrom = null;
    const second = await getArcMainnetProtocolVolume();
    expect(second?.lastScannedBlock).toBe(chain.head);
    expect(second?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 10, 6);
  });

  it("keeps recorded volume when the transaction store fails later", async () => {
    putReceipt(hash(2), 3n);
    store.list.mockResolvedValue([record(hash(2), "3")]);
    const { getArcMainnetProtocolVolume, invalidateProtocolVolumeCache } = await load();
    await getArcMainnetProtocolVolume();
    store.list.mockRejectedValue(new Error("down"));
    invalidateProtocolVolumeCache();
    const res = await getArcMainnetProtocolVolume({ forceRefresh: true });
    expect(res?.recordedUsdc).toBe(3);
    expect(res?.partial).toBeUndefined();
  });

  it("marks the total partial when the store was never readable", async () => {
    store.list.mockRejectedValue(new Error("down"));
    const { getArcMainnetProtocolVolume } = await load();
    expect((await getArcMainnetProtocolVolume())?.partial).toBe(true);
  });

  it("does not add the same event again on repeated rescans", async () => {
    chain.logs = swapLogs(BASE.blockNumber + 5, hash(1), USDC, 10_000_000n, EURC, 9_000_000n);
    const { getArcMainnetProtocolVolume, notifyLiveTransactionRecorded } = await load();
    await getArcMainnetProtocolVolume();
    chain.head += 50;
    await notifyLiveTransactionRecorded();
    const res = await notifyLiveTransactionRecorded();
    expect(res?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 10, 6);
    expect(res?.lastScannedBlock).toBe(chain.head);
  });

  it("never counts more than the chain shows, or another wallet's transaction", async () => {
    putReceipt(hash(2), 3n);
    putReceipt(hash(3), 500n, "0x3333333333333333333333333333333333333333");
    putReceipt(hash(4), 9n, WALLET, "reverted");
    store.list.mockResolvedValue([
      record(hash(2), "1000000"),
      record(hash(3), "500"),
      record(hash(4), "9"),
      { ...record(hash(5), "7"), fromChain: "Base" },
    ]);
    const { getArcMainnetProtocolVolume } = await load();
    const res = await getArcMainnetProtocolVolume();
    expect(res?.recordedUsdc).toBe(3);
    expect(res?.partial).toBeUndefined();
  });

  it("uses the owner's report when someone else reported the same hash first", async () => {
    putReceipt(hash(2), 3n);
    store.list.mockResolvedValue([{ ...record(hash(2), "3"), walletAddress: OTHER.replace(/2$/, "9") }, record(hash(2), "3")]);
    const { getArcMainnetProtocolVolume } = await load();
    expect((await getArcMainnetProtocolVolume())?.recordedUsdc).toBe(3);
  });

  it("marks the total partial while a receipt cannot be checked, then recovers", async () => {
    putReceipt(hash(2), 3n);
    store.list.mockResolvedValue([record(hash(2), "3")]);
    chain.receiptsDown = true;
    const { getArcMainnetProtocolVolume } = await load();
    expect(await getArcMainnetProtocolVolume()).toMatchObject({ partial: true, recordedUsdc: 0 });
    chain.receiptsDown = false;
    const res = await getArcMainnetProtocolVolume();
    expect(res?.recordedUsdc).toBe(3);
    expect(res?.partial).toBeUndefined();
  });

  it("does not drop a verified transaction when a node says it is missing", async () => {
    store.list.mockResolvedValue([record(hash(2), "3")]);
    const { getArcMainnetProtocolVolume } = await load();
    expect(await getArcMainnetProtocolVolume()).toMatchObject({ partial: true, recordedUsdc: 0 });
    putReceipt(hash(2), 3n);
    const res = await getArcMainnetProtocolVolume();
    expect(res?.recordedUsdc).toBe(3);
    expect(res?.partial).toBeUndefined();
  });

  it("picks up a log that a lagging node returned late", async () => {
    const { getArcMainnetProtocolVolume } = await load();
    expect((await getArcMainnetProtocolVolume())?.routerUsdc).toBe(BASE.totalUsdc);
    chain.logs = swapLogs(BASE.blockNumber + 50, hash(1), USDC, 10_000_000n, EURC, 9_000_000n);
    chain.head += 10;
    const res = await getArcMainnetProtocolVolume({ forceRefresh: true });
    expect(res?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 10, 6);
  });

  it("syncs a long gap to the chain head", async () => {
    chain.head = BASE.blockNumber + 400_000;
    chain.logs = [5, 123_456, 399_999].flatMap((b, i) =>
      swapLogs(BASE.blockNumber + b, hash(i + 1), USDC, 1_000_000n, EURC, 900_000n));
    const { syncProtocolVolume } = await load();
    const res = await syncProtocolVolume(5_000);
    expect(res).toMatchObject({ lastScannedBlock: chain.head, catchingUp: false });
    expect(res?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 3, 6);
  });

  it("keeps the last confirmed totals when the chain is unreachable", async () => {
    chain.logs = swapLogs(BASE.blockNumber + 5, hash(1), USDC, 10_000_000n, EURC, 9_000_000n);
    const { getArcMainnetProtocolVolume } = await load();
    await getArcMainnetProtocolVolume();
    chain.failFrom = 0;
    const res = await getArcMainnetProtocolVolume({ forceRefresh: true });
    expect(res?.degraded).toBe(true);
    expect(res?.routerUsdc).toBeCloseTo(BASE.totalUsdc + 10, 6);
  });
});
