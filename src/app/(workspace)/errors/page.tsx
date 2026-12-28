import type { Metadata } from "next";
import { ErrorList } from "@/components/layout/error-list";

export const metadata: Metadata = { title: "Errors | Ordenfi", robots: { index: false, follow: false } };

export default function ErrorsPage() {
  return <ErrorList />;
}
