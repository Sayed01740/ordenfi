import { Marked, type Tokens } from "marked";

export type DocHeading = { id: string; text: string; depth: 2 | 3 };
export type DocSection = { id: string; heading: string; text: string };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const plainText = (markdown: string) =>
  markdown
    .replace(/```[a-z]*\n?/g, " ")
    .replace(/^\s*>\s*\[!\w+\]\s*$/gm, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s*\|?[\s:|-]+\|\s*$/gm, " ")
    .replace(/[`*|>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function slugify(text: string): string {
  return plainText(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const COPYABLE = /^(0x[0-9a-fA-F]{40}|https:\/\/\S+)$/;
const CALLOUT = /^\[!(NOTE|TIP|WARNING)\]\s*/;

/** Turns our own Markdown files into HTML. Not for text written by users. */
export function renderDoc(markdown: string): { html: string; headings: DocHeading[] } {
  const headings: DocHeading[] = [];
  const used = new Map<string, number>();
  const marked = new Marked({ gfm: true });

  marked.use({
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading) {
        const base = slugify(text);
        const count = used.get(base) ?? 0;
        used.set(base, count + 1);
        const id = count ? `${base}-${count + 1}` : base;
        if (depth === 2 || depth === 3) headings.push({ id, text: plainText(text), depth });
        const label = this.parser.parseInline(tokens);
        return `<h${depth} id="${id}">${label}<a class="docs-anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>\n`;
      },
      code({ text, lang }: Tokens.Code) {
        return `<div class="docs-code"><div class="docs-code-bar"><span>${escapeHtml(lang || "text")}</span><button type="button" data-copy="block">Copy</button></div><pre tabindex="0"><code>${escapeHtml(text)}</code></pre></div>\n`;
      },
      codespan({ text }: Tokens.Codespan) {
        const code = `<code>${escapeHtml(text)}</code>`;
        return COPYABLE.test(text)
          ? `<span class="docs-copyable">${code}<button type="button" data-copy="inline" aria-label="Copy ${escapeHtml(text)}">Copy</button></span>`
          : code;
      },
      link({ href, tokens }: Tokens.Link) {
        const external = /^https?:/.test(href);
        return `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noreferrer"' : ""}>${this.parser.parseInline(tokens)}</a>`;
      },
      table(token: Tokens.Table) {
        const cell = (item: Tokens.TableCell, tag: "th" | "td") => `<${tag}>${this.parser.parseInline(item.tokens)}</${tag}>`;
        const head = token.header.map((item) => cell(item, "th")).join("");
        const body = token.rows.map((row) => `<tr>${row.map((item) => cell(item, "td")).join("")}</tr>`).join("");
        return `<div class="docs-table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>\n`;
      },
      blockquote({ text }: Tokens.Blockquote) {
        const kind = CALLOUT.exec(text)?.[1];
        const body = marked.parse(text.replace(CALLOUT, ""), { async: false });
        if (!kind) return `<blockquote>${body}</blockquote>\n`;
        const label = { NOTE: "Note", TIP: "Tip", WARNING: "Warning" }[kind];
        return `<aside class="docs-callout" data-kind="${kind.toLowerCase()}"><strong>${label}</strong>${body}</aside>\n`;
      },
    },
  });

  return { html: marked.parse(markdown, { async: false }), headings };
}

/** Splits a page at its headings so search can open the exact section. */
export function splitSections(markdown: string): DocSection[] {
  const sections: Array<{ id: string; heading: string; lines: string[] }> = [{ id: "", heading: "", lines: [] }];
  const used = new Map<string, number>();
  let inCode = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) inCode = !inCode;
    const match = inCode ? null : /^#{2,3} (.+)$/.exec(line);
    if (match) {
      const base = slugify(match[1]);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      sections.push({ id: count ? `${base}-${count + 1}` : base, heading: plainText(match[1]), lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }
  return sections
    .map(({ id, heading, lines }) => ({ id, heading, text: plainText(lines.join("\n")) }))
    .filter((section) => section.heading || section.text);
}
