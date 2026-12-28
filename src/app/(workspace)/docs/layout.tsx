import type { ReactNode } from "react";
import { DocsNav } from "@/components/docs/docs-nav";
import { DocsCopyHandler } from "@/components/docs/docs-copy";
import "./docs.css";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="docs">
      <DocsNav />
      <DocsCopyHandler />
      <div className="docs-body">{children}</div>
    </div>
  );
}
