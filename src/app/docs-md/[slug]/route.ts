import { docAsMarkdown } from "@/lib/docs/content";
import { DOC_PAGES } from "@/lib/docs/nav";

/** Served as /docs/<slug>.md through a rewrite in next.config.js. */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_PAGES.map(({ slug }) => ({ slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return new Response(docAsMarkdown(slug), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
