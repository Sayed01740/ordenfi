import Link from "next/link";
import { Silk } from "@/components/theme/silk";
import { PageHead } from "@/components/theme/page-head";

export default function NotFound() {
  return (
    <main className="relative isolate grid min-h-dvh place-content-center px-4">
      <Silk />
      <PageHead kicker="404" title="Page not found">
        <p>This address does not exist in Ordenfi.</p>
        <Link href="/app" className="button-lit mt-8 inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-medium text-accent-foreground">Go to App</Link>
      </PageHead>
    </main>
  );
}
