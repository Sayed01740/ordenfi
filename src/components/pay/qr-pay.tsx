"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Check, Download, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { createPaymentLink, paymentChain } from "@/lib/payment-tools";
import { AssistantRobot } from "@/components/workspace/assistant-robot";
import { CHAINS } from "@/lib/chains";

/** Receiving requests only; signing and payment happen in the payer's workspace. */
export function QrPayCard({ embedded = false }: { embedded?: boolean }) {
  const { walletAddress, walletChainId, networkMode } = usePilotStore(useShallow((state) => ({ walletAddress: state.walletAddress, walletChainId: state.walletChainId, networkMode: state.networkMode })));
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [address, setAddress] = useState("");
  const [copiedLink, setCopiedLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const qrRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const chain = paymentChain(walletChainId, networkMode);
  const recipient = address.trim() || walletAddress || "";
  let payUri = "";
  let validation = "";
  try {
    if (origin) payUri = createPaymentLink(origin, { amount, to: recipient, memo, chain });
  } catch (error) { validation = error instanceof Error ? error.message : "Check the payment details."; }
  const copied = Boolean(payUri) && copiedLink === payUri;

  async function copyUri() {
    try { await navigator.clipboard.writeText(payUri); setCopiedLink(payUri); setError(null); }
    catch { setError("Could not copy. Select and copy the link below."); }
  }

  function downloadQr() {
    const svg = qrRef.current?.querySelector("svg");
    if (!svg) return;
    const data = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([data], { type: "image/svg+xml" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ordenfi-payment-qr.svg";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const body = (
    <div className="money-tool-flow @container">
      <div className="grid min-w-0 gap-4 @min-[28rem]:grid-cols-[minmax(0,1fr)_minmax(10rem,0.78fr)]">
        <div className="money-tool-flow min-w-0">
          <div className="money-tool-inset grid min-w-0 gap-2">
            <label htmlFor="qr-amount" className="money-tool-label">Amount (USDC)</label>
            <div className="flex min-w-0 items-center gap-3">
              <input
                id="qr-amount"
                type="number"
                inputMode="decimal"
                min="0.000001"
                step="0.000001"
                value={amount}
                placeholder="0.00"
                onChange={e => setAmount(e.target.value)}
                className="money-tool-amount min-h-11 min-w-0 flex-1 rounded-sm bg-transparent placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span aria-hidden="true" className="text-sm font-medium text-foreground">USDC</span>
            </div>
            <dl className="money-tool-meta border-t border-[var(--rule-soft)] pt-2">
              <dt className="text-muted-foreground">Network</dt>
              <dd>{CHAINS[chain].label}</dd>
            </dl>
          </div>
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="qr-recipient" className="money-tool-label">Receiving address</label>
            <Input
              id="qr-recipient"
              className="font-mono"
              placeholder={walletAddress || "Connect wallet or paste an address"}
              value={address}
              aria-describedby={walletAddress && !address ? "qr-wallet-hint" : undefined}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={e => setAddress(e.target.value)}
            />
            {walletAddress && !address && <p id="qr-wallet-hint" className="money-tool-note">Using your connected wallet.</p>}
          </div>
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="qr-memo" className="money-tool-label">Memo (optional)</label>
            <Input id="qr-memo" maxLength={200} value={memo} onChange={e => setMemo(e.target.value)} />
          </div>
        </div>

        <section aria-label="Payment QR card" className="money-tool-inset flex min-h-44 min-w-0 flex-col items-center justify-center gap-3 text-center">
          {payUri ? (
            <>
              <div ref={qrRef} className="w-full max-w-44">
                <QRCodeSVG value={payUri} size={176} marginSize={4} title="USDC payment request QR code" className="block h-auto w-full rounded-lg" />
              </div>
              <div className="flex items-center justify-center gap-2 text-start [--kona-size:40px]">
                <AssistantRobot mood={copied ? "reply" : "idle"} courier />
                <p role="status" className="money-tool-note">{copied ? "Payment link copied" : "Ready to scan"}</p>
              </div>
            </>
          ) : (
            <>
              <QrCode aria-hidden="true" className="size-6 text-muted-foreground" />
              <p className="text-sm font-medium">Payment QR</p>
              <p className="money-tool-note max-w-48">
                {recipient ? validation || "Enter payment details to generate your QR code." : "Connect a wallet or enter a receiving address to create a request."}
              </p>
            </>
          )}
        </section>
      </div>

      {payUri && (
        <div className="money-tool-section grid min-w-0 gap-3">
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="qr-payment-link" className="money-tool-label">Payment link</label>
            <textarea
              id="qr-payment-link"
              readOnly
              value={payUri}
              className="money-tool-control w-full resize-y break-all font-mono text-sm focus-visible:outline-2 focus-visible:outline-accent"
              rows={2}
            />
          </div>
          <p className="money-tool-note">The payer reviews the request and signs the transfer in their wallet.</p>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="grid min-w-0 gap-2 @min-[24rem]:grid-cols-[minmax(0,1fr)_auto]">
            <Button type="button" className="money-tool-primary" onClick={() => void copyUri()}>
              {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
              {copied ? "Copied" : "Copy payment link"}
            </Button>
            <Button type="button" variant="outline" onClick={downloadQr}>
              <Download aria-hidden="true" className="size-4" /> Download QR
            </Button>
          </div>
        </div>
      )}
    </div>
  );
  return embedded ? body : <Card><CardHeader><CardTitle>Receive USDC</CardTitle></CardHeader><CardContent>{body}</CardContent></Card>;
}
