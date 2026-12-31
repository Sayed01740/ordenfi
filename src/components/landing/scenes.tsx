import Image from "next/image";
import { ArrowDown, Sparkles } from "lucide-react";
import { ChainMark } from "@/components/brand/chain-mark";
import styles from "./ordenfi-landing.module.css";

/** One of the examples in content/docs/kona.md. */
export function PromptScene() {
  return <div className={styles.prompt}><span>Swap 100 USDC to EURC</span><Sparkles size={22} aria-hidden="true" /></div>;
}

export function FolderScene() {
  return (
    <div className={styles.folder} aria-hidden="true">
      {["Statement", "Receipt", "Invoice"].map((name, index) => <div key={name} className={styles.sheet} style={{ ["--n" as string]: index }}><b>{name}</b><i /><i /></div>)}
      <div className={styles.folderFront}>Records</div>
    </div>
  );
}

const orbit = ["Base", "Ethereum", "Arbitrum", "Optimism", "Avalanche", "Polygon"];
export function OrbitScene() {
  return (
    <div className={styles.orbit} aria-hidden="true">
      <svg viewBox="0 0 200 200"><defs><path id="orbit-text" d="M100 46a54 54 0 1 1-.01 0" /></defs><text><textPath href="#orbit-text" textLength="332">CIRCLE CCTP ✦ LI.FI ✦ CIRCLE CCTP ✦ LI.FI ✦</textPath></text></svg>
      <span data-hub><ChainMark chain="Arc" compact size={46} /></span>
      <div>{orbit.map((chain, index) => <span key={chain} style={{ ["--turn" as string]: `${index * 60}deg` }}><i><ChainMark chain={chain} compact size={28} /></i></span>)}</div>
    </div>
  );
}

/** The presets in the Auto-Pilot panel. 5 USDC is the default. */
export function LimitScene() {
  return <ul className={styles.limits}>{[1, 5, 10, 25].map((limit) => <li key={limit} data-on={limit === 5 || undefined}>${limit}</li>)}</ul>;
}

export function OrbScene() {
  return <div className={styles.orb} aria-hidden="true"><Image src="/theme/orb.webp" alt="" width={560} height={560} /><Image className={styles.orbKona} src="/theme/kona.webp" alt="" width={368} height={448} unoptimized /></div>;
}

/** The columns a batch file needs, from content/docs/batch-payments.md. No sample people or amounts. */
export function PayoutScene() {
  return (
    <div className={styles.payout} aria-hidden="true">
      <div>{["address", "amount", "label"].map((name) => <b key={name}>{name}</b>)}</div>
      {[0, 1, 2].map((row) => <div key={row}><i /><i /><i /></div>)}
      <div data-total><span>Up to 200 people</span><ArrowDown size={16} /><span>One signature</span></div>
    </div>
  );
}
