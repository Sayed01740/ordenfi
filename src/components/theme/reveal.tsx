"use client";

import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from "react";
import { useMotionOn } from "./motion";

/** Marks its element with `data-seen` once it has entered the window, and `data-live` while it is there.
    The CSS decides what moves; looping scenes stop when they are not live. */
export function Reveal({ as: Tag = "div", className, id, delay = 0, children, ...rest }: {
  as?: ElementType; className?: string; id?: string; delay?: number; children?: ReactNode; [key: `data-${string}`]: string | undefined;
}) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute("data-live", entry.isIntersecting);
      if (entry.isIntersecting || entry.boundingClientRect.top < 0) setSeen(true);
    }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <Tag ref={ref} id={id} className={className} data-reveal="" data-seen={seen || undefined} style={{ "--delay": `${delay}ms` } as CSSProperties} {...rest}>{children}</Tag>;
}

/** Counts up to a real figure. The final value is in the HTML, so it reads correctly without scripts. */
export function CountUp({ value, digits = 0 }: { value: number; digits?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const motion = useMotionOn();
  useEffect(() => {
    const node = ref.current;
    if (!node || !motion) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const part = Math.min(1, (now - start) / 1400);
        node.textContent = (value * (1 - Math.pow(1 - part, 4))).toFixed(digits);
        if (part < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    observer.observe(node);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); node.textContent = value.toFixed(digits); };
  }, [value, digits, motion]);
  return <span ref={ref}>{value.toFixed(digits)}</span>;
}
