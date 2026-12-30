import { MotionScript } from "@/components/theme/motion-script";
import { ErrorListener } from "@/components/layout/error-listener";
import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Manrope } from "next/font/google";
import { BRAND_DESCRIPTION, BRAND_NAME, BRAND_URL } from "@/lib/brand";
import { ORDENFI_X_HANDLE } from "@/lib/social";
import "./globals.css";
import "./ordenfi-web3-premium.css";

const sans = Manrope({ subsets: ["latin"], variable: "--font-brand", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-jetbrains-mono", display: "swap" });
const title = "Ordenfi — Your money. In order.";
const ogImageUrl = `${BRAND_URL}/og.png?v=3`;

export const metadata: Metadata = {
  metadataBase: new URL(BRAND_URL),
  title,
  description: BRAND_DESCRIPTION,
  applicationName: BRAND_NAME,
  authors: [{ name: BRAND_NAME }],
  keywords: [BRAND_NAME, "Arc Network", "USDC", "stablecoin", "payments", "treasury"],
  icons: {
    icon: [
      { url: "/brand/ordenfi-mark.svg?v=3", type: "image/svg+xml" },
      { url: "/icon-32.png?v=3", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png?v=3", sizes: "180x180", type: "image/png" }],
    shortcut: ["/favicon.ico?v=3"],
  },
  openGraph: {
    type: "website",
    url: BRAND_URL,
    siteName: BRAND_NAME,
    title,
    description: BRAND_DESCRIPTION,
    images: [{
      url: ogImageUrl,
      width: 1200,
      height: 630,
      alt: "Ordenfi — Your money. In order.",
    }],
  },
  twitter: {
    card: "summary_large_image",
    site: ORDENFI_X_HANDLE,
    creator: ORDENFI_X_HANDLE,
    title,
    description: BRAND_DESCRIPTION,
    images: [ogImageUrl],
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#070a08" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning className={sans.variable + " " + mono.variable}><body className="antialiased"><MotionScript /><ErrorListener />{children}</body></html>;
}
