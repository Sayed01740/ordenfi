import { isAddress, keccak256, parseUnits, toHex } from "viem";
import { decodeHashPayload, encodeHashPayload } from "@/lib/hash-payload";
import { isPaymentAddress, validateUsdcAmount } from "@/lib/payment-tools";

/** A USDC invoice on Arc Mainnet. It lives in its link; no server stores it. */
export type Invoice = {
  /** Random, so two otherwise equal invoices differ and the on-chain code reveals nothing. */
  id: string;
  number: string;
  from: string;
  billTo: string;
  description: string;
  amount: string;
  to: string;
  issued: string;
  due: string;
  /** Arc block when it was made. Payments cannot be earlier, so searches start here. */
  block: number;
};

/** A tagged router payment read from the chain. Amount is in native USDC units (18 decimals). */
export type InvoicePayment = { ref: string; to: string; payer: string; amount: string; txHash: string; block: number; paidAt: string };

const HASH_KEY = "#i=";
const LINK_LIMIT = 6_000;
export const INVOICE_TAG_PREFIX = "ordenfi.xyz:inv:";
const LIMITS = { number: 40, from: 80, billTo: 80, description: 500 } as const;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

/** Validates untrusted input: anyone can write an invoice link. */
export function checkInvoice(input: unknown): Invoice {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const invoice: Invoice = {
    id: text(raw.id),
    number: text(raw.number),
    from: text(raw.from),
    billTo: text(raw.billTo),
    description: text(raw.description),
    amount: text(raw.amount),
    to: text(raw.to),
    issued: text(raw.issued),
    due: text(raw.due),
    block: Number(raw.block),
  };
  if (!invoice.number) throw new Error("Enter an invoice number.");
  if (!invoice.from) throw new Error("Enter your name or business.");
  for (const [field, limit] of Object.entries(LIMITS)) {
    if (invoice[field as keyof typeof LIMITS].length > limit) throw new Error(`Keep the ${field === "billTo" ? "client name" : field === "from" ? "business name" : field} under ${limit} characters.`);
  }
  validateUsdcAmount(invoice.amount);
  const mixedCase = /[A-F]/.test(invoice.to.slice(2)) && /[a-f]/.test(invoice.to.slice(2));
  if (!isPaymentAddress(invoice.to) || (mixedCase && !isAddress(invoice.to))) throw new Error("Enter a valid receiving address.");
  if (invoice.due && !isDate(invoice.due)) throw new Error("Enter a valid due date.");
  if (!isDate(invoice.issued) || !/^[0-9a-f]{32}$/.test(invoice.id) || !Number.isSafeInteger(invoice.block) || invoice.block <= 0) {
    throw new Error("This invoice link is damaged or incomplete. Ask for a new one.");
  }
  if (invoice.due && invoice.due < invoice.issued) throw new Error("The due date is before the invoice date.");
  return invoice;
}

/** The parts of an invoice someone else may fill in. The receiving address is left out on purpose: a link must not choose who gets paid. */
export type InvoiceDraft = Pick<Invoice, "number" | "from" | "billTo" | "description" | "amount" | "due">;

/** Number and business name may be empty: the form suggests the next number and remembers the name. */
export function checkInvoiceDraft(input: Record<string, unknown>): InvoiceDraft {
  const { number, from, billTo, description, amount, due } = checkInvoice({
    ...input,
    number: text(input.number) || "-",
    from: text(input.from) || "-",
    // Stand-ins for the parts the form adds.
    id: "0".repeat(32), block: 1, to: `0x${"1".repeat(40)}`, issued: "2026-01-01",
  });
  return { number: text(input.number) && number, from: text(input.from) && from, billTo, description, amount, due };
}

export function newInvoiceId() {
  return toHex(crypto.getRandomValues(new Uint8Array(16))).slice(2);
}

/** Changes if any detail changes, so an edited link can never settle the original invoice. */
export function invoiceRef(invoice: Invoice): string {
  const { id, number, from, billTo, description, amount, to, issued, due, block } = invoice;
  return keccak256(toHex(JSON.stringify([1, id, number, from, billTo, description, amount, to.toLowerCase(), issued, due, block]))).slice(2, 34);
}

export const invoiceTag = (invoice: Invoice) => `${INVOICE_TAG_PREFIX}${invoiceRef(invoice)}`;

export function refFromTag(tag: string): string | null {
  const ref = tag.startsWith(INVOICE_TAG_PREFIX) ? tag.slice(INVOICE_TAG_PREFIX.length) : "";
  return /^[0-9a-f]{32}$/.test(ref) ? ref : null;
}

export function createInvoiceLink(origin: string, input: Invoice): string {
  const link = `${new URL("/invoice", origin).toString()}${HASH_KEY}${encodeHashPayload(checkInvoice(input))}`;
  if (link.length > LINK_LIMIT) throw new Error("Shorten the description so the link stays usable.");
  return link;
}

export function parseInvoiceHash(hash: string): Invoice | null {
  return hash.startsWith(HASH_KEY) ? checkInvoice(decodeHashPayload(hash.slice(HASH_KEY.length), LINK_LIMIT)) : null;
}

/** Payments that carry this invoice's code and reached its address. */
export function paymentsFor(invoice: Invoice, payments: readonly InvoicePayment[]) {
  const ref = invoiceRef(invoice);
  const to = invoice.to.toLowerCase();
  return payments.filter((payment) => payment.ref === ref && payment.to.toLowerCase() === to);
}

export type InvoiceStatus = "paid" | "partial" | "overdue" | "unpaid";

export function invoiceStatus(invoice: Invoice, matching: readonly InvoicePayment[], today: string): InvoiceStatus {
  const received = matching.reduce((sum, payment) => sum + BigInt(payment.amount), 0n);
  if (received >= parseUnits(invoice.amount, 18)) return "paid";
  if (received > 0n) return "partial";
  return invoice.due && invoice.due < today ? "overdue" : "unpaid";
}

/** INV-009 becomes INV-010. */
export function nextInvoiceNumber(last: string | undefined): string {
  const match = last?.match(/^(.*?)(\d+)$/);
  if (!match) return "INV-001";
  return `${match[1]}${(BigInt(match[2]) + 1n).toString().padStart(match[2].length, "0")}`.slice(0, LIMITS.number);
}

/** Local calendar date, YYYY-MM-DD. */
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function formatInvoiceDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
