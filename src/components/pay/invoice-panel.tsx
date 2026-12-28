"use client";

import { reportError } from "@/lib/report-error";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy, RefreshCw, Trash2 } from "lucide-react";
import { formatUnits } from "viem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { explorerTxUrl } from "@/lib/arc-chain";
import { arcPublicClient } from "@/lib/dapp/erc20";
import { formatErrorMessage } from "@/lib/format-error";
import { checkInvoice, createInvoiceLink, formatInvoiceDate, invoiceStatus, localDate, newInvoiceId, nextInvoiceNumber, type InvoiceStatus } from "@/lib/invoice";
import { deleteInvoice, fetchInvoicePayments, loadInvoices, recordInvoicePayments, saveInvoice, type SavedInvoice } from "@/lib/invoice-store";
import { receiptPath } from "@/lib/payment-receipt";
import { useWallet } from "@/providers/wallet-provider";
import { usePilotStore } from "@/store/pilot-store";
import type { InvoiceFormDraft } from "@/lib/action-draft";

const POLL_MS = 30_000;
export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  paid: { label: "Paid", variant: "success" },
  partial: { label: "Partly paid", variant: "warning" },
  overdue: { label: "Overdue", variant: "danger" },
  unpaid: { label: "Unpaid", variant: "default" },
};

/** Make invoices and see which ones Arc shows as paid. */
export function InvoicePanel({ initialDraft }: { initialDraft?: InvoiceFormDraft } = {}) {
  const walletAddress = usePilotStore((state) => state.walletAddress);
  const { openConnectModal } = useWallet();
  const [invoices, setInvoices] = useState<SavedInvoice[]>([]);
  const [from, setFrom] = useState(initialDraft?.from ?? "");
  const [billTo, setBillTo] = useState(initialDraft?.billTo ?? "");
  const [number, setNumber] = useState(initialDraft?.number ?? "");
  const [amount, setAmount] = useState(initialDraft?.amount ?? "");
  const [due, setDue] = useState(initialDraft?.due ?? "");
  const [description, setDescription] = useState(initialDraft?.description ?? "");
  const [address, setAddress] = useState("");
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [checkError, setCheckError] = useState("");
  const [copied, setCopied] = useState("");
  const [created, setCreated] = useState("");
  const [showDraftNote, setShowDraftNote] = useState(Boolean(initialDraft));
  const [deleting, setDeleting] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const busyCheck = useRef(false);
  const id = useId();
  const suggestedNumber = nextInvoiceNumber(invoices[0]?.invoice.number);
  const today = localDate();

  const refresh = useCallback(() => setInvoices(walletAddress ? loadInvoices(walletAddress) : []), [walletAddress]);

  const checkPayments = useCallback(async () => {
    if (!walletAddress || busyCheck.current) return;
    const open = loadInvoices(walletAddress).filter((item) => invoiceStatus(item.invoice, item.payments, localDate()) !== "paid");
    if (!open.length) return;
    busyCheck.current = true;
    setChecking(true);
    try {
      const found = await fetchInvoicePayments(Math.min(...open.map((item) => item.next)));
      recordInvoicePayments(walletAddress, new Set(open.map((item) => item.invoice.id)), found.payments, found.next);
      setCheckError("");
    } catch (error) {
      reportError("invoice", error);
      setCheckError(formatErrorMessage(error, "Could not read payments from Arc. Try again shortly."));
    } finally {
      busyCheck.current = false;
      setChecking(false);
      refresh();
    }
  }, [walletAddress, refresh]);

  useEffect(() => {
    refresh();
    setFrom((current) => current || (walletAddress ? loadInvoices(walletAddress)[0]?.invoice.from ?? "" : ""));
    void checkPayments();
    // The panel stays mounted while another tool is open, so poll only when it can be seen.
    const timer = window.setInterval(() => {
      if (!document.hidden && panel.current?.getClientRects().length) void checkPayments();
    }, POLL_MS);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", refresh);
    };
  }, [walletAddress, refresh, checkPayments]);

  async function copyLink(item: SavedInvoice["invoice"]): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(createInvoiceLink(window.location.origin, item));
      setCopied(item.id);
      return true;
    } catch {
      return false;
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!walletAddress) { openConnectModal(); return; }
    if (creating) return;
    setCreating(true);
    setError("");
    setCreated("");
    try {
      const details = {
        id: newInvoiceId(), number: number.trim() || suggestedNumber, from, billTo, description, amount: amount.trim(), to: address.trim() || walletAddress, issued: today, due, block: 1,
      };
      // Report form mistakes before asking the network for anything.
      createInvoiceLink(window.location.origin, details);
      let head: bigint;
      try {
        head = await arcPublicClient(true).getBlockNumber();
      } catch {
        throw new Error("Arc did not respond. Try again shortly.");
      }
      // RPC nodes can trail each other, so start a little earlier.
      const { invoice } = saveInvoice(walletAddress, checkInvoice({ ...details, block: Number(head) - 100 }));
      refresh();
      setShowDraftNote(false);
      setNumber("");
      setBillTo("");
      setAmount("");
      setDue("");
      setDescription("");
      // Some browsers refuse to copy after a network wait. The invoice exists either way.
      setCreated((await copyLink(invoice)) ? `${invoice.number} is ready and its link is copied.` : `${invoice.number} is ready. Use Copy link below to send it.`);
    } catch (error) {
      setError(formatErrorMessage(error, "Could not create the invoice."));
    } finally {
      setCreating(false);
    }
  }

  function remove(invoiceId: string) {
    if (!walletAddress) return;
    try {
      deleteInvoice(walletAddress, invoiceId);
    } catch (error) {
      setError(formatErrorMessage(error, "Could not delete the invoice."));
    }
    setDeleting("");
    refresh();
  }

  const field = (key: string, label: string, control: React.ReactNode) => (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={`${id}-${key}`} className="money-tool-label">{label}</label>
      {control}
    </div>
  );

  return (
    <div ref={panel} className="money-tool-flow @container">
      <form onSubmit={(event) => void create(event)} className="grid min-w-0 gap-3" noValidate>
        {showDraftNote && <p className="money-tool-note">Assistant draft. The invoice is not created yet. Check the details and the receiving address first.</p>}
        <div className="grid min-w-0 gap-3 @min-[28rem]:grid-cols-2">
          {field("from", "Your name or business", <Input id={`${id}-from`} maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} />)}
          {field("bill", "Client name (optional)", <Input id={`${id}-bill`} maxLength={80} value={billTo} onChange={(e) => setBillTo(e.target.value)} />)}
          {field("number", "Invoice number", <Input id={`${id}-number`} maxLength={40} value={number} placeholder={suggestedNumber} onChange={(e) => setNumber(e.target.value)} />)}
          {field("amount", "Amount (USDC)", <Input id={`${id}-amount`} inputMode="decimal" className="tabular-nums" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />)}
          {field("due", "Due date (optional)", <Input id={`${id}-due`} type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} />)}
          {field("address", "Receiving address", <Input id={`${id}-address`} className="font-mono" spellCheck={false} autoComplete="off" autoCapitalize="none" placeholder={walletAddress || "0x…"} value={address} onChange={(e) => setAddress(e.target.value)} />)}
        </div>
        {field("description", "What it is for (optional)", (
          <textarea id={`${id}-description`} rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)}
            className="money-tool-control w-full resize-y text-sm focus-visible:outline-2 focus-visible:outline-accent" />
        ))}
        <p className="money-tool-note">Paid in USDC on Arc Mainnet. The details are inside the link, so anyone with the link can read them.</p>
        {error && <p role="alert" className="break-words text-sm text-danger">{error}</p>}
        {created && <p role="status" className="break-words text-sm text-success">{created}</p>}
        <Button type="submit" className="money-tool-primary" disabled={creating}>
          {!walletAddress ? "Connect wallet to create" : creating ? "Creating…" : "Create invoice and copy link"}
        </Button>
      </form>

      {walletAddress && invoices.length > 0 && (
        <section aria-labelledby={`${id}-list`} className="money-tool-section grid min-w-0 gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 id={`${id}-list`} className="text-sm font-medium">Your invoices</h4>
              <p className="money-tool-note mt-1">Kept in this browser for this wallet only.</p>
            </div>
            <Button type="button" size="sm" variant="outline" disabled={checking} onClick={() => void checkPayments()}>
              <RefreshCw aria-hidden="true" className={`size-3.5 ${checking ? "animate-spin motion-reduce:animate-none" : ""}`} /> {checking ? "Checking…" : "Check payments"}
            </Button>
          </div>
          {checkError && <p role="alert" className="text-sm text-warning">{checkError}</p>}
          <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-inset">
            {invoices.map(({ invoice, payments }) => {
              const status = invoiceStatus(invoice, payments, today);
              const last = payments[payments.length - 1];
              const received = formatUnits(payments.reduce((sum, p) => sum + BigInt(p.amount), 0n), 18);
              return (
                <li key={invoice.id} className="grid min-w-0 gap-2 px-3 py-2.5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{invoice.number}{invoice.billTo && ` · ${invoice.billTo}`}</p>
                      <p className="money-tool-note">{invoice.amount} USDC{invoice.due && status !== "paid" && ` · due ${formatInvoiceDate(invoice.due)}`}</p>
                    </div>
                    <Badge variant={INVOICE_STATUS[status].variant}>{INVOICE_STATUS[status].label}</Badge>
                  </div>
                  {last && (
                    <p className="money-tool-note">
                      Received {received} USDC{payments.length > 1 && ` in ${payments.length} payments`} · {formatInvoiceDate(last.paidAt)} ·{" "}
                      <a className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline" href={explorerTxUrl(last.txHash, 5042)} target="_blank" rel="noreferrer">
                        View transaction <ArrowUpRight aria-hidden="true" className="size-3" />
                      </a>{" "}·{" "}
                      <a className="text-accent underline-offset-2 hover:underline" href={receiptPath({ hash: last.txHash, network: "Arc_Mainnet", to: last.to })} target="_blank" rel="noreferrer">Receipt</a>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {deleting === invoice.id ? (
                      <>
                        <Button type="button" size="sm" variant="outline" onClick={() => remove(invoice.id)}>Delete invoice</Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting("")}>Cancel</Button>
                      </>
                    ) : (
                      <>
                        <Button type="button" size="sm" variant="secondary" aria-label={`Copy link for ${invoice.number}`} onClick={() => void copyLink(invoice).then((ok) => setError(ok ? "" : "Could not copy. Open the invoice and copy its address instead."))}>
                          {copied === invoice.id ? <Check aria-hidden="true" className="size-3.5" /> : <Copy aria-hidden="true" className="size-3.5" />}
                          {copied === invoice.id ? "Link copied" : "Copy link"}
                        </Button>
                        <a className="rounded px-2 py-1 text-sm text-accent underline-offset-2 hover:underline" href={createInvoiceLink(window.location.origin, invoice)} target="_blank" rel="noreferrer" aria-label={`Open ${invoice.number}`}>Open</a>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Delete ${invoice.number}`} onClick={() => setDeleting(invoice.id)}>
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                  {deleting === invoice.id && status !== "paid" && <p className="text-xs text-warning">The client can still pay with the link, but you will no longer see it here.</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
