import { readFileSync } from "node:fs";
import path from "node:path";
import { DOC_GROUPS, DOC_PAGES, getDocPage } from "./nav";
import { splitSections } from "./render";

/** Read while the site is built; every page that uses these is static. */
const SITE = "https://ordenfi.xyz";

export function readDocSource(slug: string): string {
  if (!getDocPage(slug)) throw new Error(`Unknown docs page: ${slug}`);
  return readFileSync(path.join(process.cwd(), "content", "docs", `${slug}.md`), "utf8").replace(/\r\n/g, "\n").trim();
}

/** One page as standalone Markdown, with links that work outside the site. */
export function docAsMarkdown(slug: string): string {
  const page = getDocPage(slug);
  if (!page) throw new Error(`Unknown docs page: ${slug}`);
  const body = readDocSource(slug).replace(/\]\((\/[^)]*)\)/g, `](${SITE}$1)`);
  return `# ${page.title}\n\n> ${page.description}\n\nSource: ${SITE}/docs/${slug}\n\n${body}\n`;
}

export function allDocsAsMarkdown(): string {
  const intro = `# Ordenfi documentation\n\n> Every page of ${SITE}/docs in one file.\n`;
  return [intro, ...DOC_PAGES.map((page) => docAsMarkdown(page.slug))].join("\n---\n\n");
}

export function llmsIndex(): string {
  const groups = DOC_GROUPS.map(
    (group) => `## ${group.title}\n\n${group.pages.map((page) => `- [${page.title}](${SITE}/docs/${page.slug}.md): ${page.description}`).join("\n")}`,
  );
  return `# Ordenfi

> Non-custodial app for USDC on Arc Mainnet (chain ID 5042): swap, send, bridge, batch payments, invoices, escrow and receipts. The user signs every action in their own wallet, except inside the optional Auto-Pilot vault.

- App: ${SITE}/app
- Docs in one file: ${SITE}/llms-full.txt
- MCP server for AI apps: ${SITE}/api/mcp (Streamable HTTP, no sign-in, cannot sign or send)
- Source code: https://github.com/Sayed01740/ordenfi
- Security contact: support@ordenfi.xyz
- The contracts have not had an external audit.

${groups.join("\n\n")}
`;
}

export type DocSearchEntry = { page: string; group: string; href: string; heading: string; text: string };

export function docSearchIndex(): DocSearchEntry[] {
  return DOC_GROUPS.flatMap((group) =>
    group.pages.flatMap((page) =>
      splitSections(readDocSource(page.slug)).map((section) => ({
        page: page.title,
        group: group.title,
        href: `/docs/${page.slug}${section.id ? `#${section.id}` : ""}`,
        heading: section.heading,
        text: section.heading ? section.text : `${page.description} ${section.text}`,
      })),
    ),
  );
}
