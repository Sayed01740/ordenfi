import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocsToc } from "@/components/docs/docs-toc";
import { readDocSource } from "@/lib/docs/content";
import { DOC_GROUPS, DOC_PAGES, getDocNeighbours, getDocPage } from "@/lib/docs/nav";
import { renderDoc } from "@/lib/docs/render";

export const dynamic = "force-static";
export const dynamicParams = false;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return DOC_PAGES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = getDocPage(slug);
  if (!page) return {};
  return {
    title: `${page.title} | Ordenfi docs`,
    description: page.description,
    alternates: { canonical: `/docs/${slug}`, types: { "text/markdown": `/docs/${slug}.md` } },
  };
}

export default async function DocsPage({ params }: Props) {
  const { slug } = await params;
  const page = getDocPage(slug);
  if (!page) notFound();
  const { html, headings } = renderDoc(readDocSource(slug));
  const group = DOC_GROUPS.find((item) => item.pages.some((entry) => entry.slug === slug));
  const { previous, next } = getDocNeighbours(slug);

  return (
    <div className="docs-page">
      <article>
        <header>
          <p className="docs-crumb"><Link href="/docs">Docs</Link> / {group?.title}</p>
          <h1>{page.title}</h1>
          <p className="docs-lead">{page.description}</p>
          <p className="docs-actions">
            <button type="button" data-copy-page={`/docs/${slug}.md`}>Copy page</button>
            <a href={`/docs/${slug}.md`}>View Markdown</a>
            <a href={`https://github.com/Sayed01740/ordenfi/edit/main/content/docs/${slug}.md`} target="_blank" rel="noreferrer">Edit on GitHub</a>
          </p>
        </header>
        {/* Our own Markdown files, rendered while the site is built. */}
        <div className="docs-content" dangerouslySetInnerHTML={{ __html: html }} />
        <nav className="docs-pager" aria-label="Previous and next page">
          {previous ? <Link href={`/docs/${previous.slug}`}><span>Previous</span>{previous.title}</Link> : <span />}
          {next && <Link href={`/docs/${next.slug}`}><span>Next</span>{next.title}</Link>}
        </nav>
      </article>
      <DocsToc key={slug} headings={headings} />
    </div>
  );
}
