"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getLandingFooterLinks,
  ORDENFI_SUPPORT_EMAIL,
  ORDENFI_X_HANDLE,
  ORDENFI_X_URL,
} from "@/lib/social";

interface CinematicFooterProps {
  brandName?: string;
  heading?: string;
  subheading?: string;
  primaryActionUrl?: string;
  primaryActionLabel?: string;
  docsUrl?: string;
  xUrl?: string;
  xHandle?: string;
  supportEmail?: string;
  className?: string;
}

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--landing-surface)]";

export function CinematicFooter({
  brandName = "ORDENFI",
  heading = "Your money.",
  subheading = "In order.",
  primaryActionUrl = "/app",
  primaryActionLabel = "Go to App",
  docsUrl = "/docs",
  xUrl = ORDENFI_X_URL,
  xHandle = ORDENFI_X_HANDLE,
  supportEmail = ORDENFI_SUPPORT_EMAIL,
  className,
}: CinematicFooterProps) {
  const { primary, explore } = getLandingFooterLinks({
    supportEmail,
    appUrl: primaryActionUrl,
    appLabel: primaryActionLabel,
    xUrl,
    xHandle,
    docsUrl,
  });
  const [emailLink, appLink, socialLink] = primary;

  return (
    <footer className={cn("mx-auto mb-16 mt-8 w-full max-w-[74rem] px-4 sm:mt-10 sm:px-8", className)}>
      <div className="rounded-[20px] border border-[var(--landing-rule)] bg-[var(--landing-surface)] p-6 text-foreground sm:p-8 lg:p-10">
        <div>
          <h2 className="max-w-[12ch] text-[clamp(2.75rem,6vw,4.75rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-foreground">
            <span className="block">{heading}</span>
            <span className="block text-accent">{subheading}</span>
          </h2>

          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-6">
            <section aria-labelledby="footer-support-heading" className="min-w-0">
              <h3 id="footer-support-heading" className="text-sm font-medium text-[var(--landing-muted)]">Support</h3>
              <a
                href={emailLink.href}
                className={cn("mt-3 inline-flex max-w-full items-center gap-3 text-xl font-medium tracking-[-0.02em] text-foreground underline-offset-4 hover:underline sm:text-2xl", focusRing)}
              >
                <Mail aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" strokeWidth={1.6} />
                <span className="break-all">{emailLink.label}</span>
              </a>
            </section>

            <section aria-labelledby="footer-workspace-heading">
              <h3 id="footer-workspace-heading" className="text-sm font-medium text-[var(--landing-muted)]">Open workspace</h3>
              <Link
                href={appLink.href}
                className={cn("mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground transition-colors duration-200 hover:bg-accent/85", focusRing)}
              >
                {appLink.label}
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </section>

            <section aria-labelledby="footer-social-heading">
              <h3 id="footer-social-heading" className="text-sm font-medium text-[var(--landing-muted)]">Follow along</h3>
              <a
                href={socialLink.href}
                target="_blank"
                rel="noreferrer"
                aria-label={`${socialLink.label} on X (opens in a new tab)`}
                className={cn("mt-3 inline-flex min-h-12 items-center gap-2 rounded-full border border-[var(--landing-rule)] bg-[var(--landing-surface-raised)] px-5 py-3 text-sm font-semibold text-foreground transition-colors duration-200 hover:bg-[var(--landing-canvas)]", focusRing)}
              >
                {socialLink.label}
                <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 opacity-60" />
              </a>
            </section>
          </div>

          <div className="mt-10 border-t border-[var(--landing-rule)] pt-7">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(16rem,0.75fr)]">
              <nav aria-label="Footer" className="min-w-0">
                <h3 className="text-sm font-medium text-[var(--landing-muted)]">Explore</h3>
                <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:max-w-lg sm:grid-cols-4">
                  {explore.map(link => link.href.startsWith("#") ? (
                    <a key={link.href} href={link.href} className={cn("font-medium text-foreground underline-offset-4 hover:underline", focusRing)}>
                      {link.label}
                    </a>
                  ) : (
                    <Link key={link.href} href={link.href} className={cn("font-medium text-foreground underline-offset-4 hover:underline", focusRing)}>
                      {link.label}
                    </Link>
                  ))}
                </div>
              </nav>

              <p className="max-w-[38ch] text-sm leading-relaxed text-[var(--landing-muted)] md:justify-self-end md:text-right">
                Swap, send, and bridge stablecoins on Arc. Review every action and confirm it in your wallet.
              </p>
            </div>

            <div className="mt-8 flex flex-col gap-2 border-t border-[var(--landing-rule)] pt-6 text-xs font-medium uppercase tracking-[0.08em] text-[var(--landing-muted)] sm:flex-row sm:items-center sm:justify-between">
              <span>© 2026 {brandName}</span>
              <span>Built for Arc Network with Circle USDC</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
