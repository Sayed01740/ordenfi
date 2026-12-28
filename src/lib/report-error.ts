import { cleanErrorText, isExpectedError } from "@/lib/error-text";

const MAX_PER_PAGE = 15;
const sent = new Set<string>();

/** Tells the server that something failed in the browser. Never throws and never delays the caller. */
export function reportError(source: string, error: unknown): void {
  if (typeof window === "undefined" || isExpectedError(error)) return;
  try {
    const stack = error instanceof Error ? error.stack ?? "" : "";
    if (/(?:chrome|moz|safari-web)-extension:\/\//.test(stack)) return;
    const message = cleanErrorText(error, 500);
    const key = `${source}:${message}`;
    if (!message || sent.has(key) || sent.size >= MAX_PER_PAGE) return;
    sent.add(key);
    void fetch("/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, message, stack: cleanErrorText(stack, 2_000), path: window.location.pathname }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting must never cause a second failure.
  }
}
