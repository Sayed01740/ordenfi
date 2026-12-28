"use client";

import { reportError } from "@/lib/report-error";
import { useEffect, useId, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getEscrowAddress } from "@/lib/dapp/tokens";
import { formatErrorMessage } from "@/lib/format-error";
import { loadInvoices, type SavedInvoice } from "@/lib/invoice-store";
import { fetchChainReceipt } from "@/lib/payment-receipt";
import { loadPayrollLists, payrollContacts } from "@/lib/payroll-lists";
import { buildStatement, statementCsv, statementMonths, statementSources } from "@/lib/statement";
import { usePilotStore } from "@/store/pilot-store";

const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function download(name: string, csv: string) {
  // The mark at the start makes Excel read names in any language correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** A month of this wallet's Ordenfi activity as a spreadsheet for bookkeeping. */
export function StatementExport({ wallet }: { wallet: string }) {
  const transactions = usePilotStore((state) => state.transactions);
  const [invoices, setInvoices] = useState<SavedInvoice[]>([]);
  const [month, setMonth] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const id = useId();

  useEffect(() => setInvoices(loadInvoices(wallet)), [wallet]);
  const months = useMemo(() => statementMonths(statementSources(transactions, invoices)), [transactions, invoices]);
  const selected = months.includes(month) ? month : months[0];

  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult("");
    setProgress("Reading Arc…");
    try {
      const names = new Map(payrollContacts(loadPayrollLists(wallet)).map((c) => [c.address.toLowerCase(), c.name]));
      const saved = loadInvoices(wallet);
      for (const { invoice, payments } of saved) if (invoice.billTo) for (const p of payments) names.set(p.payer.toLowerCase(), invoice.billTo);
      names.set(getEscrowAddress(true).toLowerCase(), "Ordenfi escrow");
      const { rows, missing } = await buildStatement({
        wallet,
        month: selected,
        sources: statementSources(transactions, saved),
        names,
        read: (hash) => fetchChainReceipt(hash, "Arc_Mainnet"),
        onProgress: (done, total) => setProgress(`Reading Arc… ${done} of ${total}`),
      });
      const skipped = missing ? ` ${missing} could not be found on Arc and ${missing === 1 ? "is" : "are"} not included.` : "";
      if (!rows.length) {
        setResult(`Nothing to export for ${monthLabel(selected)}.${skipped}`);
        return;
      }
      download(`ordenfi-${selected}-${wallet.slice(0, 6)}${wallet.slice(-4)}.csv`, statementCsv(rows, window.location.origin));
      const count = new Set(rows.map((row) => row.hash)).size;
      setResult(`Saved ${count} transaction${count === 1 ? "" : "s"} for ${monthLabel(selected)}.${skipped}`);
    } catch (error) {
      reportError("statement", error);
      setError(`No file was saved. ${formatErrorMessage(error, "Could not read Arc. Try again shortly.")}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <div className="grid gap-2 rounded-xl border border-border bg-muted/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium">Monthly statement</label>
        <select id={id} value={selected} disabled={busy} onChange={(event) => { setMonth(event.target.value); setResult(""); setError(""); }} className="money-tool-control min-h-10 text-sm">
          {months.map((value) => <option key={value} value={value}>{monthLabel(value)}</option>)}
        </select>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void save()}>
          <Download aria-hidden="true" className="size-3.5" /> {busy ? progress : "Download CSV"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Payments, swaps, bridges and fees made in Ordenfi on Arc Mainnet, plus paid invoices. Months are in UTC. Other transfers in this wallet are not included.</p>
      {result && <p role="status" className="text-sm text-success">{result}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
