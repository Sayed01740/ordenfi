"use client";

import { PageHead } from "@/components/theme/page-head";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WhenNear } from "@/components/ui/when-near";
import { canLoadAhead, whenIdle } from "@/lib/idle";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { formatUsd } from "@/lib/utils";
import { useProtocolVolume, type ProtocolFeedStatus } from "@/components/analytics/use-protocol-volume";
import {
  computeSuccessRate,
  computeTxUsdVolume,
  filterCompletedUsdTransactions,
  parseTxDate,
  selectAnalyticsTransactions,
} from "@/lib/analytics-volume";
import type { ProtocolVolumeSummary } from "@/lib/protocol-volume";

const ChartFallback = () => (
  <div className="flex h-56 min-h-[224px] items-center justify-center rounded-xl bg-muted/30">
    <span className="text-xs text-muted-foreground">Loading chart...</span>
  </div>
);

const VolumeAreaChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.VolumeAreaChart),
  { ssr: false, loading: ChartFallback },
);
const ChainUsagePieChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.ChainUsagePieChart),
  { ssr: false, loading: ChartFallback },
);
const AllocationBarChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AllocationBarChart),
  { ssr: false, loading: ChartFallback },
);

/** The page is in English, so numbers and dates are too. The device's own language would not match what the server sent. */
const LOCALE = "en-US";
const never = () => () => {};

const formatUsdc = (value: number) =>
  Number.isFinite(value)
    ? value.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 6 })
    : "0.00";

const CHAIN_COLORS: Record<string, string> = {
  Arc: "var(--color-accent)",
  Base: "var(--color-chart-base)",
  Ethereum: "var(--color-chart-ethereum)",
  Arbitrum: "var(--color-chart-arbitrum)",
  Other: "var(--color-muted-foreground)",
};

function shortChain(id?: string | null): string {
  if (!id) return "Other";
  if (id.includes("Arc")) return "Arc";
  if (id.includes("Base")) return "Base";
  if (id.includes("Ethereum") || id === "ETH") return "Ethereum";
  if (id.includes("Arbitrum")) return "Arbitrum";
  return id.replace(/_/g, " ").split(" ")[0] || "Other";
}

const HISTORY_REFRESH_MS = 30_000;

const FEED_BADGE: Record<ProtocolFeedStatus, { label: string; tone: string; dot: string }> = {
  connecting: { label: "Connecting", tone: "border-border bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
  live: { label: "Live", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400", dot: "bg-emerald-400 animate-pulse" },
  syncing: { label: "Syncing", tone: "border-amber-500/30 bg-amber-500/10 text-amber-400", dot: "bg-amber-400 animate-pulse" },
  delayed: { label: "Delayed", tone: "border-amber-500/30 bg-amber-500/10 text-amber-400", dot: "bg-amber-400" },
};

export function AnalyticsClient({
  initialProtocolVolume,
}: {
  initialProtocolVolume: ProtocolVolumeSummary | null;
}) {
  const { balances, transactions: allTransactions, networkMode, hydrate, walletAddress, authenticated, loadServerTransactions, loadDemoTransactions, refreshBalances } = usePilotStore(useShallow((state) => ({ balances: state.balances, transactions: state.transactions, networkMode: state.networkMode, hydrate: state.hydrate, walletAddress: state.walletAddress, authenticated: state.authenticated, loadServerTransactions: state.loadServerTransactions, loadDemoTransactions: state.loadDemoTransactions, refreshBalances: state.refreshBalances })));
  const {
    summary: protocolVolume,
    loading: protocolLoading,
    status: feedStatus,
    ageMs,
  } = useProtocolVolume(initialProtocolVolume);
  const feedBadge = FEED_BADGE[feedStatus];
  // The last seven days depend on the visitor's own clock, which the server cannot know.
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const transactions = useMemo(
    () => selectAnalyticsTransactions(allTransactions, networkMode),
    [allTransactions, networkMode],
  );

  // Fetch the chart code while the page is quiet, not in the middle of a scroll.
  useEffect(() => whenIdle(() => {
    if (canLoadAhead()) void import("@/components/analytics/analytics-charts").catch(() => {});
  }), []);

  useEffect(() => {
    hydrate();
    if (!walletAddress) return;
    const refresh = () => {
      if (document.hidden) return;
      if (authenticated) void loadServerTransactions(walletAddress);
      refreshBalances();
    };
    refresh();
    const timer = setInterval(refresh, HISTORY_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [hydrate, walletAddress, authenticated, loadServerTransactions, refreshBalances]);

  const stats = useMemo(() => {
    const success = computeSuccessRate(transactions);

    const completedUsdc = filterCompletedUsdTransactions(
      transactions,
      networkMode === "testnet" ? "testnet" : "mainnet",
    );

    const volumeUsdc = completedUsdc.reduce((sum, t) => sum + computeTxUsdVolume(t), 0);
    const fees = transactions
      .map((t) => t.feeUsd)
      .filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0);
    const avgFee = fees.length === 0 ? null : fees.reduce((a, b) => a + b, 0) / fees.length;

    const days: { day: string; date: string; fullDate: string; volume: number; count: number }[] = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const targetDateStr = d.toDateString();

      const dayTx = completedUsdc.filter((t) => {
        const txDate = parseTxDate(t.createdAt);
        return txDate ? txDate.toDateString() === targetDateStr : false;
      });

      const dayVolume = dayTx.reduce((sum, t) => sum + computeTxUsdVolume(t), 0);
      days.push({
        day: d.toLocaleDateString(LOCALE, { weekday: "short" }),
        date: d.toLocaleDateString(LOCALE, { month: "short", day: "numeric" }),
        fullDate: d.toLocaleDateString(LOCALE),
        volume: Number(dayVolume.toFixed(6)),
        count: dayTx.length,
      });
    }

    const chainCounts = new Map<string, number>();
    for (const t of transactions) {
      const c = shortChain(t.toChain || t.fromChain);
      chainCounts.set(c, (chainCounts.get(c) || 0) + 1);
    }
    const chainUsage = [...chainCounts.entries()].map(([name, count]) => ({
      name,
      count,
      percentage: transactions.length ? (count / transactions.length) * 100 : 0,
      color: CHAIN_COLORS[name] || CHAIN_COLORS.Other,
    }));

    return {
      successRate: success.rate,
      successCount: success.succeeded,
      finishedCount: success.finished,
      volumeUsdc,
      avgFee,
      days,
      chainUsage,
      empty: transactions.length === 0,
    };
  }, [transactions, networkMode]);

  const allocation = balances.balances.map((b) => ({
    name: `${b.token} on ${b.chainLabel || String(b.chain)}`,
    value: b.usdValue,
  }));

  const hasRecentVolume = stats.days.some((day) => day.volume > 0 || day.count > 0);
  const total7dVolume = stats.days.reduce((acc, d) => acc + d.volume, 0);

  return (
    <div className="mx-auto max-w-7xl px-0 py-8 text-foreground sm:px-6 sm:py-8">
      <PageHead kicker="Live from Arc" title="Analytics">
          <p>
            Protocol activity on Arc, plus your own transactions
            {stats.empty ? ". No transactions recorded yet." : ` · ${transactions.length} tx recorded`}
          </p>
        {stats.empty && (
          <button
            type="button"
            onClick={() => loadDemoTransactions()}
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-accent/40 bg-accent/10 px-5 py-1.5 text-sm font-medium text-accent hover:bg-accent/20 transition-colors"
          >
            Load sample activity
          </button>
        )}
      </PageHead>

      <Card className="mb-5 min-w-0 border-accent/25 bg-card">
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex min-h-[22px] items-center text-xs font-medium uppercase tracking-wider text-accent">
                    Protocol Volume (Arc Mainnet)
                  </span>
                  <span role="status" className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${feedBadge.tone}`}>
                    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${feedBadge.dot}`} />
                    {feedBadge.label}
                  </span>
                  {protocolVolume?.lastScannedBlock ? (
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-mono tabular-nums text-muted-foreground">
                      Block #{protocolVolume.lastScannedBlock.toLocaleString(LOCALE)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
                  {protocolLoading && !protocolVolume
                    ? "Loading…"
                    : protocolVolume
                      ? `${formatUsdc(protocolVolume.totalUsdc)} USDC`
                      : "Unavailable"}
                </div>
                {protocolVolume && (
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    {typeof protocolVolume.routerUsdc === "number"
                      ? `${formatUsdc(protocolVolume.routerUsdc)} from OrdenFi routers · ${formatUsdc(protocolVolume.recordedUsdc ?? 0)} from other app routes`
                      : null}
                    {ageMs !== null ? ` · Updated ${Math.round(ageMs / 1000)}s ago` : null}
                  </p>
                )}
              </div>
              {protocolVolume && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: "Send", val: protocolVolume.sendUsdc },
                    { label: "Bridge", val: protocolVolume.bridgeUsdc },
                    { label: "Swap", val: protocolVolume.swapUsdc },
                    { label: "Agent", val: protocolVolume.agentUsdc },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
                      <div className="text-xs text-muted-foreground">{item.label}</div>
                      <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                        {formatUsdc(item.val)} USDC
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
      </Card>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Unified balance",
            value: allocation.length ? formatUsd(balances.totalUsd) : "N/A",
            subtitle: "Latest balance snapshot",
          },
          {
            label: "Tx success rate",
            value: stats.successRate === null ? "N/A" : `${stats.successRate.toFixed(1)}%`,
            subtitle: `${stats.successCount} successful of ${stats.finishedCount} finished`,
          },
          {
            label: "Completed USDC volume",
            value: `${formatUsdc(stats.volumeUsdc)} USDC`,
            subtitle: "Successful volume in your history",
          },
          {
            label: "Avg network fee",
            value: stats.avgFee === null ? "N/A" : formatUsd(stats.avgFee),
            subtitle: "Average fee per transaction",
          },
        ].map((s) => (
          <Card key={s.label} className="min-w-0 border-border bg-card">
            <CardContent className="p-5">
              <div className="text-xs font-medium text-muted-foreground">{s.label}</div>
              <div className="mt-2 break-words text-2xl font-semibold tabular-nums text-foreground">{s.value}</div>
              <p className="mt-2 text-xs text-muted-foreground">{s.subtitle}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="min-w-0 border-border bg-card lg:col-span-3">
          <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-sm text-foreground">Completed USDC volume (last 7 days)</CardTitle>
              <p className="text-xs text-muted-foreground">Successful USDC amounts by date.</p>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">
                {formatUsdc(total7dVolume)} USDC
              </span>
              <p className="text-xs text-muted-foreground mt-0.5">7-day total</p>
            </div>
          </CardHeader>
          <CardContent>
            <WhenNear fallback={<ChartFallback />}><VolumeAreaChart days={stats.days} /></WhenNear>

            {!hasRecentVolume && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span>No completed USDC transactions recorded in the last 7 calendar days.</span>
                {stats.empty && (
                  <button
                    type="button"
                    onClick={() => loadDemoTransactions()}
                    className="font-medium text-accent hover:underline ml-2 min-h-9 max-lg:min-h-11 shrink-0"
                  >
                    Load sample activity
                  </button>
                )}
              </div>
            )}

            <details className="mt-4 text-sm">
              <summary className="cursor-pointer py-3 font-medium text-accent hover:underline">
                View daily volume breakdown
              </summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <caption className="mb-2 text-left text-muted-foreground">
                    Completed USDC volume and transaction counts, last 7 local dates.
                  </caption>
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="py-2 pr-3">Date</th>
                      <th scope="col" className="py-2 pr-3">Day</th>
                      <th scope="col" className="py-2 pr-3 text-right">Volume (USDC)</th>
                      <th scope="col" className="py-2 text-right">Completed tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inBrowser && stats.days.map((day) => (
                      <tr key={day.date} className="border-b border-border/50 hover:bg-muted/30">
                        <th scope="row" className="py-2 pr-3 font-normal">{day.date}</th>
                        <td className="py-2 pr-3 text-muted-foreground">{day.day}</td>
                        <td className="py-2 pr-3 text-right font-medium text-foreground">{formatUsdc(day.volume)}</td>
                        <td className="py-2 text-right text-muted-foreground">{day.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </CardContent>
        </Card>

        <Card className="min-w-0 border-border bg-card lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm text-foreground">Chain usage</CardTitle>
            <p className="text-xs text-muted-foreground">Transaction distribution by network.</p>
          </CardHeader>
          <CardContent>
            {stats.empty ? (
              <p className="flex min-h-48 items-center justify-center rounded-xl bg-muted p-5 text-center text-sm text-muted-foreground">
                No transactions recorded. Chain usage will appear when transactions are available.
              </p>
            ) : (
              <>
                <WhenNear fallback={<ChartFallback />}><ChainUsagePieChart chainUsage={stats.chainUsage} /></WhenNear>
                <ul aria-label="Chain usage counts and shares" className="mt-3 space-y-2 text-xs">
                  {stats.chainUsage.map((c) => (
                    <li key={c.name} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-foreground">
                        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                        {c.name}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {c.count} / {transactions.length} tx ({c.percentage < 0.1 ? "<0.1" : c.percentage.toFixed(1)}%)
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 border-border bg-card lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-sm text-foreground">Stablecoin allocation</CardTitle>
            <p className="text-xs text-muted-foreground">Latest available balance values, in USD.</p>
          </CardHeader>
          <CardContent>
            {allocation.some((b) => b.value > 0) ? (
              <WhenNear fallback={<ChartFallback />}><AllocationBarChart allocation={allocation} /></WhenNear>
            ) : (
              <p className="flex min-h-40 items-center justify-center rounded-xl bg-muted p-5 text-center text-sm text-muted-foreground">
                {allocation.length === 0
                  ? "No balance data available. Connect your wallet and refresh balances to see allocation."
                  : "No positive stablecoin balances in the latest snapshot."}
              </p>
            )}
            {allocation.length > 0 && (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer py-3 font-medium text-accent hover:underline">
                  View allocation data
                </summary>
                <table className="mt-3 w-full text-left text-xs tabular-nums">
                  <caption className="mb-2 text-left text-muted-foreground">
                    Stablecoin balances by token and network, valued in USD.
                  </caption>
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="py-2 pr-3">Token / network</th>
                      <th scope="col" className="py-2">Value (USD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocation.map((b, i) => (
                      <tr key={`${b.name}-${i}`} className="border-b border-border">
                        <th scope="row" className="py-2 pr-3 font-normal">{b.name}</th>
                        <td className="py-2">{formatUsd(b.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

