"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { whenIdle } from "@/lib/idle";

/** Shows `children` once the visitor scrolls close, so a heavy part below the screen costs nothing until then.
    Waits for a quiet moment, so several parts never appear in one long stop. */
export function WhenNear({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || near) return;
    const show = () => setNear(true);
    let cancel = () => {};
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      cancel = whenIdle(show, 800);
    }, { rootMargin: "500px 0px" });
    observer.observe(node);
    window.addEventListener("beforeprint", show);
    return () => { cancel(); observer.disconnect(); window.removeEventListener("beforeprint", show); };
  }, [near]);
  return near ? children : <div ref={ref}>{fallback}</div>;
}
