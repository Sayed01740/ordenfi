"use client";

import { reportError } from "@/lib/report-error";
import { useCallback, useEffect, useId, useState } from "react";
import { ArrowUpRight, Printer } from "lucide-react";
import { formatUnits } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { explorerTxUrl } from "@/lib/arc-chain";
import { formatErrorMessage } from "@/lib/format-error";
import { fetchChainReceipt, formatFee, parseReceiptHash, readPayment, receiptPath, type ChainReceipt, type ReceiptLink } from "@/lib/payment-receipt";
import { usePilotStore } from "@/store/pilot-store";

const NETWORK_LABEL = { Arc_Mainnet: "Arc Mainnet", Arc_Testnet: "Arc Testnet" } as const;

/** A receipt read from Arc each time it opens, so a link cannot claim a payment that did not happen. */
export function ReceiptView() {
  const transactions = usePilotStore((state) => state.transactions);
  const [link, setLink] = useState<ReceiptLink | null>(null);
  const [receipt, setReceipt] = useState<ChainReceipt | null>(null);
  const [problem, setProblem] = useState("");
  const [canRetry, setCanRetry] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const noteId = useId();

  const load = useCallback(async (target: ReceiptLink) => {
    setProblem("");
    setCanRetry(false);
    try {
      const found = await fetchChainReceipt(target.hash, target.network);
      if (found) setReceipt(found);
      else {
        setProblem(`${NETWORK_LABEL[target.network]} has no transaction with this hash. If it was just sent, try again in a moment.`);
        setCanRetry(true);
      }
    } catch (error) {
      reportError("receipt", error);
      setProblem(formatErrorMessage(error, "Could not read Arc. Try again shortly."));
      setCanRetry(true);
    }
  }, []);

  useEffect(() => {
    function open() {
      const parsed = parseReceiptHash(window.location.hash);
      setLink(parsed);
      setReceipt(null);
      setNote(null);
      if (parsed) void load(parsed);
      else setProblem("This receipt link is damaged or incomplete. Ask for a new one.");
    }
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [load]);

  const payment = receipt && readPayment(receipt);
  const recipients = payment?.recipients.filter(({ address }) => !link?.to || address === link.to) ?? [];
  const mine = payment && recipients.length > 0;

  if (!link || !receipt || !mine) {
    const message = problem || (!receipt ? "" : !receipt.success ? "This transaction failed on Arc, so no payment was made." : payment ? "This payment did not go to the address in the link." : "This transaction is not a simple payment, so it has no receipt.");
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Payment receipt</h1>
        {message ? <p role="alert" className="mt-3 text-sm text-warning">{message}</p> : <p role="status" className="mt-3 text-sm text-muted-foreground">Reading Arc…</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {canRetry && link && <Button type="button" variant="outline" onClick={() => void load(link)}>Try again</Button>}
          {link && message && <a className="text-sm text-accent underline-offset-2 hover:underline" href={explorerTxUrl(link.hash, link.network)} target="_blank" rel="noreferrer">View transaction</a>}
        </div>
      </div>
    );
  }

  const amount = (value: bigint) => formatUnits(value, payment.decimals);
  const total = recipients.reduce((sum, recipient) => sum + recipient.amount, 0n);
  // An unknown token is named by its address, which is too long to sit beside the amount.
  const longToken = payment.token.startsWith("0x");
  const saved = transactions.find((tx) => tx.txHash?.toLowerCase() === receipt.hash)?.recipientLabel ?? "";
  const shownNote = note ?? saved;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
      <article className="print-sheet money-tool-flow rounded-2xl border border-border bg-card p-5 sm:p-7">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">Payment receipt</h1>
            <p className="mt-1 text-muted-foreground">{new Date(receipt.time).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</p>
          </div>
          <Badge variant="success">Confirmed on Arc</Badge>
        </header>

        <p className="money-tool-amount break-all">{amount(total)} {!longToken && <span className="text-base font-medium">{payment.token}</span>}</p>

        <dl className="money-tool-inset grid gap-3 text-sm sm:grid-cols-2">
          {shownNote.trim() && <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">Note</dt><dd className="break-words">{shownNote}</dd></div>}
          <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">Paid by</dt><dd className="break-all font-mono text-xs">{payment.payer}</dd></div>
          {recipients.length === 1 && <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">Paid to</dt><dd className="break-all font-mono text-xs">{recipients[0].address}</dd></div>}
          {longToken && <div className="min-w-0 sm:col-span-2"><dt className="money-tool-label">Token contract (not one Ordenfi knows)</dt><dd className="break-all font-mono text-xs">{payment.token}</dd></div>}
          <div><dt className="money-tool-label">Network</dt><dd>{NETWORK_LABEL[link.network]}</dd></div>
          {!link.to && <div><dt className="money-tool-label">Network fee</dt><dd className="break-all">{formatFee(receipt.fee)} USDC</dd></div>}
          <div className="min-w-0 sm:col-span-2">
            <dt className="money-tool-label">Transaction</dt>
            <dd className="break-all font-mono text-xs">
              {receipt.hash}{" "}
              <a className="inline-flex items-center gap-1 font-sans text-accent underline-offset-2 hover:underline print:hidden" href={explorerTxUrl(receipt.hash, link.network)} target="_blank" rel="noreferrer">
                View <ArrowUpRight aria-hidden="true" className="size-3" />
              </a>
            </dd>
          </div>
        </dl>

        {recipients.length > 1 && (
          <section aria-label="Recipients" className="grid gap-2">
            <h2 className="text-sm font-medium">{recipients.length} recipients</h2>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {recipients.map(({ address, amount: value }) => (
                <li key={address} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
                  <span className="min-w-0 break-all font-mono text-xs">{address}</span>
                  <span className="flex items-center gap-3 tabular-nums">
                    {amount(value)} {!longToken && payment.token}
                    <a className="text-accent underline-offset-2 hover:underline print:hidden" href={receiptPath({ ...link, to: address })} aria-label={`Separate receipt for ${address}`}>Separate receipt</a>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid gap-3 print:hidden">
          <div className="grid gap-1.5">
            <label htmlFor={noteId} className="money-tool-label">Note to print (optional)</label>
            <Input id={noteId} maxLength={200} value={shownNote} onChange={(event) => setNote(event.target.value)} />
            <p className="money-tool-note">Everything else is read from Arc. The note is yours and is not part of the link.</p>
          </div>
          <Button type="button" className="justify-self-start" onClick={() => window.print()}><Printer aria-hidden="true" className="size-4" /> Print or save as PDF</Button>
        </div>
      </article>
    </div>
  );
}
