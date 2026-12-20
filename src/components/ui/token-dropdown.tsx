"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search } from "lucide-react";
import { TokenMark } from "@/components/brand/token-mark";
import { cn } from "@/lib/utils";

interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function TokenDropdownPortal({
  open,
  anchorEl,
  value,
  tokens,
  logoMap,
  align = "left",
  onSelect,
  onImportAddress,
  onClose,
}: {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: string;
  tokens: string[];
  logoMap?: Record<string, string>;
  align?: "left" | "right";
  onSelect: (token: string) => void;
  onImportAddress?: (address: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [rect, setRect] = useState<AnchorRect | null>(null);

  useEffect(() => {
    if (!open || !anchorEl) {
      setQuery("");
      setImportError(null);
      return;
    }

    const updatePos = () => {
      const r = anchorEl.getBoundingClientRect();
      setRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
    };
    updatePos();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (anchorEl.contains(target) || menuRef.current?.contains(target)) return;
      onClose();
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open, anchorEl, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tokens;
    return tokens.filter((t) => t.toLowerCase().includes(q));
  }, [tokens, query]);

  const trimmedQuery = query.trim();
  const isAddressQuery = /^0x[a-fA-F0-9]{40}$/.test(trimmedQuery);

  if (!open || !rect || typeof document === "undefined") return null;

  const menuWidth = 224;
  const maxMenuHeight = 288;
  const spaceBelow = window.innerHeight - rect.bottom - 12;
  const openUpward = spaceBelow < 200 && rect.top > spaceBelow;
  const top = openUpward
    ? Math.max(12, rect.top - Math.min(maxMenuHeight, 260) - 6)
    : Math.min(window.innerHeight - 180, rect.bottom + 6);
  const rawLeft = align === "right" ? rect.right - menuWidth : rect.left;
  const left = Math.max(12, Math.min(rawLeft, window.innerWidth - menuWidth - 12));

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      style={{ position: "fixed", top, left, width: menuWidth, maxHeight: maxMenuHeight, zIndex: 200 }}
      className="flex flex-col rounded-xl border border-white/[0.14] bg-[#1d2125] p-1.5 shadow-2xl backdrop-blur-md"
    >
      {tokens.length > 6 && (
        <div className="relative mb-1.5 shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setImportError(null);
            }}
            placeholder={onImportAddress ? "Search or paste 0x address…" : "Search token…"}
            autoFocus
            className="w-full rounded-lg border border-white/[0.1] bg-black/30 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-muted-foreground focus:border-accent/60 focus:outline-none"
          />
        </div>
      )}
      <div className="overflow-y-auto overscroll-contain space-y-0.5 pr-0.5">
        {isAddressQuery && onImportAddress ? (
          <div className="space-y-1 p-1">
            <button
              type="button"
              disabled={importing}
              onClick={async () => {
                setImporting(true);
                setImportError(null);
                try {
                  await onImportAddress(trimmedQuery);
                  onClose();
                } catch (err) {
                  setImportError(err instanceof Error ? err.message : "Unable to load token.");
                } finally {
                  setImporting(false);
                }
              }}
              className="w-full rounded-lg border border-accent/40 bg-accent/15 px-2.5 py-2 text-left text-xs font-medium text-accent hover:bg-accent/25 disabled:opacity-50"
            >
              {importing
                ? "Loading on-chain token…"
                : `Import ${trimmedQuery.slice(0, 6)}…${trimmedQuery.slice(-4)}`}
            </button>
            {importError && <p className="px-1 text-[11px] text-danger">{importError}</p>}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-2.5 py-3 text-center text-xs text-muted-foreground">No token found</div>
        ) : (
          filtered.map((t) => (
            <button
              key={t}
              type="button"
              role="option"
              aria-selected={t === value}
              onClick={() => {
                onSelect(t);
                onClose();
              }}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                t === value
                  ? "bg-accent/15 text-accent font-semibold"
                  : "text-white hover:bg-white/[0.06]",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <TokenMark token={t} logoURI={logoMap?.[t.toUpperCase()]} size={18} />
                <span className="truncate">{t}</span>
              </span>
              {t === value && <Check className="size-3.5 shrink-0 text-accent" />}
            </button>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
}
