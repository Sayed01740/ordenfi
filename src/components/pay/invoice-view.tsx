"use client";

import { reportError } from "@/lib/report-error";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Printer } from "lucide-react";
import { formatUnits } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { INVOICE_STATUS } from "@/components/pay/invoice-panel";
import { explorerTxUrl } from "@/lib/arc-chain";
import { formatErrorMessage } from "@/lib/format-error";
import { formatInvoiceDate, invoiceRef, invoiceStatus, invoiceTag, localDate, parseInvoiceHash, paymentsFor, type Invoice, type InvoicePayment } from "@/lib/invoice";
import { fetchInvoicePayments } from "@/lib/invoice-store";
import { receiptPath } from "@/lib/payment-receipt";
import { useWallet } from "@/providers/wallet-provider";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";

const attemptKey = (invoice: Invoice) => `ordenfi_invoice_attempt_${invoiceRef(invoice)}`;
const POLL_MS = 15_000;

/** What the client sees: the invoice, its status on Arc, and one way to pay it. */
export function InvoiceView() {
  const { walletAddress, walletChainId, isThinking, setThinking, updateLiveOperation, addTransaction } = usePilotStore(useShallow((state) => ({ walletAddress: state.walletAddress, walletChainId: state.walletChainId, isThinking: state.isThinking, setThinking: state.setThinking, updateLiveOperation: state.updateLiveOperation, addTransaction: state.addTransaction })));
  const { openConnectModal, switchToArc } = useWallet();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [linkError, setLinkError] = useState("");
  const [payments, setPayments] = useState<InvoicePayment[]>([]);
  const [checked, setChecked] = useState<"checking" | "yes" | "failed">("checking");
  /** A payment the wallet took but Arc has not shown yet. Paying again could pay twice. */
  const [attempt, setAttempt] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = useRef(0);
  const paying = useRef(false);

  useEffect(() => {
    function read() {
      try {
        const parsed = parseInvoiceHash(window.location.hash);
        setInvoice(parsed);
        setLinkError(parsed ? "" : "This link has no invoice in it. Ask the sender for the full link.");
        setPayments([]);
        setChecked("checking");
        setError("");
        next.current = parsed?.block ?? 0;
        setAttempt(parsed ? window.localStorage.getItem(attemptKey(parsed)) : null);
      } catch (error) {
        setInvoice(null);
        setLinkError(formatErrorMessage(error, "This invoice link could not be opened."));
      }
    }
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const check = useCallback(async (target: Invoice): Promise<InvoicePayment[]> => {
    const found = await fetchInvoicePayments(next.current || target.block);
    next.current = found.next;
    const matching = paymentsFor(target, found.payments);
    setPayments((current) => [...current, ...matching.filter((p) => !current.some((c) => c.txHash === p.txHash))]);
    setChecked("yes");
    return matching;
  }, []);

  const status = invoice ? invoiceStatus(invoice, payments, localDate()) : "unpaid";
  const paid = status === "paid";

  useEffect(() => {
    if (!invoice || paid) return;
    let stopped = false;
    const run = () => check(invoice).catch(() => { if (!stopped) setChecked((current) => (current === "yes" ? current : "failed")); });
    void run();
    const timer = window.setInterval(() => { if (!document.hidden) void run(); }, POLL_MS);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [invoice, paid, check]);

  function remember(target: Invoice, value: string | null) {
    setAttempt(value);
    try {
      if (value) window.localStorage.setItem(attemptKey(target), value);
      else window.localStorage.removeItem(attemptKey(target));
    } catch {
      // The message on screen still warns about it.
    }
  }

  async function pay() {
    if (!invoice || !walletAddress || paying.current || isThinking) return;
    paying.current = true;
    setConfirming(false);
    setBusy(true);
    setError("");
    setThinking(true, { title: "Invoice", amount: invoice.amount, token: "USDC" });
    try {
      // Someone else may have paid since the page opened.
      if ((await check(invoice).catch(() => [])).length) return;
      const { executeInvoicePayment } = await import("@/lib/client-actions");
      const tx = await executeInvoicePayment({
        amount: invoice.amount, recipient: invoice.to, label: `Invoice ${invoice.number}`, tag: invoiceTag(invoice), fromAddress: walletAddress, onStatus: updateLiveOperation,
      });
      addTransaction(tx);
      if (tx.status === "error") setError(tx.message || "The payment failed on Arc. No USDC was sent.");
      else {
        remember(invoice, tx.txHash || "sent");
        await check(invoice).catch(() => []);
      }
    } catch (error) {
      reportError("invoice", error);
      const message = formatErrorMessage(error, "Payment failed. Check your wallet activity before trying again.");
      if (/did not return a valid transaction hash/i.test(message)) remember(invoice, "sent");
      setError(message);
    } finally {
      paying.current = false;
      setBusy(false);
      setThinking(false);
    }
  }

  if (!invoice) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="page-title sweep">Invoice</h1>
        {linkError && <p role="alert" className="mt-3 text-sm text-warning">{linkError}</p>}
      </div>
    );
  }

  const ownWallet = walletAddress?.toLowerCase() === invoice.to.toLowerCase();
  const wrongNetwork = Boolean(walletAddress) && walletChainId !== 5042;
  const received = formatUnits(payments.reduce((sum, p) => sum + BigInt(p.amount), 0n), 18);
  const pending = Boolean(attempt) && !paid;
  const hasHash = /^0x[0-9a-fA-F]{64}$/.test(attempt ?? "");

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
      <article className="print-sheet money-tool-flow surface-card p-5 sm:p-7">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold">Invoice {invoice.number}</h1>
            <p className="mt-1 break-words text-muted-foreground">From {invoice.from}</p>
          </div>
          {checked === "yes" || paid
            ? <Badge variant={INVOICE_STATUS[status].variant}>{INVOICE_STATUS[status].label}</Badge>
            : <span role="status" className="text-sm text-muted-foreground">{checked === "checking" ? "Checking Arc…" : "Status unknown"}</span>}
        </header>

        <p className="money-tool-amount break-all">{invoice.amount} <span className="text-base font-medium">USDC</span></p>

        <dl className="money-tool-inset grid gap-3 text-sm sm:grid-cols-2">
          {invoice.billTo && <div className="min-w-0"><dt className="money-tool-label">Billed to</dt><dd className="break-words">{invoice.billTo}</dd></div>}
          <div><dt className="money-tool-label">Invoice date</dt><dd>{formatInvoiceDate(invoice.issued)}</dd></div>
          {invoice.due && <div><dt className="money-tool-label">Due date</dt><dd>{formatInvoiceDate(invoice.due)}</dd></div>}
          <div><dt className="money-tool-label">Network</dt><dd>Arc Mainnet</dd></div>
          <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">{paid ? "Paid to" : "Pay to"}</dt><dd className="break-all font-mono text-xs">{invoice.to}</dd></div>
          {invoice.description && <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">For</dt><dd className="whitespace-pre-wrap break-words">{invoice.description}</dd></div>}
        </dl>

        {payments.map((payment) => (
          <p key={payment.txHash} className="break-words text-sm">
            {formatUnits(BigInt(payment.amount), 18)} USDC paid on {formatInvoiceDate(payment.paidAt)}.{" "}
            <a className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline" href={explorerTxUrl(payment.txHash, 5042)} target="_blank" rel="noreferrer">
              View transaction <ArrowUpRight aria-hidden="true" className="size-3" />
            </a>{" "}
            <a className="text-accent underline-offset-2 hover:underline print:hidden" href={receiptPath({ hash: payment.txHash, network: "Arc_Mainnet", to: payment.to })} target="_blank" rel="noreferrer">Receipt</a>
          </p>
        ))}

        {!paid && (
          <div className="grid gap-3 print:hidden">
            {!pending && <p className="money-tool-note">The sender wrote these details and Ordenfi has not checked who they are. Confirm the address with them before you pay.</p>}
            {status === "partial" && <p className="text-sm text-warning">{received} of {invoice.amount} USDC has arrived. Agree the rest with the sender.</p>}
            {checked === "failed" && <p role="status" className="text-sm text-warning">Arc did not respond, so this page cannot tell whether the invoice is already paid.</p>}
            {pending && (
              <div role="status" className="grid gap-2 text-sm text-warning">
                <p>
                  You already sent a payment for this invoice and Arc has not confirmed it here yet. Do not pay again.{" "}
                  {hasHash && <a className="text-accent underline-offset-2 hover:underline" href={explorerTxUrl(attempt!, 5042)} target="_blank" rel="noreferrer">View transaction</a>}
                </p>
                {!busy && <Button type="button" size="sm" variant="ghost" className="justify-self-start" onClick={() => remember(invoice, null)}>My wallet shows it was not sent</Button>}
              </div>
            )}
            {error && <p role="alert" className="break-words text-sm text-danger">{error}</p>}
            {ownWallet && <p className="text-sm text-muted-foreground">This invoice pays the wallet you are connected with.</p>}
            {!pending && status !== "partial" && (
              !walletAddress ? <Button type="button" className="money-tool-primary" onClick={openConnectModal}>Connect wallet to pay</Button>
                : wrongNetwork ? <Button type="button" className="money-tool-primary" onClick={() => void switchToArc(5042).catch((e: unknown) => setError(formatErrorMessage(e, "Switch to Arc Mainnet in your wallet.")))}>Switch to Arc Mainnet</Button>
                  : <Button type="button" className="money-tool-primary" disabled={ownWallet || busy || isThinking || checked === "checking"} onClick={() => setConfirming(true)}>{busy ? "Waiting for payment…" : `Pay ${invoice.amount} USDC`}</Button>
            )}
          </div>
        )}
        {paid && <Button type="button" variant="outline" className="justify-self-start print:hidden" onClick={() => window.print()}><Printer aria-hidden="true" className="size-4" /> Print or save as PDF</Button>}
      </article>
      <ConfirmDialog open={confirming} title="Review invoice payment" summary={`Send ${invoice.amount} USDC to ${invoice.to} on Arc Mainnet for invoice ${invoice.number} from ${invoice.from}.`} mode="live" busy={busy} onCancel={() => setConfirming(false)} onConfirm={() => void pay()} />
    </div>
  );
}
