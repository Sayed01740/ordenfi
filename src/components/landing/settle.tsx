"use client";

import { useEffect } from "react";
import { whenIdle } from "@/lib/idle";

/** On a first visit the CSS measures only the sections near the screen, so the first text shows sooner.
    This lays out the rest one by one while the page is quiet, or all at once when someone jumps to a section. */
export function SettleSections() {
  useEffect(() => {
    const root = document.documentElement;
    const waiting = [...document.querySelectorAll("#landing-main > section[id]")];
    let cancel = () => {};
    const next = () => {
      waiting.shift()?.setAttribute("data-laid", "");
      if (waiting.length) cancel = whenIdle(next, 1000);
      else root.dataset.whole = "";
    };
    const jump = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('a[href*="#"]')) root.dataset.whole = "";
    };
    if (!("whole" in root.dataset)) cancel = whenIdle(next, 3000);
    document.addEventListener("click", jump, true);
    return () => { cancel(); document.removeEventListener("click", jump, true); root.dataset.whole = ""; };
  }, []);
  return null;
}
