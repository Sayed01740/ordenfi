import type { Metadata } from "next";
import { DocsShell } from "@/components/docs/docs-shell";

export const metadata: Metadata = {
  title: "OrdenFi Documentation",
  description:
    "Official OrdenFi documentation: OrdenFiRouterV3 unified swaps, 13 tokenized stocks & RWAs on Arc Mainnet, Circle CCTP v2 bridging, Developer API, fees, security, and V1–V3 changelog.",
};

export default function DocsPage() {
  return <DocsShell />;
}
