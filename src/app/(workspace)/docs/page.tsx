import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LegacyAnchorRedirect } from "@/components/docs/legacy-anchor-redirect";
import { DOC_GROUPS } from "@/lib/docs/nav";

export const metadata: Metadata = {
  title: "Ordenfi documentation",
  description: "Guides for swaps, transfers, bridging, batch payments, invoices and escrow on Arc, plus the API and contract reference.",
  alternates: { canonical: "/docs" },
};

const STARTS = [
  { href: "/docs/quick-start", title: "Make a first payment", text: "Connect a wallet, add USDC and send." },
  { href: "/docs/batch-payments", title: "Pay a team", text: "Up to 200 people with one signature." },
  { href: "/docs/mcp", title: "Connect an AI app", text: "Prepare payments from Claude or Cursor." },
  { href: "/docs/api", title: "Build with the API", text: "Quotes, tokens and protocol volume." },
];

export default function DocsHome() {
  return (
    <article className="docs-home">
      <LegacyAnchorRedirect />
      <h1>Ordenfi documentation</h1>
      <p className="docs-lead">
        Ordenfi is an app for using USDC on Arc: swap, send, bridge, pay a team, invoice a client and hold money in escrow.
        You sign with your own wallet.
      </p>

      <ul className="docs-starts">
        {STARTS.map((item) => (
          <li key={item.href}>
            <Link href={item.href}>
              <strong>{item.title}<ArrowRight aria-hidden="true" size={15} /></strong>
              <span>{item.text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="docs-index">
        {DOC_GROUPS.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <ul>
              {group.pages.map((page) => (
                <li key={page.slug}>
                  <Link href={`/docs/${page.slug}`}>{page.title}</Link>
                  <span>{page.description}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <p className="docs-formats">
        Reading with an AI tool? Use <a href="/llms.txt">llms.txt</a> or the <a href="/llms-full.txt">full text in one file</a>.
        Add <code>.md</code> to any page address for its Markdown.
      </p>
    </article>
  );
}
