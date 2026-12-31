"use client";

import { useState } from "react";
import { AppLink } from "@/components/ui/app-link";
import { Check } from "lucide-react";
import { PaidFee } from "./live";
import styles from "./ordenfi-landing.module.css";

/** Gas is what people paid on Arc. Actions without real transactions to measure are not listed. */
const plans = [
  { name: "Send", action: "send", points: ["USDC, EURC or cirBTC", "Pay in one token, deliver another", "Review before you sign", "Printable receipt"] },
  { name: "Swap", action: "swap", points: ["Three sources compared", "Ranked after gas", "Minimum shown first", "Warning on large losses", "Pool fees are in the quote"] },
  { name: "Bridge", action: "bridge", points: ["Native USDC through Circle CCTP", "Automatic or manual mint", "Circle and relayer fees shown first", "Resume a transfer that stopped"] },
] as const;

export function Costs() {
  const [gas, setGas] = useState(false);
  return (
    <>
      <div className={styles.toggle}>
        <span data-on={!gas || undefined}>Ordenfi fee</span>
        <button type="button" role="switch" aria-checked={gas} aria-label="Show the Arc gas people paid instead of the Ordenfi fee" onClick={() => setGas(!gas)}><i /></button>
        <span data-on={gas || undefined}>Network gas</span>
      </div>
      <div className={styles.plans}>
        {plans.map((plan) => (
          <article key={plan.name} className={styles.card}>
            <h3>{plan.name}</h3>
            <ul>{plan.points.map((point) => <li key={point}><Check size={15} aria-hidden="true" />{point}</li>)}</ul>
            <p className={styles.price} key={String(gas)}>{gas ? <PaidFee action={plan.action} /> : <><b>0</b><small>Ordenfi fee</small></>}</p>
            <AppLink href="/app" className={styles.primary}>Open in the app</AppLink>
          </article>
        ))}
      </div>
    </>
  );
}
