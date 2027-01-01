import Image from "next/image";
import { ArrowDown, ArrowRight, Check, Sparkles } from "lucide-react";
import { TokenMark } from "@/components/brand/token-mark";
import styles from "./ordenfi-landing.module.css";

/** One of the examples in content/docs/kona.md. */
export function PromptScene() {
  return <div className={styles.prompt}><span>Swap 100 USDC to EURC</span><Sparkles size={22} aria-hidden="true" /></div>;
}

/** Marks a made-up chat, so nobody takes it for a real transaction. */
export function Example() {
  return <p className={styles.fine}>Example chat</p>;
}

/** A request from content/docs/kona.md and the card Kona answers with. */
export function ApproveScene() {
  return (
    <div className={styles.chat}>
      <p className={styles.ask}>Send 25 USDC to 0x…</p>
      <dl className={styles.draft}>
        <div><dt>Send</dt><dd>25 USDC</dd></div>
        <div><dt>To</dt><dd>0x…</dd></div>
        <div data-confirm><Check size={15} aria-hidden="true" />Confirm &amp; open wallet</div>
      </dl>
    </div>
  );
}

/** One request in three languages. Kona makes the same swap card from each. */
export function LanguageScene() {
  return (
    <div className={styles.chat}>
      <ul className={styles.languages}>
        {[["en", "Swap 100 USDC to EURC"], ["bn", "100 USDC কে EURC তে বদলাও"], ["es", "Cambia 100 USDC a EURC"]].map(([lang, text], index) => <li key={lang} lang={lang} style={{ ["--n" as string]: index }}>{text}</li>)}
      </ul>
      <p className={styles.same}><TokenMark token="USDC" size={22} />100 USDC<ArrowRight size={16} aria-hidden="true" /><TokenMark token="EURC" size={22} />EURC</p>
    </div>
  );
}

/** Kona names the usual causes. It does not look up the failed transaction by itself. */
export function HelpScene() {
  return (
    <div className={styles.chat}>
      <p className={styles.ask}>Why did my last swap fail?</p>
      <div className={styles.reply}>
        <Image src="/theme/kona.webp" alt="" width={368} height={448} unoptimized />
        <p>Usually the price moved too much, or there was not enough USDC for the network fee.</p>
      </div>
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
