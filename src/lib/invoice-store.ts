import { checkInvoice, paymentsFor, type Invoice, type InvoicePayment } from "@/lib/invoice";

/** Invoices made in this browser, per wallet. `next` is the block their payment search continues from. */
export type SavedInvoice = { invoice: Invoice; payments: InvoicePayment[]; next: number };

export const INVOICE_LIMIT = 200;
const keyFor = (wallet: string) => `ordenfi_invoices_v1_${wallet.toLowerCase()}`;

export function loadInvoices(wallet: string): SavedInvoice[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(wallet)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): SavedInvoice[] => {
      try {
        const invoice = checkInvoice(item?.invoice);
        const payments = Array.isArray(item.payments) ? paymentsFor(invoice, item.payments).filter((p) => /^\d+$/.test(p.amount) && typeof p.txHash === "string") : [];
        return [{ invoice, payments, next: Number.isSafeInteger(item.next) ? Math.max(item.next, invoice.block) : invoice.block }];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function store(wallet: string, invoices: SavedInvoice[]) {
  try {
    window.localStorage.setItem(keyFor(wallet), JSON.stringify(invoices));
  } catch {
    throw new Error("This browser could not save the invoice. Free up storage or leave private browsing, then try again.");
  }
}

export function saveInvoice(wallet: string, input: Invoice): SavedInvoice {
  const invoice = checkInvoice(input);
  const invoices = loadInvoices(wallet);
  if (invoices.some((item) => item.invoice.number.toLowerCase() === invoice.number.toLowerCase())) throw new Error(`You already have an invoice numbered ${invoice.number}. Use a new number.`);
  if (invoices.length >= INVOICE_LIMIT) throw new Error(`This browser holds up to ${INVOICE_LIMIT} invoices. Delete old ones first.`);
  const saved = { invoice, payments: [], next: invoice.block };
  store(wallet, [saved, ...invoices]);
  return saved;
}

export function deleteInvoice(wallet: string, id: string) {
  store(wallet, loadInvoices(wallet).filter((item) => item.invoice.id !== id));
}

/** Adds newly found payments. `next` must cover every open invoice that was searched. */
export function recordInvoicePayments(wallet: string, ids: ReadonlySet<string>, found: readonly InvoicePayment[], next: number) {
  store(
    wallet,
    loadInvoices(wallet).map((item) => {
      if (!ids.has(item.invoice.id)) return item;
      const known = new Set(item.payments.map((p) => p.txHash));
      return { ...item, payments: [...item.payments, ...paymentsFor(item.invoice, found).filter((p) => !known.has(p.txHash))], next: Math.max(item.next, next) };
    }),
  );
}

/** Reads the chain in pages until it reaches the head. Throws if it cannot. */
export async function fetchInvoicePayments(from: number): Promise<{ payments: InvoicePayment[]; next: number }> {
  const payments: InvoicePayment[] = [];
  let next = from;
  for (let page = 0; page < 60; page++) {
    const res = await fetch(`/api/invoices/payments?from=${next}`, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error("Could not read payments from Arc. Try again shortly.");
    const data = (await res.json()) as { payments: InvoicePayment[]; next: number; complete: boolean };
    payments.push(...data.payments);
    next = data.next;
    if (data.complete) return { payments, next };
  }
  throw new Error("Payment search is taking too long. Try again shortly.");
}
