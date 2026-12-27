"use client";

import { useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { TokenMark } from "@/components/brand/token-mark";
import { Button } from "@/components/ui/button";
import { cn, shortenAddress } from "@/lib/utils";
import { usePilotStore } from "@/store/pilot-store";
import { useWallet } from "@/providers/wallet-provider";
import { getAppKit } from "@/sdk/appkit-client";

export function OnrampCard({ embedded = false }: { embedded?: boolean }) {
  const { walletAddress } = usePilotStore();
  const { openConnectModal } = useWallet();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"popup" | "inline">("popup");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const iframeHostRef = useRef<HTMLDivElement>(null);

  async function launchOnramp() {
    if (!walletAddress) {
      setError("Connect your wallet first so purchased USDC lands in your address.");
      return;
    }

    setBusy(true);
    setError(null);
    setStatus(null);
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
        await kit.onramp.openWindow({ session });
        setStatus("Circle Onramp opened in a secure window.");
      } else if (typeof kit.onramp.mountIframe === "function" && iframeHostRef.current) {
        iframeHostRef.current.innerHTML = "";
        await kit.onramp.mountIframe({
          container: iframeHostRef.current,
          session,
        });
        setStatus("Circle Onramp widget loaded below.");
      } else {
        throw new Error("Circle Onramp launcher is not available.");
      }
    } catch (e) {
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
            <dd>Card, Apple Pay or bank</dd>
          </div>
          <div className="money-tool-meta">
            <dt>Destination wallet</dt>
            <dd title={walletAddress ?? undefined}>
              {walletAddress ? <span className="font-mono">{shortenAddress(walletAddress, 6)}</span> : "Connect to add a wallet"}
            </dd>
          </div>
        </dl>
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
        className={mode === "inline" && status ? "min-h-[520px] w-full rounded-xl overflow-hidden border border-border" : "hidden"}
      />
    </div>
  );
}
