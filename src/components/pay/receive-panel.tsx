"use client";

import { useEffect, useState } from "react";
import { InvoicePanel } from "@/components/pay/invoice-panel";
import { QrPayCard } from "@/components/pay/qr-pay";
import type { InvoiceFormDraft } from "@/lib/action-draft";

const MODES = [{ id: "link", label: "Payment link" }, { id: "invoice", label: "Invoice" }] as const;

/** Both forms stay mounted so switching does not lose what was typed. */
export function ReceivePanel({ invoiceDraft }: { invoiceDraft?: { plan: InvoiceFormDraft; revision: number } | null }) {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("link");
  useEffect(() => {
    if (invoiceDraft) setMode("invoice");
  }, [invoiceDraft]);
  return (
    <div className="grid min-w-0 gap-4">
      <div role="group" aria-label="Request type" className="inline-flex justify-self-start rounded-xl border border-border bg-inset p-1 text-sm">
        {MODES.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
            className={`min-h-10 rounded-lg px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${mode === id ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>
      <div hidden={mode !== "link"}><QrPayCard embedded /></div>
      <div hidden={mode !== "invoice"}><InvoicePanel key={invoiceDraft?.revision ?? 0} initialDraft={invoiceDraft?.plan} /></div>
    </div>
  );
}
