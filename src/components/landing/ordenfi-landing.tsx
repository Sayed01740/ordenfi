import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { AppLink } from "@/components/ui/app-link";
import { ArrowUpRight, Plus, ShieldCheck, Zap } from "lucide-react";
import { ChainMark } from "@/components/brand/chain-mark";
import { Reveal } from "@/components/theme/reveal";
import { Kona3D } from "@/components/theme/kona-3d";
import { Marquee } from "@/components/theme/marquee";
import { Silk } from "@/components/theme/silk";
import { CinematicFooter } from "@/components/ui/motion-footer";
import { createDraftLink } from "@/lib/action-draft";
import type { RateAmount } from "@/lib/live-rates";
import { ORDENFI_SUPPORT_MAILTO } from "@/lib/social";
import { Costs } from "./costs";
import { HeroStage } from "./hero-stage";
import { LiveBlock, LiveFigures, LiveProvider, ProductBoard, SourceRace, SwapStrip } from "./live";
import { ApproveScene, Example, HelpScene, LanguageScene, LimitScene, OrbScene, PayoutScene, PromptScene } from "./scenes";
import { SettleSections } from "./settle";
import { SiteNav } from "./site-nav";
import styles from "./ordenfi-landing.module.css";

const links = [
  { href: "#features", label: "Features" },
  { href: "#workflow", label: "How it works" },
  { href: "#networks", label: "Networks" },
  { href: "#figures", label: "Figures" },
  { href: "#costs", label: "Costs" },
  { href: "#use-cases", label: "Use cases" },
  { href: "#faq", label: "FAQ" },
  { href: "/analytics", label: "Analytics" },
  { href: "/docs", label: "Docs" },
];

/** The Bridge list in content/docs/bridge.md. Sui can only receive, so it is named in the text. */
const networks = ["Arc", "Base", "Ethereum", "Arbitrum", "Optimism", "Polygon", "Avalanche", "Unichain", "Linea", "HyperEVM", "World Chain"];
const mark = (name: string) => name.replace(" ", "_");

/** Opens the app with the swap filled in. The user still reviews and signs it. */
const swapLink = (amount: RateAmount) => {
  const link = new URL(createDraftLink("https://ordenfi.xyz", { type: "swap", chain: "Arc_Mainnet", amount, tokenIn: "USDC", tokenOut: "EURC" } as Parameters<typeof createDraftLink>[1]));
  return link.pathname + link.hash;
};
const swapLinks: Record<RateAmount, string> = { "10": swapLink("10"), "100": swapLink("100"), "1000": swapLink("1000") };

const steps = [
  { image: "/theme/step-1-connect.svg", title: "Connect", text: "Use the wallet you already have. Your keys stay with you." },
  { image: "/theme/step-2-choose.svg", title: "Choose", text: "Pick swap, send, bridge or another tool, or tell Kona what you need." },
  { image: "/theme/step-3-review.svg", title: "Review", text: "Check the recipient, amount, network and the minimum you will receive." },
  { image: "/theme/step-4-confirm.svg", title: "Confirm", text: "Approve in your wallet, then follow the transfer in Activity." },
] as const;

const useCases = [
  { title: "Pay a team", text: "Import a list, check the total, and pay everyone with one signature.", href: "/docs/batch-payments" },
  { title: "Invoice a client", text: "Share a USDC invoice that reads its paid status from Arc.", href: "/docs/invoices" },
  { title: "Hold money until work is done", text: "Fund an escrow. Release it when the work arrives, or get a refund after the deadline.", href: "/docs/escrow" },
];
const moreCases = [
  { title: "Bring USDC to Arc", text: "Move it from Base, Ethereum, Arbitrum and others through Circle CCTP or LI.FI.", href: "/docs/bridge" },
  { title: "Get paid with a code", text: "Request an exact amount with a link or a QR code.", href: "/docs/receive" },
  { title: "Work from your AI app", text: "Ask Claude, ChatGPT or Cursor to prepare a payment. You still sign it.", href: "/docs/mcp" },
];

const questions = [
  { q: "Does Ordenfi hold my money?", a: "No, with three exceptions that you choose. USDC you add to Unified Balance is held in Circle Gateway until you spend it. Money in an escrow is held by a contract until it is released or refunded. Money in an Auto-Pilot vault is in a separate wallet whose key is stored in your browser, and Kona can spend it up to your limit. Nothing else leaves your wallet until you sign." },
  { q: "Has Ordenfi been audited?", a: "No external firm has audited the contracts. They have automated tests, fuzz tests and static analysis, which find some problems but do not replace an audit." },
  { q: "Do I need ETH?", a: "Not on Arc. Gas is paid in USDC. If you bridge from another chain, you need that chain's gas token there." },
  { q: "Does Ordenfi find the best price?", a: "It compares KyberSwap, Uniswap and LI.FI and ranks them after gas. It does not check every market, so it cannot promise the best price anywhere." },
  { q: "Can I cancel a payment?", a: "Not after Arc confirms it. You can ask the recipient to send it back." },
  { q: "Is my activity private?", a: "Transactions on Arc are public. Saved lists and invoices stay in your browser. Messages to Kona go to an AI provider." },
];

function Kicker({ children }: { children: string }) {
  return (
    <Reveal as="p" className={styles.kicker}>
      <span className="sr-only">{children}</span>
      <span aria-hidden="true">{Array.from(children, (letter, index) => <i key={index} style={{ ["--n" as string]: index }}>{letter}</i>)}</span>
    </Reveal>
  );
}

function Title({ id, children }: { id: string; children: ReactNode }) {
  return <Reveal as="h2" id={id} className="sweep">{children}</Reveal>;
}

function Closing({ text, href, label }: { text: string; href: string; label: string }) {
  return <Reveal className={styles.closing}><p>{text}</p><Link href={href} className={styles.primary}>{label}</Link></Reveal>;
}

function Case({ title, text, href, scene }: { title: string; text: string; href: string; scene?: ReactNode }) {
  return (
    <article className={styles.case}>
      {scene}
      <h3>{title}</h3>
      <p>{text}</p>
      <Link href={href}>Read the guide <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </article>
  );
}

export function OrdenfiLanding() {
  return (
    <div className={styles.landing}><LiveProvider>
      <Silk />
      <SettleSections />
      <a className="skip-link" href="#landing-main">Skip to content</a>
      <SiteNav links={links} />

      <main id="landing-main" tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="landing-title">
          <p className={styles.badge}><b><Zap size={14} aria-hidden="true" />Live</b><LiveBlock /></p>
          <h1 id="landing-title">
            <span><span className={styles.echo} data-letter="K">K</span>eep <em>stablecoins</em></span>{" "}
            <span><span className={styles.boxed}><b>in order</b></span> on Arc</span>
          </h1>
          <p className={styles.lead}>Swap, send, and bridge USDC from one workspace. Do it yourself or let Kona handle it for you.</p>
          <div className={styles.actions}>
            <AppLink href="/app" className={styles.primary}>Go to App</AppLink>
            <Link href="#workflow" className={styles.secondary}>How it works</Link>
          </div>
          <p className={styles.heroKicker}>Connected networks</p>
          <Marquee className={styles.networks}>
            {networks.map((name) => <span key={name}><ChainMark chain={mark(name)} compact size={26} />{name}</span>)}
          </Marquee>
          <HeroStage><ProductBoard links={swapLinks} /></HeroStage>
        </section>

        <section id="features" className={styles.section} aria-labelledby="features-title">
          <h2 id="features-title" className="sr-only">Features</h2>
          <div className={styles.bento}>
            <Reveal className={`${styles.card} ${styles.short}`}><PromptScene /><h3 className="sr-only">Ask Kona in plain words</h3></Reveal>
            <Reveal className={`${styles.card} ${styles.short}`} delay={80}><SwapStrip /><h3 className="sr-only">Swap USDC and EURC</h3></Reveal>
            <Reveal className={styles.card} delay={120}>
              <h3 className={styles.small}>Three sources, ranked after gas</h3>
              <SourceRace />
            </Reveal>
            <Reveal className={`${styles.card} ${styles.limit}`} delay={200}><h3>Auto-Pilot limit per transfer</h3><LimitScene /><p className={styles.fine}>Off by default. You choose the limit.</p></Reveal>
            <Reveal className={styles.card}><ApproveScene /><h3>Kona prepares, you approve</h3><Example /></Reveal>
            <Reveal className={styles.card} delay={120}><LanguageScene /><h3>Write in your own language</h3><Example /></Reveal>
            <Reveal className={styles.card} delay={200}><HelpScene /><h3>Ask when something fails</h3><Example /></Reveal>
          </div>
        </section>

        <section id="workflow" className={styles.section} data-center="" aria-labelledby="workflow-title">
          <header className={styles.heading}>
            <Kicker>How it works</Kicker>
            <Title id="workflow-title">From wallet to settlement</Title>
            <p>Every tool follows the same four steps, so you always know what comes next.</p>
          </header>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <Reveal as="li" key={step.title} className={styles.card} delay={index * 110}>
                <span className={styles.stepTag}>Step {index + 1}</span>
                <Image className={styles.drawing} src={step.image} alt="" width={140} height={120} unoptimized />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </Reveal>
            ))}
          </ol>
          <Closing text="Make your first payment on Arc" href="/docs/quick-start" label="Quick start" />
        </section>

        <section id="networks" className={styles.section} data-split="" aria-labelledby="networks-title">
          <Kicker>Networks</Kicker>
          <div>
            <header className={styles.heading}>
              <Title id="networks-title">Every network, one workspace</Title>
              <p>Move USDC to Arc and back, and let Kona or your own AI app prepare the next step.</p>
            </header>
            <div className={styles.mosaic}>
              <Reveal className={`${styles.card} ${styles.tall}`}><span className={styles.cardTag}><ShieldCheck size={18} aria-hidden="true" />Circle CCTP</span><Image className={styles.drawing} src="/theme/bridge.svg" alt="" width={140} height={120} unoptimized /><h3>Native USDC bridge</h3><p>USDC is burned on one side and minted on the other.</p></Reveal>
              <Reveal className={styles.card} delay={90}><OrbScene /><h3>Kona AI</h3></Reveal>
              <Reveal className={styles.card} delay={160}><div className={styles.apps} aria-hidden="true"><i /><i data-on /><i /></div><h3>Claude, ChatGPT, Cursor</h3></Reveal>
              <Reveal className={`${styles.card} ${styles.wide}`} delay={90}><h3 className={styles.small}>Batch file</h3><PayoutScene /></Reveal>
            </div>
            <div className={styles.platforms}>
              <p>Bridge between Arc and ten other networks. You can also send to Sui.</p>
              <ul>{networks.slice(1).map((name) => <li key={name}><ChainMark chain={mark(name)} compact size={30} /><span className="sr-only">{name}</span></li>)}</ul>
            </div>
            <Closing text="See routes, fees and settlement times" href="/docs/bridge" label="Bridge guide" />
          </div>
        </section>

        <section id="figures" className={styles.section} data-split="" aria-labelledby="figures-title">
          <Kicker>Figures</Kicker>
          <div>
            <header className={styles.heading}>
              <Title id="figures-title">Numbers you can check yourself</Title>
              <p>Counted from confirmed transactions. This page checks again every 20 seconds.</p>
            </header>
            <LiveFigures />
            <Closing text="More detail on these totals" href="/analytics" label="Analytics" />
          </div>
        </section>

        <section id="use-cases" className={styles.section} aria-labelledby="use-cases-title">
          <div className={styles.cases}>
            <div>
              <Kicker>Use cases</Kicker>
              <header className={styles.heading}>
                <Title id="use-cases-title">What you can do with it</Title>
                <p>Six everyday jobs, each with a short guide.</p>
              </header>
              <div className={styles.portrait}><p>Kona<small>AI assistant at Ordenfi</small></p><Kona3D act="wink" /></div>
            </div>
            <Marquee vertical seconds={38}>{useCases.map((item) => <Case key={item.title} {...item} />)}</Marquee>
            <Marquee vertical reverse seconds={34}>{moreCases.map((item) => <Case key={item.title} {...item} />)}</Marquee>
          </div>
        </section>

        <section id="costs" className={styles.section} data-center="" aria-labelledby="costs-title">
          <header className={styles.heading}>
            <Kicker>Costs</Kicker>
            <Title id="costs-title">Explore our fees</Title>
            <p>No subscription. Escrow takes 0.5% when the worker is paid. Network gas goes to Arc, and bridges show their own fees before you sign.</p>
          </header>
          <Costs />
          <Closing text="All fees, action by action" href="/docs/fees" label="Fees and gas" />
        </section>

        <section id="faq" className={styles.section} data-center="" aria-labelledby="faq-title">
          <header className={styles.heading}>
            <Kicker>FAQ</Kicker>
            <Title id="faq-title">Common questions about Ordenfi</Title>
          </header>
          <div className={styles.faq}>
            {questions.map((item, index) => <Reveal key={item.q} delay={index * 50}><details name="faq"><summary>{item.q}<Plus size={20} aria-hidden="true" /></summary><p>{item.a}</p></details></Reveal>)}
          </div>
          <Closing text="Still have questions?" href={ORDENFI_SUPPORT_MAILTO} label="Get help" />
        </section>

        <section className={styles.ready} aria-labelledby="ready-title">
          <Kona3D act="happy" />
          <h2 id="ready-title">Ready? Open the app!</h2>
          <p>Connect a wallet, or look around first. Nothing asks for a signature until you review it.</p>
          <div className={styles.actions}><AppLink href="/app">Go to App</AppLink><Link href="/docs">Read the docs</Link></div>
        </section>
      </main>

      <CinematicFooter />
    </LiveProvider></div>
  );
}
