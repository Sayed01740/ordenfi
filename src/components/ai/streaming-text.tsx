"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Replies arrive in uneven chunks; this shows them at a steady, readable pace. */
export function StreamingText({ text, instant, render, onGrow }: {
  text: string;
  instant: boolean;
  render: (text: string) => ReactNode;
  onGrow: () => void;
}) {
  const [shown, setShown] = useState(0);
  // A new round of the reply can start over with shorter text.
  const length = instant ? text.length : Math.min(shown, text.length);
  const grow = useRef(onGrow);
  useEffect(() => { grow.current = onGrow; });

  useEffect(() => {
    grow.current();
    if (length >= text.length) return;
    const frame = requestAnimationFrame(() => {
      // Catch up faster the further behind, so the text never lags noticeably.
      setShown(length + Math.max(2, Math.ceil((text.length - length) / 12)));
    });
    return () => cancelAnimationFrame(frame);
  }, [length, text]);

  return <>{render(text.slice(0, length))}</>;
}
