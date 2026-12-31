import type { Metadata } from "next";
import { OrdenfiLanding } from "@/components/landing/ordenfi-landing";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function HomePage() {
  return <OrdenfiLanding />;
}
