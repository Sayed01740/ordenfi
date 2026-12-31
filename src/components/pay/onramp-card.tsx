"use client";

import { useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { TokenMark } from "@/components/brand/token-mark";
import { Button } from "@/components/ui/button";
import { cn, shortenAddress } from "@/lib/utils";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { useWallet } from "@/providers/wallet-provider";
import { getAppKit } from "@/sdk/appkit-client";

export function OnrampCard({ embedded = false }: { embedded?: boolean }) {
  const { walletAddress } = usePilotStore(useShallow((state) => ({ walletAddress: state.walletAddress })));
  const { openConnectModal } = useWallet();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"popup" | "inline">("popup");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFrame, setShowFrame] = useState(false);
  const iframeHostRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<{ close?: () => void } | null>(null);

  async function launchOnramp() {
    if (!walletAddress) {
      setError("Connect your wallet first so purchased USDC lands in your address.");
      return;
    }

    // Browsers only allow a new window during the click itself, so open it before any waiting.
    // Circle's kit then loads its page into this window, which it finds by name.
    const target = `circle-onramp-${Date.now()}`;
    const popup = mode === "popup" ? window.open("", target, "popup,width=480,height=760") : null;
    if (mode === "popup" && !popup) {
      setError("Your browser blocked the new window. Allow pop-ups for this site, or choose Inline.");
      return;
    }

    widgetRef.current?.close?.();
    widgetRef.current = null;
    setBusy(true);
    setError(null);
    setStatus(null);
    setShowFrame(mode === "inline");
    const onInitializationError = () => {
      setStatus(null);
      setShowFrame(false);
      setError("Circle Onramp did not load. Try again, or choose the other checkout display.");
    };
    try {
      const res = await fetch("/api/circle/onramp/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ destinationAddress: walletAddress }),
      });
      const session = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          session?.error ||
            "Could not start Circle Onramp session. Check server CIRCLE_API_KEY configuration.",
        );
      }

      const kit = await getAppKit();
      if (!kit?.onramp) {
        throw new Error("Circle App Kit Onramp module is unavailable in this browser.");
      }

      if (mode === "popup" && typeof kit.onramp.openWindow === "function") {
        const opened = (await kit.onramp.openWindow({ session, target, onInitializationError })) as {
          status?: string;
          widget?: { close?: () => void };
        };
        if (opened?.status !== "opened") {
          throw new Error("The Circle Onramp window cannot open here. Choose Inline and try again.");
        }
        widgetRef.current = opened.widget ?? null;
        setStatus("Circle Onramp opened in a secure window.");
      } else if (typeof kit.onramp.mountIframe === "function" && iframeHostRef.current) {
        iframeHostRef.current.innerHTML = "";
        widgetRef.current = (await kit.onramp.mountIframe({
          container: iframeHostRef.current,
          session,
          onInitializationError,
        })) as { close?: () => void };
        setStatus("Circle Onramp widget loaded below.");
      } else {
        throw new Error("Circle Onramp launcher is not available.");
      }
    } catch (e) {
      popup?.close();
      setShowFrame(false);
      setError(e instanceof Error ? e.message : "Onramp launch failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("money-tool-flow", !embedded && "rounded-2xl border border-border bg-card p-5")}>
      {!embedded && <h2 className="text-lg font-semibold text-foreground">Buy USDC</h2>}

      <div className="money-tool-inset space-y-3">
        <div className="flex items-center gap-3">
          <TokenMark token="USDC" size={28} />
          <div>
            <p className="font-semibold text-foreground">Circle Onramp</p>
            <p className="money-tool-note">Pay in fiat and receive USDC in your wallet.</p>
          </div>
        </div>
        <dl className="space-y-2 border-t border-border pt-3">
          <div className="money-tool-meta">
            <dt>Payment methods</dt>
            <dd>Vary by country</dd>
          </div>
          <div className="money-tool-meta">
            <dt>Destination wallet</dt>
            <dd title={walletAddress ?? undefined}>
              {walletAddress ? <span className="font-mono">{shortenAddress(walletAddress, 6)}</span> : "Connect to add a wallet"}
            </dd>
          </div>
        </dl>
        <p className="money-tool-note">
          Not available in some countries, including Bangladesh. Circle shows the options for yours at checkout.
        </p>
      </div>

      <fieldset className="min-w-0">
        <legend className="money-tool-label mb-2">Checkout display</legend>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={mode === "popup" ? "secondary" : "outline"}
            aria-pressed={mode === "popup"}
            className="min-w-0 whitespace-normal px-2 aria-pressed:border-field-border"
            onClick={() => setMode("popup")}
          >
            New window
          </Button>
          <Button
            type="button"
            variant={mode === "inline" ? "secondary" : "outline"}
            aria-pressed={mode === "inline"}
            className="min-w-0 whitespace-normal px-2 aria-pressed:border-field-border"
            onClick={() => setMode("inline")}
          >
            Inline
          </Button>
        </div>
      </fieldset>

      <Button
        type="button"
        disabled={busy}
        onClick={walletAddress ? launchOnramp : openConnectModal}
        className="money-tool-primary"
      >
        {busy ? (
          <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        ) : mode === "popup" && walletAddress ? (
          <ExternalLink aria-hidden="true" className="size-4" />
        ) : null}
        {busy ? "Opening Circle Onramp…" : walletAddress ? "Buy USDC" : "Connect wallet"}
      </Button>

      {status && (
        <p role="status" className="text-sm text-success">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div
        ref={iframeHostRef}
        className={showFrame ? "h-[720px] w-full rounded-xl overflow-hidden border border-border" : "hidden"}
      />
    </div>
  );
}
