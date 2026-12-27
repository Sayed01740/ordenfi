import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changedContactAddress, deletePayrollList, loadPayrollLists, payrollContacts, payrollRunStatus, savePayrollList, setPayrollListRun, PAYROLL_LIST_LIMIT,
} from "./payroll-lists";

const W = "0xAAAAaaaaAAAAaaaaAAAAaaaaAAAAaaaaAAAAaaaa";
const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const rows = [{ label: "Ana", address: A, amountUsdc: "10.5" }, { label: "", address: B, amountUsdc: "3" }];
const KEY = `ordenfi_payroll_lists_v1_${W.toLowerCase()}`;
let data: Map<string, string>;

beforeEach(() => {
  data = new Map();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } });
});

describe("payroll lists", () => {
  it("saves per wallet and replaces a list with the same name", () => {
    const first = savePayrollList(W, "Team", rows);
    expect(first.total).toBe("13.5");
    setPayrollListRun(W, first.id, { at: "2026-12-01T00:00:00.000Z", total: "13.5", chain: "Arc_Mainnet", status: "paid" });
    const second = savePayrollList(W.toLowerCase(), " team ", rows.slice(0, 1));
    expect(second.id).toBe(first.id);
    expect(loadPayrollLists(W)).toMatchObject([{ name: "team", total: "10.5", lastRun: { status: "paid" } }]);
    expect(loadPayrollLists(B)).toEqual([]);
    deletePayrollList(W, first.id);
    expect(loadPayrollLists(W)).toEqual([]);
  });

  it("refuses unnamed, invalid and excess lists", () => {
    expect(() => savePayrollList(W, " ", rows)).toThrow("Name this list");
    expect(() => savePayrollList(W, "x", [rows[0], rows[0]])).toThrow("Correct the payments");
    for (let i = 0; i < PAYROLL_LIST_LIMIT; i++) savePayrollList(W, `L${i}`, rows);
    expect(() => savePayrollList(W, "one more", rows)).toThrow("up to 50 lists");
    expect(() => savePayrollList(W, "L1", rows)).not.toThrow();
  });

  it("drops damaged data instead of loading it", () => {
    data.set(KEY, "{oops");
    expect(loadPayrollLists(W)).toEqual([]);
    data.set(KEY, JSON.stringify([null, { id: "1", name: "bad", rows: [{ address: "0x1", amountUsdc: "1" }] }, { id: "2", name: "ok", rows, total: "999", lastRun: { at: "never" } }]));
    expect(loadPayrollLists(W)).toMatchObject([{ id: "2", total: "13.5", lastRun: undefined }]);
  });

  it("says when the browser refuses to store", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: () => { throw new Error("quota"); } } });
    expect(() => savePayrollList(W, "Team", rows)).toThrow("could not save");
  });

  it("treats anything possibly sent as needing a check", () => {
    expect(payrollRunStatus([{ status: "confirmed" }, { status: "confirmed" }])).toBe("paid");
    expect(payrollRunStatus([{ status: "confirmed" }, { status: "queued" }])).toBe("check");
    expect(payrollRunStatus([{ status: "awaiting_wallet" }])).toBe("check");
    expect(payrollRunStatus([{ status: "needs_review" }])).toBe("check");
    expect(payrollRunStatus([{ status: "queued" }, { status: "failed" }])).toBeNull();
    expect(payrollRunStatus([])).toBeNull();
  });

  it("builds contacts and spots a changed address", () => {
    const contacts = payrollContacts([savePayrollList(W, "Team", rows), savePayrollList(W, "Other", rows)]);
    expect(contacts).toEqual([{ name: "Ana", address: A }]);
    expect(changedContactAddress(contacts, { label: "ana", address: B, amountUsdc: "" })).toBe(A);
    expect(changedContactAddress(contacts, { label: "Ana", address: A, amountUsdc: "" })).toBeNull();
    expect(changedContactAddress(contacts, { label: "Bob", address: B, amountUsdc: "" })).toBeNull();
  });
});
