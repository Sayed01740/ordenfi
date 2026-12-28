/** Removes keys, signatures, wallet addresses and other private values before an error is sent or stored. */
export function cleanErrorText(value: unknown, max: number): string {
  let text: string;
  try {
    text = typeof value === "string" ? value : value instanceof Error ? value.message : (JSON.stringify(value) ?? String(value));
  } catch {
    text = String(value);
  }
  return text
    .slice(0, max * 4)
    .replace(/\b(?:[a-z]{3,8}\s+){11,}[a-z]{3,8}\b/g, "[words]")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "[email]")
    .replace(/(https?:\/\/[^\s?#"'<>)]+)[?#][^\s"'<>)]*/gi, "$1")
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]+/gi, "$1 [secret]")
    .replace(/\b(private.?key|signature|secret|seed|mnemonic|password|authorization|cookie|api.?key|(?:access|refresh|user|session).?token)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2[secret]")
    .replace(/\b(?:0x)?[0-9a-f]{41,}\b/gi, "[hex]")
    .replace(/\b0x[0-9a-f]{40}\b/gi, "[address]")
    .replace(/\b[\w-]{12,}\.[\w-]{12,}\.[\w-]{12,}\b/g, "[secret]")
    .replace(/\b(?=[\w+=-]*\d)(?=[\w+=-]*[a-z])[\w+=-]{32,}\b/gi, "[secret]")
    .slice(0, max);
}

/** The user pressing Reject, or leaving the page, is not a fault. */
export function isExpectedError(error: unknown): boolean {
  const e = error as { code?: unknown; name?: unknown; message?: unknown } | null | undefined;
  if (e?.code === 4001 || e?.code === "ACTION_REJECTED" || e?.name === "AbortError" || e?.name === "UserRejectedRequestError") return true;
  const message = typeof error === "string" ? error : typeof e?.message === "string" ? e.message : "";
  return /user (?:rejected|denied|cancell?ed)|(?:rejected|cancell?ed) (?:in (?:your|the) wallet|in wallet|by (?:the )?user)|ResizeObserver loop/i.test(message);
}
