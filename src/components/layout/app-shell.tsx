"use client";

import { MotionConfig } from "framer-motion";
import { Navbar } from "@/components/layout/navbar";
import { WalletProvider } from "@/providers/wallet-provider";
import { CinematicFooter } from "@/components/ui/motion-footer";
import { Silk } from "@/components/theme/silk";
import { useMotionOn } from "@/components/theme/motion";

export function AppShell({ children }: { children: React.ReactNode }) {
  const motion = useMotionOn();
  return <MotionConfig reducedMotion={motion ? "never" : "always"}><WalletProvider>
    <div className="ordenfi-shell min-h-screen overflow-x-clip">
      <Silk />
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="app-content">{children}</main>
      <CinematicFooter home={false} />
    </div>
  </WalletProvider></MotionConfig>;
}
