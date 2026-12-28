"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Row = { id: string; source: string; message: string; stack: string | null; path: string | null; release: string | null; count: number; firstSeen: string; lastSeen: string };

const PROBLEMS: Record<number, string> = {
  401: "Connect your wallet and sign in, then refresh.",
  403: "This wallet cannot read the error list.",
  503: "The database is not available right now.",
};

export function ErrorList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/errors", { cache: "no-store" });
      if (!response.ok) {
        setRows(null);
        setProblem(PROBLEMS[response.status] ?? "Could not load the errors.");
        return;
      }
      setRows(((await response.json()) as { errors: Row[] }).errors);
      setProblem("");
    } catch {
      setProblem("Could not load the errors.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:py-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Errors</h1>
        <Button type="button" onClick={() => void load()}>Refresh</Button>
      </header>
      {problem && <p role="status">{problem}</p>}
      {rows?.length === 0 && <p>No errors in the last 30 days.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {rows.map((row) => (
            <li key={row.id} className="grid gap-1 p-4 text-sm">
              <p className="break-words font-medium">{row.message}</p>
              <p className="break-words text-muted-foreground">
                {row.source} · {row.count} {row.count === 1 ? "time" : "times"} · last {new Date(row.lastSeen).toLocaleString()}
                {row.path && ` · ${row.path}`}{row.release && ` · version ${row.release}`}
              </p>
              {row.stack && <details><summary className="cursor-pointer text-accent">Details</summary><pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs">{row.stack}</pre></details>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
