import { allDocsAsMarkdown } from "@/lib/docs/content";

export const dynamic = "force-static";

export function GET() {
  return new Response(allDocsAsMarkdown(), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
