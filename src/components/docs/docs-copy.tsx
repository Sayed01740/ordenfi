"use client";

import { useEffect, useState } from "react";

/** One listener for every copy button in the rendered Markdown. */
export function DocsCopyHandler() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    const timers = new Set<number>();
    async function onClick(event: MouseEvent) {
      const button = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>(".docs button[data-copy], .docs button[data-copy-page]")
        : null;
      if (!button || button.dataset.busy) return;
      button.dataset.busy = "true";
      const label = button.textContent ?? "Copy";
      let ok = false;
      try {
        const page = button.dataset.copyPage;
        let text = button.closest(".docs-code, .docs-copyable")?.querySelector("code")?.textContent ?? "";
        if (page) {
          const response = await fetch(page);
          if (!response.ok) throw new Error("Page not available");
          text = await response.text();
        }
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        // The label below tells the reader it did not work.
      }
      button.textContent = ok ? "Copied" : "Copy failed";
      setMessage(ok ? "Copied to clipboard" : "Copy failed");
      const timer = window.setTimeout(() => {
        button.textContent = label;
        delete button.dataset.busy;
        setMessage("");
        timers.delete(timer);
      }, 1500);
      timers.add(timer);
    }
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  return <span className="sr-only" role="status">{message}</span>;
}
