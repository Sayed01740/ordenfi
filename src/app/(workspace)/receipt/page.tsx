import type { Metadata } from "next";
import { ReceiptView } from "@/components/pay/receipt-view";

export const metadata: Metadata = { title: "Payment receipt | Ordenfi", robots: { index: false, follow: false } };

export default function ReceiptPage() {
  return <ReceiptView />;
}
