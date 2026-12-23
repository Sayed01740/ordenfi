/**
 * Minimal sanitizer for agent markdown rendered via dangerouslySetInnerHTML.
 * Strips scripts, event handlers, and dangerous URLs.
 */

export function sanitizeAgentText(input: string): string {
  if (!input) return "";
  let s = input;
  // Multi-pass strip script/style/iframe/svg/img dangerous tags & handlers
  for (let i = 0; i < 3; i++) {
    s = s.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
    s = s.replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "");
    s = s.replace(/<\/?(script|style|iframe|object|embed|svg|img)[^>]*>/gi, "");
    s = s.replace(/[\s/]+on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    s = s.replace(/javascript\s*:/gi, "");
  }
  if (s.length > 20_000) s = s.slice(0, 20_000) + "\n…";
  return s;
}
