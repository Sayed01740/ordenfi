import { reviewBatchRows, type BatchOutcome } from "@/lib/batch-import";
import type { PayrollRecipient } from "@/types";

/**
 * Recipient lists kept in this browser, separately for each wallet. Nothing is sent to a server.
 * `check` means a payment may have gone out, so the user must look before paying again.
 */
export type PayrollRun = { at: string; total: string; chain: "Arc_Mainnet" | "Arc_Testnet"; status: "paid" | "check" };
export type PayrollList = { id: string; name: string; rows: PayrollRecipient[]; total: string; lastRun?: PayrollRun };

export const PAYROLL_LIST_LIMIT = 50;
const keyFor = (wallet: string) => `ordenfi_payroll_lists_v1_${wallet.toLowerCase()}`;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function readRun(value: unknown): PayrollRun | undefined {
  const run = value as Partial<PayrollRun> | null | undefined;
  if (!run || typeof run.at !== "string" || Number.isNaN(Date.parse(run.at)) || typeof run.total !== "string") return undefined;
  if (run.chain !== "Arc_Mainnet" && run.chain !== "Arc_Testnet") return undefined;
  return { at: run.at, total: run.total, chain: run.chain, status: run.status === "paid" ? "paid" : "check" };
}

export function loadPayrollLists(wallet: string): PayrollList[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(wallet)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): PayrollList[] => {
      if (!item || typeof item.id !== "string" || typeof item.name !== "string" || !Array.isArray(item.rows)) return [];
      const text = (value: unknown) => (typeof value === "string" ? value : "");
      const review = reviewBatchRows(
        item.rows.map((row: Partial<PayrollRecipient> | null) => ({ address: text(row?.address), amountUsdc: text(row?.amountUsdc), label: text(row?.label) })),
      );
      if (!review.rows.length || review.issues.length) return [];
      return [{ id: item.id, name: item.name, rows: review.rows, total: review.total, lastRun: readRun(item.lastRun) }];
    });
  } catch {
    return [];
  }
}

function store(wallet: string, lists: PayrollList[]) {
  try {
    window.localStorage.setItem(keyFor(wallet), JSON.stringify(lists));
  } catch {
    throw new Error("This browser could not save the list. Free up storage or leave private browsing, then try again.");
  }
}

export function findPayrollList(lists: readonly PayrollList[], name: string) {
  return lists.find((list) => sameName(list.name, name));
}

/** Saves under `name`, replacing the list that already has it. Reads storage first so another tab's change is kept. */
export function savePayrollList(wallet: string, name: string, rows: readonly PayrollRecipient[]): PayrollList {
  const review = reviewBatchRows(rows);
  if (!name.trim()) throw new Error("Name this list.");
  if (!review.rows.length || review.issues.length) throw new Error("Correct the payments before saving the list.");
  const lists = loadPayrollLists(wallet);
  const existing = findPayrollList(lists, name);
  if (!existing && lists.length >= PAYROLL_LIST_LIMIT) throw new Error(`You can save up to ${PAYROLL_LIST_LIMIT} lists. Delete one first.`);
  const saved: PayrollList = { id: existing?.id ?? crypto.randomUUID(), name: name.trim(), rows: review.rows, total: review.total, lastRun: existing?.lastRun };
  store(wallet, [saved, ...lists.filter((list) => list.id !== saved.id)]);
  return saved;
}

export function deletePayrollList(wallet: string, id: string) {
  store(wallet, loadPayrollLists(wallet).filter((list) => list.id !== id));
}

export function setPayrollListRun(wallet: string, id: string, lastRun: PayrollRun | undefined) {
  store(wallet, loadPayrollLists(wallet).map((list) => (list.id === id ? { ...list, lastRun } : list)));
}

/** Null when nothing can have left the wallet. */
export function payrollRunStatus(outcomes: readonly BatchOutcome[]): PayrollRun["status"] | null {
  if (outcomes.length && outcomes.every((outcome) => outcome.status === "confirmed")) return "paid";
  return outcomes.some((outcome) => ["confirmed", "awaiting_wallet", "needs_review"].includes(outcome.status)) ? "check" : null;
}

export type PayrollContact = { name: string; address: string };

/** People from the saved lists, once per address. */
export function payrollContacts(lists: readonly PayrollList[]): PayrollContact[] {
  const contacts = new Map<string, PayrollContact>();
  for (const { rows } of lists) {
    for (const { label, address } of rows) {
      const key = address.toLowerCase();
      if (label && !contacts.has(key)) contacts.set(key, { name: label, address });
    }
  }
  return [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The saved address when a known name is about to be paid at one it was never saved with. */
export function changedContactAddress(contacts: readonly PayrollContact[], row: PayrollRecipient): string | null {
  const address = row.address.trim().toLowerCase();
  if (!address || !row.label.trim()) return null;
  const known = contacts.filter((contact) => sameName(contact.name, row.label));
  return known.length && !known.some((contact) => contact.address.toLowerCase() === address) ? known[0].address : null;
}
