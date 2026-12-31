"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Kona3D } from "@/components/theme/kona-3d";
import { motionIsOn, onMotionChange } from "@/components/theme/motion";
import styles from "./ordenfi-landing.module.css";

/** The product board leans back, then stands up as the page scrolls. Kona stands on its edge. */
export function HeroStage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outer = stage.current, inner = board.current;
    if (!outer || !inner) return;
    let frame = 0, shown = "", near = false;

    function place() {
      frame = 0;
      let next = "";
      if (motionIsOn()) {
        const box = outer!.getBoundingClientRect();
        const passed = (window.innerHeight - box.top) / (window.innerHeight + box.height);
        const left = 1 - Math.min(1, Math.max(0, passed / 0.42));
        if (left > 0) next = `scale(${(1 - left * 0.1).toFixed(4)}) rotateX(${(left * 24).toFixed(2)}deg)`;
      }
      if (next !== shown) { shown = next; inner!.style.transform = next; }
    }
    const ask = () => { if (near && !frame) frame = requestAnimationFrame(place); };
    const observer = new IntersectionObserver(([entry]) => { near = entry.isIntersecting; place(); }, { rootMargin: "200px 0px" });

    place();
    observer.observe(outer);
    const stop = onMotionChange(place);
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      stop();
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, []);

  return (
    <div ref={stage} className={styles.stage}>
      <div ref={board} className={styles.board}><Kona3D act="wave" className={styles.host} />{children}</div>
    </div>
  );
}
