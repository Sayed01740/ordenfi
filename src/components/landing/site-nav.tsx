"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppLink } from "@/components/ui/app-link";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import styles from "./ordenfi-landing.module.css";

/** The compact floating bar. The nine dots open it into a panel of links. */
export function SiteNav({ links }: { links: ReadonlyArray<{ href: string; label: string }> }) {
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !bar.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className={styles.header}>
      <nav ref={bar} aria-label="Primary" className={styles.nav} data-open={open || undefined}>
        <div className={styles.navBar}>
          <Link href="/" aria-current="page" aria-label="Ordenfi home" className={styles.brand}><BrandLogo variant="full" height={32} priority /></Link>
          <button ref={button} type="button" className={styles.dots} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>
            {Array.from({ length: 9 }, (_, index) => <i key={index} />)}
          </button>
          <AppLink href="/app" className={`${styles.primary} ${styles.navAction}`} aria-label="Go to App"><span>Go to App</span><ArrowRight size={18} aria-hidden="true" /></AppLink>
        </div>
        <div id="site-menu" className={styles.navPanel} inert={!open}>
          <ul>{links.map(({ href, label }) => <li key={href}><Link href={href} onClick={() => setOpen(false)}>{label}</Link></li>)}</ul>
        </div>
      </nav>
    </header>
  );
}
