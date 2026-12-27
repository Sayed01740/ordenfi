/**
 * Strip active content (script/style blocks, event handlers, javascript: URIs) from
 * untrusted agent text. The result is still plain text, not safe HTML: escape it once,
 * where it is rendered. Escaping here too makes apostrophes show up as "&#39;".
 */
export function sanitizeAgentText(input: string): string {
  if (!input) return "";
  let s = input
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[a-z/][^>]*>/gi, (tag) => tag.replace(/[\s/]on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, " "))
    .replace(/javascript\s*:/gi, "");
  if (s.length > 20_000) s = s.slice(0, 20_000) + "\n…";
  return s;
}
