import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "@/lib/mcp/tools";
import { allDocsAsMarkdown, docAsMarkdown, docSearchIndex, llmsIndex, readDocSource } from "./content";
import { DOC_PAGES, LEGACY_DOC_ANCHORS, getDocNeighbours } from "./nav";
import { renderDoc, splitSections } from "./render";
import { searchDocs } from "./search";

const root = process.cwd();
const hrefs = new Set(DOC_PAGES.map((page) => `/docs/${page.slug}`));

describe("docs pages", () => {
  it("has exactly one text file for each page", () => {
    const files = readdirSync(path.join(root, "content", "docs")).map((file) => file.replace(/\.md$/, "")).sort();
    expect(files).toEqual(DOC_PAGES.map((page) => page.slug).sort());
  });

  it.each(DOC_PAGES.map((page) => page.slug))("%s has working links and valid headings", (slug) => {
    const source = readDocSource(slug);
    expect(source).not.toMatch(/^# /m);
    for (const [, href] of source.matchAll(/\]\((\/[^)]*)\)/g)) {
      const [target, anchor] = href.split("#");
      if (target.startsWith("/docs/")) {
        expect(hrefs, href).toContain(target);
        if (anchor) expect(renderDoc(readDocSource(target.slice(6))).headings.map((item) => item.id)).toContain(anchor);
      } else if (target.startsWith("/brand/")) {
        expect(existsSync(path.join(root, "public", target)), href).toBe(true);
      } else {
        expect(["/app", "/analytics"], href).toContain(target);
      }
    }
    const ids = renderDoc(source).headings.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(splitSections(source).map((section) => section.id).filter(Boolean)).toEqual(ids);
  });

  it("sends every old #link to a page that exists", () => {
    for (const target of Object.values(LEGACY_DOC_ANCHORS)) expect(target === "/docs" || hrefs.has(target)).toBe(true);
  });

  it("links pages in order", () => {
    expect(getDocNeighbours(DOC_PAGES[0].slug)).toEqual({ previous: undefined, next: DOC_PAGES[1] });
    expect(getDocNeighbours(DOC_PAGES[DOC_PAGES.length - 1].slug).next).toBeUndefined();
  });
});

describe("docs facts", () => {
  it("lists every MCP tool and no others", () => {
    const listed = [...readDocSource("mcp").matchAll(/^\| `(\w+)` \|/gm)].map((match) => match[1]);
    expect(listed.sort()).toEqual(MCP_TOOLS.map((tool) => tool.name).sort());
  });

  it("uses the addresses from the deployment record", () => {
    const file = readFileSync(path.join(root, "contracts", "deployments", "arc-mainnet.json"), "utf8").replace(/^\uFEFF/, "");
    const { contracts } = JSON.parse(file) as { contracts: Record<string, { address: string }> };
    const page = readDocSource("contracts").toLowerCase();
    for (const { address } of Object.values(contracts)) expect(page).toContain(address.toLowerCase());
  });
});

describe("docs output", () => {
  it("escapes code and adds copy buttons to addresses", () => {
    const { html } = renderDoc("## A `b`\n\n`<img>` and `0x3600000000000000000000000000000000000000`\n\n> [!WARNING]\n> Careful.");
    expect(html).toContain('<h2 id="a-b">');
    expect(html).toContain("&lt;img&gt;");
    expect(html).toContain('data-copy="inline"');
    expect(html).toContain('data-kind="warning"');
    expect(html).not.toContain("[!WARNING]");
  });

  it("writes Markdown that works outside the site", () => {
    expect(docAsMarkdown("swap")).toMatch(/^# Swap\n/);
    expect(allDocsAsMarkdown()).not.toMatch(/\]\(\//);
    for (const page of DOC_PAGES) expect(llmsIndex()).toContain(`/docs/${page.slug}.md`);
  });

  it("finds text inside a page, not only titles", () => {
    const entries = docSearchIndex();
    expect(searchDocs(entries, "invoice")[0].href).toBe("/docs/invoices");
    expect(searchDocs(entries, "SlippageExceeded")[0].href).toBe("/docs/errors-and-limits#contract-errors");
    expect(searchDocs(entries, "0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0").length).toBeGreaterThan(0);
    expect(searchDocs(entries, "zzzz")).toEqual([]);
    expect(searchDocs(entries, "  ")).toEqual([]);
  });
});
