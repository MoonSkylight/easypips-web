"use client";

/* Home tab dashboard: fills the viewport with real live data instead of a
   hero floating over empty space. Every number here is real API data with
   honest loading/empty states — nothing invented. */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLivePrices } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";
import { YOUTUBE_HANDLE, YOUTUBE_INTRO_URL, YOUTUBE_INTRO2_URL, YOUTUBE_INTRO2_VIDEO_ID, YOUTUBE_URL } from "../../../lib/seo";
import IntroVideo from "../IntroVideo";
import { LogoMark } from "../landing/LandingPage";
import { GUIDES } from "../../../lib/guides";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

type Signal = {
  id?: string;
  symbol?: string;
  pair_name?: string;
  direction?: string;
  entry?: number;
  sl?: number;
  tp1?: number;
  grade?: string;
  confidenceScore?: number;
  setupScore?: number;
  confidence?: number;
  strategyName?: string;
  strategy?: string;
  isProtected?: boolean;
  protectedLabel?: string;
};

type Summary = {
  closedCount?: number;
  wins?: number;
  losses?: number;
  winRate?: number | null;
  totalR?: number | null;
  openCount?: number;
  protectedCount?: number;
  securedR?: number;
  supersededCount?: number;
};

type ClosedRow = {
  id?: string;
  symbol?: string;
  pair_name?: string;
  direction?: string;
  strategy?: string;
  strategyName?: string;
  outcome?: string;
  result?: string;
  rMultiple?: number | null;
};

type Brief = {
  openSessions?: string[];
  sessions?: { name: string; open: boolean; windowUTC: string }[];
  engine?: { status?: string; pairsConfigured?: number; strategiesScanned?: string[]; nextScanDueAt?: string };
  signals?: { active?: number; upcoming?: number; closed?: number };
  freeMode?: boolean;
};

type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number };

const fmt = (n?: number | null, d = 2) =>
  n === null || n === undefined || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

function liveR(s: Signal, price?: number): number | null {
  if (!price || !s.entry || !s.sl || s.entry === s.sl) return null;
  const risk = Math.abs(s.entry - s.sl);
  const move = s.direction === "SELL" ? s.entry - price : price - s.entry;
  return move / risk;
}

function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`ep-glass-panel flex shrink-0 flex-col rounded-[1.6rem] p-4 sm:p-5 ${className}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="flex min-w-0 items-center gap-2 text-[11px] leading-[1.35] font-black tracking-[0.14em] text-neutral-200 uppercase"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-yellow-300 shadow-[0_0_10px_rgba(250,204,21,0.9)]" />{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function HomeDashboard({
  onOpenTab,
  reduced,
}: {
  onOpenTab: (tab: "signals" | "chart" | "results" | "stream") => void;
  reduced: boolean;
}) {
  const { ticks, live } = useLivePrices();
  const gold = ticks["XAU/USD"];
  const [signals, setSignals] = useState<Signal[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [outcomes, setOutcomes] = useState<{ key: string; symbol: string; direction: string; strat: string; label: string; r: number | null }[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [a, r, b, c, cl] = await Promise.allSettled([
        fetch(`${API}/all-paid-signals`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/results-summary`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/daily-brief`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/candles?symbol=${encodeURIComponent("XAU/USD")}&interval=15m`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/closed-signals`, { cache: "no-store" }).then((x) => x.json()),
      ]);
      if (cancelled) return;
      if (a.status === "fulfilled") {
        const j = a.value as Record<string, unknown>;
        const all = [
          ...((j.aiSignals as Signal[]) || []),
          ...((j.strategyASignals as Signal[]) || []),
          ...((j.strategyCSignals as Signal[]) || []),
          ...((j.goldScalpSignals as Signal[]) || []),
          ...((j.signals as Signal[]) || []),
        ];
        const seen = new Set<string>();
        setSignals(
          all.filter((s) => {
            const k = s.id || `${s.symbol}-${s.direction}-${s.entry}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
        );
      }
      if (r.status === "fulfilled") setSummary((r.value as { summary?: Summary }).summary || null);
      if (b.status === "fulfilled") setBrief(b.value as Brief);
      if (c.status === "fulfilled") setCandles(((c.value as { candles?: Candle[] }).candles || []).slice(-48));
      if (cl.status === "fulfilled") {
        const j = cl.value as Record<string, unknown>;
        const rows = (((j.closedSignals as ClosedRow[]) || (j.signals as ClosedRow[]) || [])).filter(
          (row) => String(row.outcome || row.result || "").toUpperCase() !== "SUPERSEDED"
        );
        const stratShort = (row: ClosedRow) => {
          const n = String(row.strategyName || row.strategy || "");
          if (/gold\s*scalp/i.test(n)) return "G";
          if (/strategy\s*c/i.test(n) || n === "C") return "C";
          if (/strategy\s*a/i.test(n) || n === "A") return "A";
          if (/manual/i.test(n)) return "M";
          return "";
        };
        setOutcomes(
          rows.slice(0, 6).map((row, i) => ({
            key: String(row.id || i),
            symbol: String(row.symbol || row.pair_name || "—"),
            direction: row.direction ? String(row.direction) : "",
            strat: stratShort(row),
            label: String(row.outcome || row.result || "Closed").toUpperCase(),
            r: typeof row.rMultiple === "number" && Number.isFinite(row.rMultiple) ? row.rMultiple : null,
          }))
        );
      }
      setLoaded(true);
    };
    load();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  /* Buyers vs sellers estimate from real gold candles (close-location ×
     volume), same honest approximation as the Chart tab. */
  const sentiment = useMemo(() => {
    const recent = candles.slice(-24);
    if (!recent.length) return null;
    let buy = 0;
    let sell = 0;
    for (const c of recent) {
      const range = Math.max(c.high - c.low, 1e-9);
      const loc = Math.min(1, Math.max(0, (c.close - c.low) / range));
      const vol = c.volume && c.volume > 0 ? c.volume : 1;
      buy += loc * vol;
      sell += (1 - loc) * vol;
    }
    const total = buy + sell;
    return total > 0 ? Math.round((buy / total) * 100) : null;
  }, [candles]);

  const spark = useMemo(() => {
    if (candles.length < 2) return null;
    const gs = signals.find((x) => (x.symbol || x.pair_name) === "XAU/USD");
    const levels: { label: string; value: number; color: string }[] = [];
    if (gs?.entry) levels.push({ label: "ENTRY", value: gs.entry, color: "#B8912A" });
    if (gs?.tp1) levels.push({ label: "TP1", value: gs.tp1, color: "#1F9D63" });
    if (gs?.sl) levels.push({ label: "SL", value: gs.sl, color: "#D64545" });
    const all = [...candles.flatMap((c) => [c.high, c.low]), ...levels.map((l) => l.value)];
    const min = Math.min(...all);
    const max = Math.max(...all);
    const span = Math.max(max - min, 1e-9);
    const y = (v: number) => 40 - ((v - min) / span) * 36;
    /* Real OHLC candlesticks — same up/down colours as the Chart tab
       (emerald up, rose down), bodies sized to each 15m slot. */
    const slot = 100 / candles.length;
    const bodyW = Math.max(slot * 0.62, 0.5);
    const bars = candles.map((c, i) => {
      const cx = (i + 0.5) * slot;
      const top = y(Math.max(c.open, c.close));
      const bottom = y(Math.min(c.open, c.close));
      return {
        key: c.time || i,
        cx,
        x: cx - bodyW / 2,
        w: bodyW,
        top,
        height: Math.max(bottom - top, 0.35),
        wickTop: y(c.high),
        wickBottom: y(c.low),
        color: c.close >= c.open ? "#059669" : "#e11d48",
      };
    });
    return {
      bars,
      min,
      max,
      levels: levels.map((l) => ({ ...l, y: y(l.value) })),
    };
  }, [candles, signals]);

  const goldSignal = signals.find((s) => (s.symbol || s.pair_name) === "XAU/USD");
  const rolling = signals.length ? [...signals, ...signals] : [];

  return (
    <div className="ep-home-glass relative isolate mx-auto flex min-h-full w-full max-w-[1600px] flex-col gap-4 px-3 py-4 sm:gap-5 sm:px-5 sm:py-5">
      {/* Ambient glass backdrop: gold / emerald / white orbs the frosted
          panels blur over. Pure decoration, behind everything. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className={`ep-glass-orb ep-glass-orb-gold ${reduced ? "" : "ep-glass-drift"}`} />
        <div className={`ep-glass-orb ep-glass-orb-emerald ${reduced ? "" : "ep-glass-drift ep-glass-drift-rev"}`} />
        <div className="ep-glass-orb ep-glass-orb-white" />
        <div className="ep-glass-grid" />
      </div>
      {/* Active signals rolling bar */}
      <div className="ep-ticker ep-rolling ep-glass-rolling relative flex min-h-14 shrink-0 items-center overflow-hidden rounded-[1.75rem] py-1.5">
        <span className="z-10 flex h-full shrink-0 items-center gap-2 border-r border-[#EFE6CB] bg-[#FBF4DC] px-3.5 text-[11px] leading-[1.4] font-black tracking-[0.12em] text-[#8C6D1F] uppercase">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" aria-hidden />
          Active
        </span>
        {rolling.length ? (
          <div className="ep-fade-x min-w-0 flex-1 overflow-hidden">
            <div className={`flex w-max items-center gap-2 px-2 ${reduced ? "" : "ep-ticker-track"}`}>
              {rolling.map((s, i) => {
                const sym = s.symbol || s.pair_name || "—";
                const r = liveR(s, ticks[sym]?.price);
                return (
                  <button
                    key={`${s.id || sym}-${i}`}
                    type="button"
                    onClick={() => onOpenTab("signals")}
                    className="ep-rolling-pill ep-glass-pill flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs leading-[1.3] font-black whitespace-nowrap focus-visible:outline-2 focus-visible:outline-yellow-300"
                  >
                    <span className="shrink-0 leading-[1.3] whitespace-nowrap">{sym}</span>
                    <span className={`shrink-0 leading-[1.3] whitespace-nowrap ${s.direction === "SELL" ? "text-rose-300" : "text-emerald-300"}`}>{s.direction}</span>
                    <span className="text-neutral-400 tabular-nums">@ {fmt(s.entry, sym.includes("JPY") || sym === "BTC/USD" ? 2 : 5)}</span>
                    {r !== null && (
                      <span className={`tabular-nums ${r >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                        {r >= 0 ? "+" : ""}
                        {r.toFixed(2)}R
                      </span>
                    )}
                    {s.grade && <span className="ep-gold-badge shrink-0 px-2 py-0.5 text-[10px] leading-[1.3] whitespace-nowrap uppercase tracking-widest">Grade {s.grade}</span>}
                    {s.isProtected && <span className="shrink-0 leading-[1.3] whitespace-nowrap text-yellow-300">TP1 protected</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <span className="px-4 text-xs font-bold text-neutral-400">
            {loaded ? "No active signals right now — the scanner only publishes quality setups." : "Loading active signals…"}
          </span>
        )}
      </div>

      {/* Grand Desk hero (approved Preview 1): intro + live gold price +
          desk verdict on the left, live chart card on the right. All
          values are the real live feed / live gold signal. */}
      <div className="grid shrink-0 items-start gap-7 xl:grid-cols-[480px_1fr]">
        <div>
          <p className="gd-eyebrow flex items-center gap-2">
            <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-[#1F9D63]" : "bg-[#8A8268]"}`} />
            The Gold Desk — Live 24/5
          </p>
          <h1 className="gd-h1 mt-3">
            Real Gold &amp; Forex Signals. <span>Free Today.</span> Trusted Tomorrow.
          </h1>
          <p className="gd-sub mt-3 text-[16.5px]">
            Real live prices, real signals from our own three strategies, and an honest
            public ledger — wins and losses shown. No sign-up. No paywall.
          </p>

          <div className="gd-pricepanel mt-6">
            <p className="gd-lab">Live Gold — XAU/USD Spot</p>
            <p className="gd-price-big mt-1">
              {gold ? `$${fmt(gold.price)}` : "—"}
              {live && <small className="gd-live-tag ml-3">LIVE</small>}
            </p>
            <p className="mt-2 text-xs font-bold text-[#8A8268] tabular-nums">
              Bid {fmt(gold?.bid)} · Ask {fmt(gold?.ask)}
              {gold?.bid && gold?.ask ? ` · Spread ${fmt(gold.ask - gold.bid)}` : ""}
            </p>
          </div>

          <div className="gd-verdict mt-4" aria-live="polite">
            <p className="gd-vlab">Desk Verdict — XAU/USD</p>
            <div className="gd-vrow" aria-hidden>
              <span className={`gd-vbtn ${goldSignal?.direction === "BUY" ? "on-buy" : ""}`}>BUY</span>
              <span className={`gd-vbtn ${goldSignal?.direction === "SELL" ? "on-sell" : ""}`}>SELL</span>
              <span className={`gd-vbtn ${!goldSignal ? "on-wait" : ""}`}>WAIT</span>
            </div>
            {goldSignal ? (
              <p>
                <b>{goldSignal.direction} active now:</b>{" "}
                {goldSignal.strategyName || goldSignal.strategy || "FXDADY desk"}, entry {fmt(goldSignal.entry)} · SL{" "}
                {fmt(goldSignal.sl)} · TP1 {fmt(goldSignal.tp1)} · Setup Score{" "}
                {goldSignal.setupScore ?? goldSignal.confidenceScore ?? goldSignal.confidence ?? "—"}/100 (setup
                quality, not a win probability).
              </p>
            ) : (
              <p>
                <b>WAIT:</b> no gold signal right now — the desk only publishes when a setup
                passes every quality check.
              </p>
            )}
            <button
              type="button"
              onClick={() => onOpenTab("signals")}
              className="mt-3 text-[13px] font-black text-[#D9A92C] hover:underline focus-visible:outline-2 focus-visible:outline-[#D9A92C]"
            >
              Open the live signals board →
            </button>
          </div>
        </div>

        <div className="gd-chartcard">
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            <span className="text-[21px] font-black text-[#211D12]">XAU/USD</span>
            <span className="gd-chip on">15m</span>
            <button type="button" onClick={() => onOpenTab("chart")} className="gd-chip">
              Drawing Tools
            </button>
            <button type="button" onClick={() => onOpenTab("chart")} className="gd-chip">
              Indicators
            </button>
            <span className="ml-auto flex items-center gap-1.5 text-[13px] font-extrabold tracking-[0.12em] text-[#1F9D63]">
              <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-[#1F9D63]" : "bg-[#8A8268]"}`} />
              LIVE CHART
            </span>
          </div>
          {spark ? (
            <svg viewBox="0 0 100 44" preserveAspectRatio="none" className="h-52 w-full sm:h-64" role="img" aria-label="Gold 15-minute candlestick chart with live signal levels">
              {spark.bars.map((b) => (
                <g key={b.key}>
                  <line x1={b.cx} x2={b.cx} y1={b.wickTop} y2={b.wickBottom} stroke={b.color} strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
                  <rect x={b.x} y={b.top} width={b.w} height={b.height} fill={b.color} />
                </g>
              ))}
              {spark.levels.map((l) => (
                <line key={l.label} x1="0" x2="100" y1={l.y} y2={l.y} stroke={l.color} strokeWidth="0.8" strokeDasharray="2.5 1.8" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          ) : (
            <div className="ep-skeleton relative h-52 rounded-2xl sm:h-64" aria-hidden />
          )}
          <p className="mt-2 text-xs font-bold text-[#8A8268] tabular-nums">
            {spark
              ? `Range $${fmt(spark.min)} – $${fmt(spark.max)} · 15m candles${spark.levels.length ? " · dashed lines are the live gold signal's Entry / TP1 / SL" : ""}`
              : "Loading real candles…"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <span className="gd-chip">
              {sentiment !== null
                ? `Buyers ${sentiment}% · Sellers ${100 - sentiment}% — estimate`
                : "Buyers vs Sellers — estimate"}
            </span>
            <span className="gd-chip">
              Session:{" "}
              {brief?.sessions?.filter((x) => x.open).map((x) => x.name).join(" + ") ||
                brief?.openSessions?.join(" + ") ||
                "—"}
            </span>
            <span className="gd-chip">
              Spread {gold?.bid && gold?.ask ? `$${fmt(gold.ask - gold.bid)}` : "—"}
            </span>
            {goldSignal && (
              <span className="gd-chip">
                Entry {fmt(goldSignal.entry)} · TP1 {fmt(goldSignal.tp1)} · SL {fmt(goldSignal.sl)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Recent outcomes strip — real closed ledger, newest first */}
      <div className="gd-strip shrink-0" aria-label="Recent outcomes">
        <span className="gd-strip-lab">Recent Outcomes</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1">
          {outcomes.length ? (
            outcomes.map((o) => (
              <span key={o.key} className="res">
                {o.symbol} {o.direction}
                {o.strat ? ` · ${o.strat}` : ""}
                <b className={o.r !== null && o.r >= 0 ? "win" : "loss"}>
                  {o.label}
                  {o.r !== null ? ` ${o.r >= 0 ? "+" : ""}${o.r.toFixed(2)}R` : ""}
                </b>
              </span>
            ))
          ) : (
            <span className="res">
              {loaded ? "No closed outcomes yet — the ledger fills as signals complete." : "Loading outcomes…"}
            </span>
          )}
        </div>
      </div>

      {/* Professional introduction video (official YouTube channel) */}
      <section className="ep-glass-panel shrink-0 overflow-hidden rounded-[1.75rem]" aria-label="Watch the FXDADY introduction">
        <div className="grid items-center gap-0 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="p-5 sm:p-7">
            <p className="text-[11px] leading-[1.4] font-black tracking-[0.14em] text-[#B8912A] uppercase">
              Watch the introduction
            </p>
            <h2 className="mt-2 text-2xl leading-[1.2] font-black sm:text-3xl">
              Meet <span className="text-[#B8912A]">FXDADY</span>
            </h2>
            <p className="mt-3 max-w-md text-sm leading-[1.65] text-neutral-300">
              Free gold and forex signals with entry, stop loss and take profit on every
              call — and an honest public ledger, losses included.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <a
                href={YOUTUBE_INTRO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black transition focus-visible:outline-2 focus-visible:outline-[#B8912A]"
              >
                Watch on YouTube
              </a>
              <button
                type="button"
                onClick={() => onOpenTab("stream")}
                className="ep-glass-btn ep-glass-btn-rose inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black transition focus-visible:outline-2 focus-visible:outline-[#B8912A]"
              >
                Live Stream desk
              </button>
            </div>
          </div>
          <IntroVideo />
        </div>
      </section>

      {/* Second introduction: how FXDADY works, totally free */}
      <section className="ep-glass-panel shrink-0 overflow-hidden rounded-[1.75rem]" aria-label="How FXDADY works">
        <div className="grid items-center gap-0 lg:grid-cols-[1.15fr_0.85fr]">
          <IntroVideo videoId={YOUTUBE_INTRO2_VIDEO_ID} title="How FXDADY works — totally free, premium indicators" />
          <div className="p-5 sm:p-7">
            <p className="text-[11px] leading-[1.4] font-black tracking-[0.14em] text-[#B8912A] uppercase">
              How FXDADY works
            </p>
            <h2 className="mt-2 text-2xl leading-[1.2] font-black sm:text-3xl">
              Totally free. <span className="text-[#B8912A]">Premium indicators.</span>
            </h2>
            <p className="mt-3 max-w-md text-sm leading-[1.65] text-neutral-300">
              See how the signals, premium chart indicators and honest results
              ledger work — free, with no sign-up.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <a
                href={YOUTUBE_INTRO2_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black transition focus-visible:outline-2 focus-visible:outline-[#B8912A]"
              >
                Watch on YouTube
              </a>
              <button
                type="button"
                onClick={() => onOpenTab("chart")}
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black transition focus-visible:outline-2 focus-visible:outline-[#B8912A]"
              >
                Open premium chart
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Results band — the real public ledger summary */}
      <div className="gd-results grid shrink-0 grid-cols-2 gap-y-6 px-4 py-7 text-center lg:grid-cols-4" aria-label="Results summary">
        <div>
          <p className="num">{summary ? String(summary.closedCount ?? 0) : "—"}</p>
          <p className="cap">Closed Signals</p>
        </div>
        <div>
          <p className="num">
            {summary ? (
              <>
                {summary.wins ?? 0}
                <span>W</span> / {summary.losses ?? 0}
                <span>L</span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="cap">Wins / Losses — All Shown</p>
        </div>
        <div>
          <p className="num">
            {summary?.totalR !== null && summary?.totalR !== undefined ? (
              <>
                {summary.totalR >= 0 ? "+" : ""}
                {summary.totalR.toFixed(2)}
                <span>R</span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="cap">Net Result</p>
        </div>
        <div>
          <p className="num">
            {summary?.winRate !== null && summary?.winRate !== undefined ? (
              <>
                {summary.winRate.toFixed(1)}
                <span>%</span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="cap">Win Rate</p>
        </div>
      </div>
      <div className="shrink-0 text-center">
        <button type="button" onClick={() => onOpenTab("results")} className="text-xs font-black text-[#B8912A] hover:underline focus-visible:outline-2 focus-visible:outline-[#B8912A]">
          See the full results ledger →
        </button>
      </div>

      {/* Sessions / news / guides — approved Preview 1 columns */}
      <div className="grid shrink-0 items-start gap-4 xl:grid-cols-3">
        <section className="ep-glass-panel flex shrink-0 flex-col rounded-[16px] p-5">
          <h3 className="gd-panel-h">
            Trading <span>Sessions</span>
          </h3>
          {brief?.sessions?.length ? (
            <ul className="gd-list mt-2">
              {brief.sessions.map((sess) => (
                <li key={sess.name} className="flex items-baseline justify-between gap-3">
                  <span>
                    <b>{sess.name}</b> — {sess.open ? "open now" : "closed"}
                  </span>
                  <span className="text-xs font-bold whitespace-nowrap text-[#8A8268] tabular-nums">{sess.windowUTC} UTC</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm font-bold text-[#8A8268]">{loaded ? "Brief unavailable right now." : "Loading brief…"}</p>
          )}
          <p className="mt-3 text-xs leading-[1.6] font-bold text-[#8A8268]">
            Engine {brief?.engine?.status || "—"} · {brief?.engine?.pairsConfigured ?? "—"} pairs ·{" "}
            {(brief?.engine?.strategiesScanned || []).join(" + ") || "Strategy A + C + Gold Scalping"} scanning.
          </p>
        </section>

        <section className="ep-glass-panel flex shrink-0 flex-col rounded-[16px] p-5">
          <h3 className="gd-panel-h">
            Market <span>News</span>
          </h3>
          <ul className="gd-list mt-2">
            <li>Live economic calendar — Forex Factory feed</li>
            <li>High-impact USD events flagged on the board</li>
            <li>Daily Brief — sessions, levels, what matters</li>
            <li>No sample news. Ever. Real feed or honest empty state</li>
          </ul>
          <a href="/news-calendar" className="mt-3 text-xs font-black text-[#B8912A] hover:underline focus-visible:outline-2 focus-visible:outline-[#B8912A]">
            Open the news calendar →
          </a>
        </section>

        <section className="ep-glass-panel flex shrink-0 flex-col rounded-[16px] p-5">
          <h3 className="gd-panel-h">
            Learn — <span>Guides</span>
          </h3>
          <ul className="gd-list mt-2">
            {GUIDES.map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`} className="transition hover:text-[#B8912A]">
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/guides" className="mt-3 text-xs font-black text-[#B8912A] hover:underline focus-visible:outline-2 focus-visible:outline-[#B8912A]">
            All guides →
          </Link>
        </section>
      </div>

      {/* Buyers vs sellers + how the desk decides */}
      <div className="grid shrink-0 items-start gap-4 xl:grid-cols-2">
        <Panel title="Buyers vs sellers · gold">
          {sentiment !== null ? (
            <>
              <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                <p className="text-2xl leading-[1.2] font-black text-[#1F9D63] tabular-nums sm:text-3xl">{sentiment}%<span className="ml-1.5 text-xs text-[#8A8268]">buyers</span></p>
                <p className="text-2xl leading-[1.2] font-black text-[#D64545] tabular-nums sm:text-3xl">{100 - sentiment}%<span className="ml-1.5 text-xs text-[#8A8268]">sellers</span></p>
              </div>
              <div className="ep-glass-track mt-3 flex h-4 overflow-hidden rounded-full" role="img" aria-label={`${sentiment}% buyers, ${100 - sentiment}% sellers, estimated`}>
                <div className="h-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300 transition-[width] duration-700" style={{ width: `${sentiment}%` }} />
              </div>
              <p className="mt-3 text-xs leading-[1.6] font-bold text-[#5A5340]">
                {sentiment >= 55 ? "Buyers in control" : sentiment <= 45 ? "Sellers in control" : "Balanced — no side dominating"} on recent 15m gold candles.
                Estimated from real candle volume split — not broker positioning.
              </p>
              <button type="button" onClick={() => onOpenTab("chart")} className="mt-4 text-left text-xs leading-[1.5] font-black text-[#B8912A] hover:underline focus-visible:outline-2 focus-visible:outline-[#B8912A]">
                Full order-flow data on Chart →
              </button>
            </>
          ) : (
            <p className="text-sm font-bold text-[#8A8268]">{loaded ? "Candle feed unavailable right now." : "Loading…"}</p>
          )}
        </Panel>

        <Panel title="How it decides">
          <ol className="space-y-3 text-sm leading-[1.5] font-bold text-[#3A3524]">
            {[
              "Trend, momentum & levels scanned",
              "Smart-money sweep + structure check",
              "Quality gate — weak setups rejected",
              "One verdict: entry · SL · TP · grade",
            ].map((step, i) => (
              <li key={step} className="flex items-start gap-2.5">
                <span className="ep-glass-chip flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-[#8C6D1F]">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs leading-[1.6] font-bold text-[#8A8268]">
            Anti-scam: FXDADY is free right now — anyone charging you for it is not us.
          </p>
        </Panel>
      </div>

      {/* Live price strip + footer: no dead space underneath */}
      <div className="grid shrink-0 gap-2.5 min-[480px]:grid-cols-2 xl:grid-cols-4">
        {["XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD"].map((sym) => {
          const t = ticks[sym];
          return (
            <button
              key={sym}
              type="button"
              onClick={() => onOpenTab("chart")}
              className="ep-glass-price flex min-h-14 min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl px-4 py-3 text-sm leading-[1.35] font-black transition focus-visible:outline-2 focus-visible:outline-yellow-300 sm:px-4"
            >
              <span className="min-w-0 truncate text-sm leading-[1.35] whitespace-nowrap text-neutral-400">{sym}</span>
              <span className={`shrink-0 leading-[1.35] whitespace-nowrap tabular-nums transition-colors duration-500 ${t?.dir === 1 ? "text-emerald-300" : t?.dir === -1 ? "text-rose-300" : "text-[#211D12]"}`}>
                {t ? fmt(t.price, sym === "XAU/USD" ? 2 : 5) : "—"}
              </span>
            </button>
          );
        })}
      </div>

      <footer className="gd-footer flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 px-6 py-6 text-[13px] leading-[1.6]">
        <LogoMark size={44} />
        <p className="max-w-xl">
          FXDADY — free gold &amp; forex signals. Trading is risky; signals are education, not
          financial advice. Past results do not guarantee future performance.
        </p>
        <div className="ml-auto text-right">
          <p className="font-bold text-[#F5EED3]">www.fxdady.com</p>
          <p>
            <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" className="transition">
              {YOUTUBE_HANDLE} on YouTube
            </a>
          </p>
          <nav aria-label="Legal" className="mt-1 flex flex-wrap justify-end gap-x-4">
            <Link href="/legal/disclaimer" className="transition">Risk disclaimer</Link>
            <Link href="/legal/terms" className="transition">Terms</Link>
            <Link href="/legal/privacy" className="transition">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
