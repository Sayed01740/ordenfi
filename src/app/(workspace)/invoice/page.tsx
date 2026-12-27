import type { Metadata } from "next";
import { InvoiceView } from "@/components/pay/invoice-view";

export const metadata: Metadata = { title: "Invoice | Ordenfi", robots: { index: false, follow: false } };

export default function InvoicePage() {
  return <InvoiceView />;
}
