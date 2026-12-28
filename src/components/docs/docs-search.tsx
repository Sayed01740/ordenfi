"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import type { DocSearchEntry } from "@/lib/docs/content";
import { searchDocs, searchSnippet } from "@/lib/docs/search";

export function DocsSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [entries, setEntries] = useState<DocSearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    if (!open || entries) return;
    let active = true;
    setFailed(false);
    fetch("/docs-search")
      .then((response) => {
        if (!response.ok) throw new Error("Search not available");
        return response.json() as Promise<DocSearchEntry[]>;
      })
      .then((data) => { if (active) setEntries(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, entries]);

  const results = useMemo(() => (entries ? searchDocs(entries, query) : []), [entries, query]);

  useEffect(() => {
    listRef.current?.children[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  if (!open) return null;

  function go(entry: DocSearchEntry | undefined) {
    if (!entry) return;
    onClose();
    setQuery("");
    setSelected(0);
    router.push(entry.href);
  }

  return (
    <ModalDialog open={open} onDismiss={onClose} labelledBy="docs-search-title" initialFocusRef={inputRef}>
      <div className="docs-search">
        <h2 id="docs-search-title" className="sr-only">Search docs</h2>
        <div className="docs-search-field">
          <Search aria-hidden="true" size={18} />
          <input ref={inputRef} type="text" value={query} placeholder="Search docs" aria-label="Search docs"
            role="combobox" aria-expanded={results.length > 0} aria-controls="docs-search-results" autoComplete="off" spellCheck={false}
            aria-activedescendant={results.length ? `docs-result-${selected}` : undefined}
            onChange={(event) => { setQuery(event.target.value); setSelected(0); }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") { event.preventDefault(); setSelected((index) => Math.min(index + 1, results.length - 1)); }
              if (event.key === "ArrowUp") { event.preventDefault(); setSelected((index) => Math.max(index - 1, 0)); }
              if (event.key === "Enter") { event.preventDefault(); go(results[selected]); }
            }} />
          <button type="button" onClick={onClose}>Close</button>
        </div>
        {results.length > 0 && (
          <ul id="docs-search-results" ref={listRef} role="listbox" aria-label="Search results">
            {results.map((entry, index) => (
              <li key={entry.href} id={`docs-result-${index}`} role="option" aria-selected={index === selected}
                onMouseMove={() => setSelected(index)} onClick={() => go(entry)}>
                <strong>{entry.heading ? `${entry.page}: ${entry.heading}` : entry.page}</strong>
                <span>{searchSnippet(entry.text, query)}</span>
              </li>
            ))}
          </ul>
        )}
        <p role="status">
          {failed ? "Search could not load. Close it and try again."
            : query.trim() && entries && !results.length ? `Nothing found for “${query.trim()}”.`
            : !query.trim() ? "Try “invoice”, “gas” or a contract name." : ""}
        </p>
      </div>
    </ModalDialog>
  );
}
