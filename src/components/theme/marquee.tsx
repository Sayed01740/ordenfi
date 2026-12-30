import type { ReactNode } from "react";

/** An endless row. The second copy only fills the loop, so assistive technology skips it. */
export function Marquee({ children, className, vertical, seconds = 32, reverse }: { children: ReactNode; className?: string; vertical?: boolean; seconds?: number; reverse?: boolean }) {
  return (
    <div className={`marquee ${className ?? ""}`} data-vertical={vertical || undefined} data-reverse={reverse || undefined} style={{ ["--seconds" as string]: `${seconds}s` }}>
      <div>{children}</div>
      <div aria-hidden="true" data-copy inert>{children}</div>
    </div>
  );
}
