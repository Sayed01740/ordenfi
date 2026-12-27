"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ExternalLink, Loader2, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  discoverWallets,
  type DiscoveredWallet,
} from "@/sdk/wallet-adapter";
import { cn } from "@/lib/utils";
import { isMobileBrowser, mobileWalletLinks } from "@/lib/mobile-wallet-links";

const INSTALL_LINKS = [
  {
    name: "MetaMask",
    url: "https://metamask.io/download/",
    hint: "Primary Arc EVM wallet",
  },
  {
    name: "Rabby",
    url: "https://rabby.io/",
    hint: "Multi-chain & tx simulation",
  },
  {
    name: "Phantom",
    url: "https://phantom.app/download",
    hint: "Native Arc & multi-chain",
  },
  {
    name: "Coinbase Wallet",
    url: "https://www.coinbase.com/wallet/downloads",
    hint: "Easy onboarding",
  },
  {
    name: "OKX Wallet",
    url: "https://www.okx.com/web3",
    hint: "Native Arc EVM support",
  },
  {
    name: "Trust Wallet",
    url: "https://trustwallet.com/download",
    hint: "Multi-chain browser & mobile",
  },
  {
    name: "Rainbow",
    url: "https://rainbow.me/download",
    hint: "EVM wallet",
  },
  {
    name: "Brave Wallet",
    url: "https://brave.com/wallet/",
    hint: "Built into Brave",
  },
];

export function WalletModal({
  open,
  onClose,
  onSelect,
  connecting,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (wallet: DiscoveredWallet) => void;
  connecting?: boolean;
  error?: string | null;
}) {
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [appLinks, setAppLinks] = useState<Array<{ name: string; url: string }>>([]);
  const titleId = useId();
  const summaryId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setSelectedId(null);
    setAppLinks(
      isMobileBrowser(navigator.userAgent, navigator.maxTouchPoints) ? mobileWalletLinks(window.location.href) : [],
    );
    void discoverWallets()
      .then(setWallets)
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <ModalDialog open={open} onDismiss={onClose} busy={connecting} labelledBy={titleId} describedBy={summaryId} initialFocusRef={titleRef}>
      <div className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground ">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} ref={titleRef} tabIndex={-1} className="rounded text-base font-semibold text-foreground">
              Connect wallet
            </h2>
            <p id={summaryId} className="text-xs text-muted-foreground mt-0.5">
              Address only · no funds move on connect
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={connecting}
            aria-label="Close wallet connection dialog"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-4 scrollbar-thin">
          {loading ? (
            <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" />
              Detecting wallets…
            </div>
          ) : wallets.length === 0 && appLinks.length > 0 ? (
            <div className="space-y-3 py-2">
              <p role="status" className="text-sm text-muted-foreground">
                Open Ordenfi inside your wallet app, then tap Connect wallet there.
              </p>
              {appLinks.map((w) => (
                <a
                  key={w.name}
                  href={w.url}
                  className="flex min-h-12 items-center justify-between rounded-xl border border-border bg-muted px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
                >
                  Open in {w.name}
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
                </a>
              ))}
            </div>
          ) : wallets.length === 0 ? (
            <div className="space-y-3 py-2">
              <p role="status" className="text-sm text-warning rounded-xl border border-warning/20 bg-warning/10 px-3 py-2">
                No EVM wallet detected in this browser. Install one below, then
                refresh.
              </p>
              {INSTALL_LINKS.map((w) => (
                <a
                  key={w.name}
                  href={w.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center justify-between rounded-xl border border-border bg-muted px-4 py-3 transition-colors hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
                >
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {w.name}
                    </div>
                    <div className="text-xs text-muted-foreground">{w.hint}</div>
                  </div>
                  <span className="sr-only"> (opens in a new tab)</span>
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
                </a>
              ))}
            </div>
          ) : (
            wallets.map((w) => {
              const busy = connecting && selectedId === w.uuid;
              return (
                <button
                  key={w.uuid}
                  type="button"
                  disabled={connecting}
                  onClick={() => {
                    setSelectedId(w.uuid);
                    onSelect(w);
                  }}
                  className={cn(
                    "min-h-11 w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
                    "border-border bg-muted hover:border-accent/40 hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none",
                    "disabled:opacity-60",
                    selectedId === w.uuid && connecting && "border-accent/50",
                  )}
                >
                  {w.icon ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={w.icon}
                      alt=""
                      className="h-9 w-9 rounded-xl bg-white/5 object-contain p-1"
                    />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
                      <Wallet aria-hidden="true" className="h-4 w-4" />
                    </span>
                  )}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-foreground">
                      {w.name}
                    </span>
                    {w.rdns && (
                      <span className="block text-xs text-muted-foreground truncate">
                        {w.rdns}
                      </span>
                    )}
                  </span>
                  {busy ? (
                    <><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" /><span className="sr-only">Connecting</span></>
                  ) : (
                    <span className="text-xs text-accent">Connect</span>
                  )}
                </button>
              );
            })
          )}

          <p role="status" className="sr-only">{connecting ? "Connecting wallet. Check your wallet for a connection request." : ""}</p>

          {error && !(wallets.length === 0 && appLinks.length > 0) && (
            <p role="alert" className="text-xs text-danger whitespace-pre-wrap rounded-xl border border-danger/20 bg-danger/10 px-3 py-2">
              {error}
            </p>
          )}

          {wallets.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 w-full text-xs text-foreground focus-visible:ring-accent motion-reduce:transition-none motion-reduce:transform-none"
              type="button"
              onClick={() => {
                setLoading(true);
                void discoverWallets()
                  .then(setWallets)
                  .finally(() => setLoading(false));
              }}
            >
              Refresh wallet list
            </Button>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
