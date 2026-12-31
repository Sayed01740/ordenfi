"use client";

import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { AppLink } from "@/components/ui/app-link";
import { ArrowLeftRight, ArrowUpRight, Check, Repeat2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { BrandLogo } from "@/components/brand/logo";
import { TokenMark } from "@/components/brand/token-mark";
import type { LiveNetwork } from "@/lib/live-network";
import type { LiveRates, RateAmount } from "@/lib/live-rates";
import styles from "./ordenfi-landing.module.css";

/** Every price and total on the home page comes from here. When a source does not answer, the page says so. */
type Feed<T> = { data: T | null; failed: boolean };
type Live = { network: Feed<LiveNetwork>; rates: Feed<LiveRates>; amount: RateAmount; setAmount: (amount: RateAmount) => void };

const waiting = { data: null, failed: false };
const LiveContext = createContext<Live>({ network: waiting, rates: waiting, amount: "100", setAmount: () => {} });
const useLive = () => useContext(LiveContext);

/** Reads now, then again on a timer while the tab is visible. */
function useFeed<T>(url: string, everyMs: number): Feed<T> {
  const [state, setState] = useState<Feed<T> & { url: string }>({ ...waiting, url });
  useEffect(() => {
    let active = true;
    const read = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as T;
        if (active) setState({ url, data, failed: false });
      } catch {
        if (active) setState({ url, data: null, failed: true });
      }
    };
    void read();
    const timer = setInterval(read, everyMs);
    document.addEventListener("visibilitychange", read);
    return () => { active = false; clearInterval(timer); document.removeEventListener("visibilitychange", read); };
  }, [url, everyMs]);
  return state.url === url ? state : waiting;
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const [amount, setAmount] = useState<RateAmount>("100");
  const network = useFeed<LiveNetwork>("/api/live/network", 20_000);
  const rates = useFeed<LiveRates>(`/api/live/rates?amount=${amount}`, 5 * 60_000);
  return <LiveContext.Provider value={{ network, rates, amount, setAmount }}>{children}</LiveContext.Provider>;
}

const whole = (value: number) => Math.round(value).toLocaleString("en-US");
const money = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const small = (value: number) => (value < 0.1 ? value.toPrecision(2) : value.toFixed(2));
const explorer = "https://explorer.arc.io";

/** A figure, a quiet placeholder while it loads, or a plain statement that it is missing. */
function Value({ feed, children }: { feed: Feed<unknown>; children: ReactNode }) {
  if (children) return <>{children}</>;
  return feed.failed ? <span className={styles.missing}>Not available</span> : <span className={styles.loading}><span className="sr-only">Loading</span></span>;
}

export function LiveBlock() {
  const { network } = useLive();
  return <>{network.data ? <>Arc block <span className={styles.figure}>{whole(network.data.block)}</span></> : "On Arc Mainnet"}</>;
}

const gasRows = [{ action: "send", name: "Send" }, { action: "bridge", name: "Bridge" }, { action: "swap", name: "Swap" }] as const;
const tools = ["Swap", "Send", "Bridge", "Receive", "Batch Payments", "Escrow", "Buy USDC", "Unified Balance"];
const amounts: RateAmount[] = ["10", "100", "1000"];

function Minutes({ at }: { at: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  return <>{minutes < 1 ? "less than a minute ago" : minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`}</>;
}

export function ProductBoard({ links }: { links: Record<RateAmount, string> }) {
  const { network, rates, amount, setAmount } = useLive();
  const name = useId();
  const best = rates.data?.quotes[0];
  const gas = network.data?.gas;
  const most = Math.max(...gasRows.map((row) => gas?.[row.action]?.feeUsdc ?? 0));
  return (
    <>
      <div className={styles.product}>
        <div className={styles.productTop}>
          <BrandLogo variant="full" height={30} />
          <span className={styles.productNote}>Live prices, no wallet needed</span>
          <AppLink href={links[amount]} className={styles.productCta}>Open this swap</AppLink>
        </div>
        <ul className={styles.productTools} aria-label="Tools in the app">{tools.map((tool, index) => <li key={tool} data-on={index === 0 || undefined}>{index === 0 ? <ArrowLeftRight size={16} aria-hidden="true" /> : <i />}{tool}</li>)}</ul>
        <div className={styles.productBody}>
          <div className={styles.legs}>
            <fieldset>
              <legend>You pay</legend>
              <div className={styles.amounts}>{amounts.map((value) => (
                <label key={value}><input type="radio" name={name} value={value} checked={amount === value} onChange={() => setAmount(value)} /><span>{whole(Number(value))}</span></label>
              ))}</div>
              <span><TokenMark token="USDC" size={22} />USDC</span>
            </fieldset>
            <div aria-live="polite"><small>You receive</small><b><Value feed={rates}>{best && money(best.out)}</Value></b><span><TokenMark token="EURC" size={22} />EURC</span></div>
            <div><small>Best source now</small><b><Value feed={rates}>{best?.name}</Value></b><span><Check size={16} aria-hidden="true" />After gas</span></div>
          </div>
          <div className={styles.charts}>
            <div>
              <p>Arc gas people paid, in USDC</p>
              <div className={styles.bars}>{gasRows.map(({ action, name }) => {
                const paid = gas?.[action];
                return (
                  <div key={action}>
                    <i style={{ height: paid && most ? `${(paid.feeUsdc / most) * 100}%` : 0 }} />
                    <b><Value feed={gas ? { data: null, failed: true } : network}>{paid && small(paid.feeUsdc)}</Value></b>
                    <small>{name}</small>
                    {paid && <a href={`${explorer}/tx/${paid.txHash}`} target="_blank" rel="noreferrer" aria-label={`Newest ${name.toLowerCase()} on Arc Explorer`}>Latest <ArrowUpRight size={13} aria-hidden="true" /></a>}
                  </div>
                );
              })}</div>
              <small className={styles.basis}>{gas ? `Middle fee of the newest ${gasRows.flatMap(({ action, name }) => gas[action] ? [`${gas[action].count} ${name.toLowerCase()}s`] : []).join(", ")} through our router.` : ""}</small>
            </div>
            <div>
              <p>EURC you receive</p>
              <ul>{["KyberSwap", "LI.FI", "Uniswap"].map((source) => ({ source, out: rates.data?.quotes.find((quote) => quote.name === source)?.out }))
                .sort((a, b) => (b.out ?? 0) - (a.out ?? 0))
                .map(({ source, out }) => <li key={source} data-best={(best && source === best.name) || undefined}><span>{source}</span><b><Value feed={rates.data ? { data: null, failed: true } : rates}>{out && money(out)}</Value></b></li>)}</ul>
            </div>
          </div>
        </div>
      </div>
      <p className={styles.example}>
        {rates.data ? <>Prices checked <Minutes at={rates.data.checkedAt} />. Uniswap pools are priced through KyberSwap. The app gets a fresh price before you sign.</> : rates.failed ? "Prices cannot be read right now. The app gets a fresh one before you sign." : "Reading prices from three sources."}
      </p>
    </>
  );
}

export function SwapStrip() {
  const { rates, amount } = useLive();
  const best = rates.data?.quotes[0];
  return (
    <div className={styles.strip}>
      <span><TokenMark token="USDC" size={34} /><b>{whole(Number(amount))}<small>USDC</small></b></span>
      <Repeat2 size={20} aria-hidden="true" />
      <span><TokenMark token="EURC" size={34} /><b><Value feed={rates}>{best && money(best.out)}</Value><small>EURC</small></b></span>
    </div>
  );
}

/** How far each source is behind the best one. */
export function SourceRace() {
  const { rates, amount } = useLive();
  const quotes = rates.data?.quotes;
  if (!quotes) return <div className={styles.race}><Value feed={rates}>{null}</Value></div>;
  const best = quotes[0].net;
  const gap = Math.max(best - quotes[quotes.length - 1].net, 0.000001);
  return (
    <div className={styles.race}>
      <ol>{quotes.map((quote, index) => (
        <li key={quote.name} data-best={index === 0 || undefined}>
          <span>{quote.name}</span><b>{index === 0 ? "Best" : `−${money(best - quote.net)}`}</b>
          <i style={{ ["--w" as string]: `${((best - quote.net) / gap) * 100}%` }} />
        </li>
      ))}</ol>
      <p>EURC behind the best, after gas, for {whole(Number(amount))} USDC</p>
    </div>
  );
}

/** A working code, so a phone can open the app from a computer screen. */
export function AppCode() {
  return <div className={styles.code}><QRCodeSVG value="https://ordenfi.xyz/app" size={168} marginSize={2} bgColor="#edf6e2" fgColor="#14210f" title="QR code that opens ordenfi.xyz/app" /></div>;
}

const ROUTER = "0x11a77a75f468e57fa8c009f54764e389b4f3fe32";

export function LiveFigures() {
  const { network } = useLive();
  const volume = network.data?.volume;
  const feed = network.data ? { data: null, failed: true } : network;
  const rows: { label: string; value?: string; unit?: string }[] = [
    { label: "Moved through Ordenfi", value: volume ? money(volume.total) : undefined, unit: "USDC" },
    { label: "Swapped", value: volume ? money(volume.swap) : undefined, unit: "USDC" },
    { label: "Sent", value: volume ? money(volume.send) : undefined, unit: "USDC" },
    { label: "Bridged", value: volume ? money(volume.bridge) : undefined, unit: "USDC" },
    { label: "Actions counted", value: volume ? whole(volume.actions) : undefined },
    { label: "Latest Arc block", value: network.data ? whole(network.data.block) : undefined },
  ];
  return (
    <>
      <dl className={styles.figures}>{rows.map((row) => <div key={row.label} className={styles.card}><dt>{row.label}</dt><dd><Value feed={feed}>{row.value && <>{row.value}{row.unit && <small>{row.unit}</small>}</>}</Value></dd></div>)}</dl>
      {volume?.counting && <p className={styles.fine}>Older transactions are still being counted, so these totals may rise.</p>}
      <p className={styles.source}><a href={`${explorer}/address/${ROUTER}`} target="_blank" rel="noreferrer">Check the Ordenfi router on Arc Explorer <ArrowUpRight size={15} aria-hidden="true" /></a></p>
    </>
  );
}

/** The middle fee people paid for this action, once it is known. */
export function PaidFee({ action }: { action: "send" | "bridge" | "swap" }) {
  const { network } = useLive();
  const paid = network.data?.gas[action];
  return <><b><Value feed={network.data ? { data: null, failed: true } : network}>{paid && small(paid.feeUsdc)}</Value></b>{paid && <small>USDC, middle of {paid.count} real transactions</small>}</>;
}
