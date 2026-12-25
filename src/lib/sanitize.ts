/**
 * Escape HTML special characters and strip javascript: URIs from untrusted agent text.
 */
export function sanitizeAgentText(input: string): string {
  if (!input) return "";
  let s = input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/javascript\s*:/gi, "");
  if (s.length > 20_000) s = s.slice(0, 20_000) + "\n…";
  return s;
}
