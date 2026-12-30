"use client";

import { ArrowDownLeft, ArrowUpRight, Repeat2 } from "lucide-react";
import { usePilotStore } from "@/store/pilot-store";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import { shortenAddress } from "@/lib/utils";

const shortcuts = [
  { tab: "send", label: "Send", icon: ArrowUpRight },
  { tab: "receive", label: "Receive", icon: ArrowDownLeft },
  { tab: "bridge", label: "Bridge", icon: Repeat2 },
];

/** The wallet's balance beside the money tools. It reads the store and never touches the wallet. */
export function AccountGlance({ hidden }: { hidden?: boolean }) {
  const walletAddress = usePilotStore((state) => state.walletAddress);
  const walletChainId = usePilotStore((state) => state.walletChainId);
  const networkMode = usePilotStore((state) => state.networkMode);
  const balance = usePilotStore((state) => state.liveBalanceUsdc);
  const onArc = walletChainId === 5042 || walletChainId === 5042002;
  const network = getArcNetworkMeta(onArc ? walletChainId : networkMode === "mainnet" ? 5042 : 5042002).name;
  const amount = Number(balance);
  const known = walletAddress && balance !== null && Number.isFinite(amount);
  const [whole, cents] = known
    ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".")
    : ["—", ""];

  return (
    <section className="account-glance" aria-label="Wallet balance" data-connected={walletAddress ? true : undefined} hidden={hidden}>
      <svg className="account-glance-arcs" viewBox="0 0 400 150" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
        {[210, 262, 314].map((radius, index) => (
          <circle key={radius} cx="200" cy="330" r={radius} pathLength={100} data-orbit={index} />
        ))}
      </svg>
      <p>{walletAddress ? <>USDC on {network}</> : "Your balance"}</p>
      <strong>{whole}{cents && <small>.{cents}</small>}</strong>
      {walletAddress
        ? <code>{shortenAddress(walletAddress, 6)}</code>
        : <span>Connect a wallet to see your USDC on Arc.</span>}
      {walletAddress && (
        <div className="account-glance-actions" role="group" aria-label="Shortcuts">
          {shortcuts.map(({ tab, label, icon: Icon }) => (
            <button
              key={tab}
              type="button"
              aria-label={`Open ${label}`}
              onClick={() => {
                window.dispatchEvent(new CustomEvent("ordenfi:switch-tab", { detail: tab }));
                document.getElementById("tools")?.scrollIntoView({ block: "start" });
              }}
            >
              <Icon size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
