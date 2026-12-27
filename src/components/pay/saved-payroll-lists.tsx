"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PayrollList, PayrollRun } from "@/lib/payroll-lists";

export function describeRun(run: PayrollRun) {
  const date = new Date(run.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const network = run.chain === "Arc_Testnet" ? " on Arc Testnet" : "";
  return run.status === "paid"
    ? `Last paid ${date}, ${run.total} USDC${network}`
    : `Started ${date}${network}, not fully confirmed. Check Activity before paying again`;
}

export function SavedPayrollLists({ lists, activeId, hasDraft, onUse, onDelete }: {
  lists: PayrollList[];
  activeId: string | null;
  /** The form holds payments that loading a list would discard. */
  hasDraft: boolean;
  onUse: (list: PayrollList) => void;
  onDelete: (list: PayrollList) => void;
}) {
  const headingId = useId();
  const [asking, setAsking] = useState<{ id: string; action: "use" | "delete" } | null>(null);

  return (
    <section aria-labelledby={headingId} className="grid min-w-0 gap-3">
      <div>
        <h4 id={headingId} className="text-sm font-medium">Saved lists</h4>
        <p className="money-tool-note mt-1">Kept in this browser for this wallet only.</p>
      </div>
      <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-inset">
        {lists.map((list) => {
          const question = asking?.id === list.id ? asking.action : null;
          return (
            <li key={list.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1 basis-40">
                <p className="break-words font-medium">{list.name}</p>
                <p className="money-tool-note">{list.rows.length} {list.rows.length === 1 ? "recipient" : "recipients"} · {list.total} USDC</p>
                {list.lastRun && <p className={list.lastRun.status === "paid" ? "money-tool-note" : "text-xs text-warning"}>{describeRun(list.lastRun)}</p>}
              </div>
              {question ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => { setAsking(null); (question === "use" ? onUse : onDelete)(list); }}>
                    {question === "use" ? "Replace current payments" : "Delete list"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="secondary" disabled={list.id === activeId && !hasDraft}
                    aria-label={`${list.lastRun ? "Pay again" : "Use list"}: ${list.name}`}
                    onClick={() => (hasDraft ? setAsking({ id: list.id, action: "use" }) : onUse(list))}>
                    {list.id === activeId && !hasDraft ? "Loaded" : list.lastRun ? "Pay again" : "Use list"}
                  </Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Delete list: ${list.name}`} onClick={() => setAsking({ id: list.id, action: "delete" })}>
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
