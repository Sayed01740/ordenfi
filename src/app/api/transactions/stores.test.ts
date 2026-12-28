import { beforeEach, expect, it, vi } from "vitest";

const ADDRESS = "0x1111111111111111111111111111111111111111";
const tx = (id: string, day: number, status = "success") => ({
  id, type: "send", status, amount: "1", token: "USDC", steps: [], createdAt: `2026-12-${day}T00:00:00.000Z`,
});

const mocks = vi.hoisted(() => ({ db: true, list: vi.fn(), persist: vi.fn(), listD1: vi.fn(), persistD1: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ clientIp: () => "stores-test", rateLimit: () => ({ ok: true }) }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ id: "user-1", address: "0x1111111111111111111111111111111111111111" }) }));
vi.mock("@/lib/tx-store", () => ({ listTransactions: mocks.list, persistTransaction: mocks.persist }));
vi.mock("@/lib/db", () => ({ isDbConfigured: () => mocks.db }));
vi.mock("@/lib/d1-tx-store", () => ({ isD1TxStoreConfigured: () => true, listTransactionsFromD1: mocks.listD1, persistTransactionToD1: mocks.persistD1 }));

import { GET, POST } from "./route";

const ids = async (query = "") => {
  const body = await (await GET(new Request(`http://localhost/api/transactions?address=${ADDRESS}${query}`))).json();
  return body.transactions.map((t: { id: string; status: string }) => `${t.id}:${t.status}`);
};
const save = async () => (await POST(new Request("http://localhost/api/transactions", {
  method: "POST",
  body: JSON.stringify({ clientId: "new", type: "bridge", status: "pending", amount: "1", token: "USDC", fromChain: "Arc_Testnet", toChain: "Base_Sepolia", walletAddress: ADDRESS }),
}))).json();

beforeEach(() => {
  vi.resetAllMocks();
  mocks.db = true;
  mocks.list.mockResolvedValue([]);
  mocks.listD1.mockResolvedValue([tx("old", 19), tx("older", 18)]);
  mocks.persist.mockResolvedValue("row");
  mocks.persistD1.mockResolvedValue(true);
});

it("still shows the earlier history after a database is connected", async () => {
  expect(await ids()).toEqual(["old:success", "older:success"]);
});

it("lists both stores newest first, each transaction once, with the finished copy", async () => {
  mocks.list.mockResolvedValue([tx("new", 25), tx("old", 19, "pending")]);
  expect(await ids()).toEqual(["new:success", "old:success", "older:success"]);
  expect(await ids("&limit=2")).toEqual(["new:success", "old:success"]);
});

it("saves to both, and one failing does not lose the transaction", async () => {
  expect(await save()).toMatchObject({ ok: true, saved: true });
  expect(mocks.persistD1).toHaveBeenCalledWith(expect.objectContaining({ id: "new" }), ADDRESS);
  mocks.persist.mockResolvedValue(null);
  expect(await save()).toMatchObject({ saved: true });
});

it("answers exactly as before while there is no database", async () => {
  mocks.db = false;
  expect(await save()).toEqual({ ok: true, saved: true, source: "cloudflare_d1" });
  expect(mocks.persist).not.toHaveBeenCalled();
  expect(await ids()).toEqual(["old:success", "older:success"]);
});
