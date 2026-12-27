import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkInvoice, createInvoiceLink, invoiceRef, invoiceStatus, invoiceTag, nextInvoiceNumber, parseInvoiceHash, paymentsFor, refFromTag,
  type Invoice, type InvoicePayment,
} from "./invoice";
import { deleteInvoice, fetchInvoicePayments, loadInvoices, recordInvoicePayments, saveInvoice } from "./invoice-store";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const invoice: Invoice = {
  id: "ab".repeat(16), number: "INV-001", from: "স্টুডিও Ana", billTo: "Client", description: "Logo\nand files", amount: "10.5", to: A, issued: "2026-12-28", due: "2027-01-10", block: 38_617_000,
};
const pay = (over: Partial<InvoicePayment> = {}): InvoicePayment => ({
  ref: invoiceRef(invoice), to: A, payer: B, amount: "10500000000000000000", txHash: `0x${"1".repeat(64)}`, block: 38_617_100, paidAt: "2026-12-28T00:00:00.000Z", ...over,
});

describe("invoice", () => {
  it("round-trips through a link that hides details from the server", () => {
    const url = new URL(createInvoiceLink("https://ordenfi.xyz", invoice));
    expect(url.pathname + url.search).toBe("/invoice");
    expect(parseInvoiceHash(url.hash)).toEqual(invoice);
    expect(parseInvoiceHash("#tools")).toBeNull();
    expect(() => parseInvoiceHash("#i=%%")).toThrow("damaged");
  });

  it.each([
    [{ amount: "0" }, "positive USDC"], [{ amount: "1.1234567" }, "positive USDC"], [{ to: "0x12" }, "receiving address"],
    [{ to: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c2" }, "receiving address"], [{ number: " " }, "invoice number"], [{ from: "" }, "your name"],
    [{ due: "2026-02-31" }, "due date"], [{ due: "2026-12-01" }, "before the invoice date"], [{ block: 0 }, "damaged"], [{ id: "x" }, "damaged"], [{ description: "a".repeat(501) }, "under 500"],
  ])("rejects %j", (over, message) => {
    expect(() => checkInvoice({ ...invoice, ...over })).toThrow(message);
  });

  it("gives an edited invoice a different code", () => {
    for (const over of [{ amount: "10.6" }, { to: B }, { number: "INV-002" }, { due: "" }, { id: "cd".repeat(16) }]) {
      expect(invoiceRef({ ...invoice, ...over })).not.toBe(invoiceRef(invoice));
    }
    expect(refFromTag(invoiceTag(invoice))).toBe(invoiceRef(invoice));
    expect(refFromTag("ordenfi.xyz:send")).toBeNull();
  });

  it("counts only payments with this code to this address", () => {
    expect(paymentsFor(invoice, [pay(), pay({ to: B }), pay({ ref: "0".repeat(32) })])).toHaveLength(1);
    expect(invoiceStatus(invoice, [pay()], "2027-02-01")).toBe("paid");
    expect(invoiceStatus(invoice, [pay({ amount: "10499999999999999999" })], "2026-12-28")).toBe("partial");
    expect(invoiceStatus(invoice, [], "2027-01-10")).toBe("unpaid");
    expect(invoiceStatus(invoice, [], "2027-01-11")).toBe("overdue");
    expect(invoiceStatus({ ...invoice, due: "" }, [], "2030-01-01")).toBe("unpaid");
  });

  it("suggests the next number", () => {
    expect([undefined, "INV-009", "2026/99", "abc"].map(nextInvoiceNumber)).toEqual(["INV-001", "INV-010", "2026/100", "INV-001"]);
  });
});

describe("invoice storage", () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } });
  });

  it("keeps invoices per wallet, records payments once and never moves backwards", () => {
    saveInvoice(A, invoice);
    expect(() => saveInvoice(A, { ...invoice, id: "cd".repeat(16), number: "inv-001" })).toThrow("already have");
    recordInvoicePayments(A, new Set([invoice.id]), [pay(), pay({ to: B })], 38_620_000);
    recordInvoicePayments(A, new Set([invoice.id]), [pay()], 38_610_000);
    expect(loadInvoices(A)).toMatchObject([{ next: 38_620_000, payments: [{ to: A }] }]);
    expect(loadInvoices(A)[0].payments).toHaveLength(1);
    expect(loadInvoices(B)).toEqual([]);
    deleteInvoice(A, invoice.id);
    expect(loadInvoices(A)).toEqual([]);
  });

  it("follows pages to the head and fails instead of reporting unpaid", async () => {
    const pages = [{ payments: [pay()], next: 20, complete: false }, { payments: [], next: 30, complete: true }];
    const fetcher = vi.fn(async (_url: string) => Response.json(pages.shift()));
    vi.stubGlobal("fetch", fetcher);
    expect(await fetchInvoicePayments(10)).toMatchObject({ next: 30, payments: [{ to: A }] });
    expect(fetcher.mock.calls[1][0]).toContain("from=20");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await expect(fetchInvoicePayments(10)).rejects.toThrow("Could not read payments");
  });
});
