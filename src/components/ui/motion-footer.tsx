import Link from "next/link";
import { AppLink } from "@/components/ui/app-link";
import { ArrowRight, Asterisk } from "lucide-react";
import { Kona3D } from "@/components/theme/kona-3d";
import { Marquee } from "@/components/theme/marquee";
import { MotionSwitch } from "@/components/theme/motion-switch";
import { cn } from "@/lib/utils";
import { ARC_EXPLORER, IS_ARC_MAINNET } from "@/lib/arc-chain";
import { getLandingFooterLinks } from "@/lib/social";

const topics = ["Swap", "Send", "Bridge", "Batch payments", "Escrow", "Invoices", "Payment links", "Kona AI"];
const more = [
  { label: "Workspace", href: "/app" },
  { label: "Analytics", href: "/analytics" },
  { label: "Fees and gas", href: "/docs/fees" },
  { label: "Security", href: "/docs/security" },
];

/** The closing band on every page. `home` keeps section links on the page; elsewhere they lead back to it,
    and Kona stands on the band. */
export function CinematicFooter({ home = true, className }: { home?: boolean; className?: string }) {
  const { primary: [email, , social], explore } = getLandingFooterLinks();
  const linkTo = (href: string) => (!home && href.startsWith("#") ? `/${href}` : href);
  return (
    <footer className={cn("site-footer", className)}>
      <Marquee seconds={40} className="site-topics">{topics.map((topic) => <span key={topic}>{topic}<Asterisk size={26} aria-hidden="true" /></span>)}</Marquee>
      <p className="site-word" aria-hidden="true">ordenfi</p>
      <div className="site-slab">
        {!home && <Kona3D act="hide" className="site-kona" />}
        <div className="site-columns">
          <div><p className="site-name">ordenfi</p><p>Swap, send and bridge stablecoins on Arc. You confirm every action.</p></div>
          <div>
            <p className="site-lead">Talk to us</p>
            <a href={email.href} className="site-mail">{email.label}<ArrowRight size={18} aria-hidden="true" /></a>
            <a href={social.href} target="_blank" rel="noreferrer">{social.label}<span className="sr-only"> on X (opens in a new tab)</span></a>
          </div>
          <nav aria-label="Footer">
            <ul>{explore.map((link) => <li key={link.href}><Link href={linkTo(link.href)}>{link.label}</Link></li>)}</ul>
            <ul>{more.map((link) => <li key={link.href}><AppLink href={link.href}>{link.label}</AppLink></li>)}
              <li><a href={ARC_EXPLORER} target="_blank" rel="noreferrer">Explorer<span className="sr-only"> (opens in a new tab)</span></a></li>
              {!IS_ARC_MAINNET && <li><a href="https://faucet.circle.com" target="_blank" rel="noreferrer">Faucet<span className="sr-only"> (opens in a new tab)</span></a></li>}
            </ul>
          </nav>
        </div>
        <div className="site-end"><span>© 2026 Ordenfi</span><span>Built for Arc Network with Circle USDC</span><MotionSwitch /></div>
      </div>
    </footer>
  );
}
