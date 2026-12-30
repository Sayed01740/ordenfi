"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AssistantRobot } from "@/components/workspace/assistant-robot";
import styles from "./ordenfi-landing.module.css";

export function LandingKonaMotion({ children }: { children: ReactNode }) {
  const [pageHidden, setPageHidden] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setPageHidden(document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  return (
    <div className={styles.landing} data-kona-paused={pageHidden || undefined}>
      {children}
    </div>
  );
}

/** The small live Kona inside the orb. The large ones are the 3D model in `theme/kona-3d.tsx`. */
export function LandingKona() {
  const stage = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = stage.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={stage} className={styles.konaStage} data-in-view={inView || undefined}>
      <div className={styles.konaPose}>
        <AssistantRobot mood="idle" pose="scan" />
      </div>
    </div>
  );
}
