import type { DocSearchEntry } from "./content";

/** Every word must appear somewhere; titles and headings count for more. */
export function searchDocs(entries: DocSearchEntry[], query: string, limit = 12): DocSearchEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return entries
    .map((entry, order) => {
      const page = entry.page.toLowerCase();
      const heading = entry.heading.toLowerCase();
      const text = entry.text.toLowerCase();
      let score = 0;
      for (const word of words) {
        const hit = (page.includes(word) ? 6 : 0) + (heading.includes(word) ? 8 : 0) + (text.includes(word) ? 2 : 0);
        if (!hit) return { entry, order, score: 0 };
        score += hit;
      }
      if (!entry.heading && page.includes(words.join(" "))) score += 10;
      return { entry, order, score };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((result) => result.entry);
}

export function searchSnippet(text: string, query: string, length = 130): string {
  const word = query.toLowerCase().split(/\s+/).find((item) => item && text.toLowerCase().includes(item));
  const at = word ? text.toLowerCase().indexOf(word) : 0;
  const start = at > 45 ? text.indexOf(" ", at - 45) + 1 : 0;
  const slice = text.slice(start, start + length);
  return `${start ? "…" : ""}${slice}${start + length < text.length ? "…" : ""}`;
}
