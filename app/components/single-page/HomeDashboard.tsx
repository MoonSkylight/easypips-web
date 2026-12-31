"use client";

/* Home tab dashboard: fills the viewport with real live data instead of a
   hero floating over empty space. Every number here is real API data with
   honest loading/empty states — nothing invented. */

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLivePrices } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";
import { YOUTUBE_HANDLE, YOUTUBE_INTRO_URL, YOUTUBE_INTRO2_URL, YOUTUBE_INTRO2_VIDEO_ID, YOUTUBE_URL } from "../../../lib/seo";
import IntroVideo from "../IntroVideo";
import { LogoMark, SystemStatusPill } from "../landing/LandingPage";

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
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [a, r, b, c] = await Promise.allSettled([
        fetch(`${API}/all-paid-signals`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/results-summary`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/daily-brief`, { cache: "no-store" }).then((x) => x.json()),
        fetch(`${API}/candles?symbol=${encodeURIComponent("XAU/USD")}&interval=15m`, { cache: "no-store" }).then((x) => x.json()),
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
    const closes = candles.map((c) => c.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = Math.max(max - min, 1e-9);
    const pts = closes.map((v, i) => `${(i / (closes.length - 1)) * 100},${34 - ((v - min) / span) * 30}`).join(" ");
    return { pts, up: closes[closes.length - 1] >= closes[0], min, max };
  }, [candles]);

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
        <span className="z-10 flex h-full shrink-0 items-center gap-2 border-r border-white/15 bg-white/[0.07] px-3.5 text-[11px] leading-[1.4] font-black tracking-[0.12em] text-yellow-200 uppercase backdrop-blur-md">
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

      {/* Hero + big gold panel */}
      <div className="grid shrink-0 items-start gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="ep-glass-panel ep-glass-strong relative overflow-hidden rounded-[1.75rem] p-5 sm:p-7">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(250,204,21,0.16),transparent_65%)]"
          />
          <p className="ep-glass-chip relative mb-3 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] leading-[1.4] font-black tracking-[0.12em] text-yellow-200 uppercase">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" aria-hidden />
            AI gold &amp; forex signals
          </p>
          <h1 className="relative max-w-[16ch] text-[clamp(1.9rem,5vw,3.1rem)] leading-[1.18] font-black tracking-tight">
            Trade gold with a{" "}
            <span className="bg-gradient-to-r from-yellow-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
              clear plan,
            </span>{" "}
            not a guess.
          </h1>
          <p className="relative mt-4 max-w-xl text-sm leading-[1.65] text-neutral-300 sm:text-base">
            One decision card per setup: entry, stop loss, take profit, grade and reasoning.{" "}
            <strong className="text-yellow-300">
              {FREE_MODE ? "Free. No sign-up, no login, no card." : "$1.50 a signal. No subscription."}
            </strong>
          </p>
          <div className="relative mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onOpenTab("signals")}
              className="ep-cta-shine inline-flex min-h-12 items-center justify-center rounded-2xl px-6 py-3 text-center leading-[1.35] bg-gradient-to-b from-yellow-200 via-yellow-400 to-amber-500 font-black text-black shadow-[0_18px_45px_-15px_rgba(250,204,21,0.65)] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              {FREE_MODE ? "See free live signals" : "See live signals"}
            </button>
            <button
              type="button"
              onClick={() => onOpenTab("chart")}
              className="ep-glass-btn inline-flex min-h-12 items-center justify-center rounded-2xl px-6 py-3 text-center leading-[1.35] font-black text-white transition focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              Premium chart
            </button>
            <button
              type="button"
              onClick={() => onOpenTab("stream")}
              className="ep-glass-btn ep-glass-btn-rose inline-flex min-h-12 items-center justify-center rounded-2xl px-6 py-3 text-center leading-[1.35] font-black text-rose-100 transition focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              Watch live
            </button>
          </div>
          <div className="relative mt-5 flex flex-wrap items-center gap-2">
            <SystemStatusPill />
            {[
              `${signals.length || summary?.openCount || 0} active signals`,
              brief?.openSessions?.length ? `${brief.openSessions.join(" + ")} open` : "Sessions loading",
              "Honest public ledger",
            ].map((chip) => (
              <span key={chip} className="ep-chip ep-glass-chip max-w-full text-xs leading-[1.4] text-neutral-100">
                {chip}
              </span>
            ))}
          </div>
        </section>

        {/* Big gold panel */}
        <section className="ep-glass-panel ep-glass-strong ep-glass-gold relative overflow-hidden rounded-[1.75rem] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[11px] leading-[1.4] font-black tracking-[0.14em] text-neutral-400 uppercase">
                <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-neutral-500"}`} />
                Gold · XAU/USD {live ? "· live" : ""}
              </p>
              <p
                className={`mt-2 text-[clamp(2rem,6vw,3rem)] leading-[1.15] font-black tabular-nums transition-colors duration-500 ${
                  gold?.dir === 1 ? "text-emerald-300" : gold?.dir === -1 ? "text-rose-300" : "text-yellow-300"
                }`}
              >
                {gold ? `$${fmt(gold.price)}` : "—"}
              </p>
              <p className="mt-2 text-xs leading-[1.5] font-bold text-neutral-400 tabular-nums">
                Bid {fmt(gold?.bid)} · Ask {fmt(gold?.ask)}
                {gold?.bid && gold?.ask ? ` · Spread ${fmt(gold.ask - gold.bid)}` : ""}
              </p>
            </div>
            <Image
              src="/fxdady-logo.svg"
              unoptimized
              alt=""
              width={512}
              height={512}
              sizes="96px"
              className={`${reduced ? "" : "ep-float"} w-16 shrink-0 object-contain sm:w-20 drop-shadow-[0_18px_35px_rgba(250,204,21,0.45)]`}
            />
          </div>
          {spark ? (
            <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="mt-3 h-16 w-full" role="img" aria-label="Gold 15-minute candle closes, recent">
              <polyline points={spark.pts} fill="none" stroke={spark.up ? "#34d399" : "#fb7185"} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            </svg>
          ) : (
            <div className="ep-skeleton ep-glass-inset relative mt-3 h-16 rounded-2xl" aria-hidden />
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs leading-[1.5] font-bold text-neutral-400">
            <span>{spark ? `Range $${fmt(spark.min)} – $${fmt(spark.max)} · 15m` : "Loading real candles…"}</span>
            {goldSignal ? (
              <button
                type="button"
                onClick={() => onOpenTab("signals")}
                className={`rounded-full px-3 py-1.5 leading-[1.4] font-black focus-visible:outline-2 focus-visible:outline-yellow-300 ${
                  goldSignal.direction === "SELL" ? "bg-rose-500/15 text-rose-300" : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                Gold signal: {goldSignal.direction} @ {fmt(goldSignal.entry)} →
              </button>
            ) : (
              <span className="ep-glass-chip rounded-full px-3 py-1.5 leading-[1.4] text-neutral-200">No gold signal right now — scanner waiting for quality</span>
            )}
          </div>
        </section>
      </div>

      {/* Professional introduction video (official YouTube channel) */}
      <section className="ep-glass-panel shrink-0 overflow-hidden rounded-[1.75rem]" aria-label="Watch the FXDADY introduction">
        <div className="grid items-center gap-0 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="p-5 sm:p-7">
            <p className="text-[11px] leading-[1.4] font-black tracking-[0.14em] text-yellow-200 uppercase">
              Watch the introduction
            </p>
            <h2 className="mt-2 text-2xl leading-[1.2] font-black sm:text-3xl">
              Meet <span className="text-yellow-300">FXDADY</span>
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
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black text-white transition focus-visible:outline-2 focus-visible:outline-yellow-300"
              >
                Watch on YouTube
              </a>
              <button
                type="button"
                onClick={() => onOpenTab("stream")}
                className="ep-glass-btn ep-glass-btn-rose inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black text-rose-100 transition focus-visible:outline-2 focus-visible:outline-yellow-300"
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
            <p className="text-[11px] leading-[1.4] font-black tracking-[0.14em] text-yellow-200 uppercase">
              How FXDADY works
            </p>
            <h2 className="mt-2 text-2xl leading-[1.2] font-black sm:text-3xl">
              Totally free. <span className="text-yellow-300">Premium indicators.</span>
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
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black text-white transition focus-visible:outline-2 focus-visible:outline-yellow-300"
              >
                Watch on YouTube
              </a>
              <button
                type="button"
                onClick={() => onOpenTab("chart")}
                className="ep-glass-btn inline-flex min-h-11 items-center justify-center rounded-2xl px-5 py-2.5 text-sm leading-[1.35] font-black text-white transition focus-visible:outline-2 focus-visible:outline-yellow-300"
              >
                Open premium chart
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Remaining panels fill the rest of the viewport */}
      <div className="grid shrink-0 items-start gap-4 xl:grid-cols-2">

        <div className="flex flex-col gap-4">
          <Panel title="Buyers vs sellers · gold" >
            {sentiment !== null ? (
              <>
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                  <p className="text-2xl leading-[1.2] font-black text-emerald-300 tabular-nums sm:text-3xl">{sentiment}%<span className="ml-1.5 text-xs text-neutral-400">buyers</span></p>
                  <p className="text-2xl leading-[1.2] font-black text-rose-300 tabular-nums sm:text-3xl">{100 - sentiment}%<span className="ml-1.5 text-xs text-neutral-400">sellers</span></p>
                </div>
                <div className="ep-glass-track mt-3 flex h-4 overflow-hidden rounded-full" role="img" aria-label={`${sentiment}% buyers, ${100 - sentiment}% sellers, estimated`}>
                  <div className="h-full bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300 shadow-[0_0_18px_rgba(52,211,153,0.65)] transition-[width] duration-700" style={{ width: `${sentiment}%` }} />
                </div>
                <p className="mt-3 text-xs leading-[1.6] font-bold text-neutral-400">
                  {sentiment >= 55 ? "Buyers in control" : sentiment <= 45 ? "Sellers in control" : "Balanced — no side dominating"} on recent 15m gold candles.
                  Estimated from real candle volume split — not broker positioning.
                </p>
                <button type="button" onClick={() => onOpenTab("chart")} className="mt-4 text-left text-xs leading-[1.5] font-black text-yellow-300 hover:underline focus-visible:outline-2 focus-visible:outline-yellow-300">
                  Full order-flow data on Chart →
                </button>
              </>
            ) : (
              <p className="text-sm font-bold text-neutral-400">{loaded ? "Candle feed unavailable right now." : "Loading…"}</p>
            )}
          </Panel>

          <Panel title="Results ledger" >
            <dl className="grid grid-cols-2 gap-2.5 text-center min-[560px]:grid-cols-3">
              {[
                { k: "Closed", v: summary ? String(summary.closedCount ?? 0) : "—" },
                { k: "Win / Loss", v: summary ? `${summary.wins ?? 0} / ${summary.losses ?? 0}` : "—" },
                { k: "Total R", v: summary?.totalR !== null && summary?.totalR !== undefined ? `${summary.totalR >= 0 ? "+" : ""}${summary.totalR.toFixed(2)}R` : "—" },
                { k: "Open", v: summary ? String(summary.openCount ?? signals.length) : "—" },
                { k: "TP protected", v: summary ? `${summary.protectedCount ?? 0} · +${fmt(summary.securedR)}R` : "—" },
                { k: "Superseded", v: summary ? String(summary.supersededCount ?? 0) : "—" },
              ].map((s) => (
                <div key={s.k} className="ep-glass-inset min-w-0 overflow-hidden rounded-2xl px-2 py-3">
                  <dd className="truncate text-sm leading-[1.35] font-black text-yellow-300 tabular-nums">{s.v}</dd>
                  <dd className="mt-1 text-[10px] leading-[1.4] font-black tracking-wide text-neutral-400 uppercase">{s.k}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs leading-[1.6] font-bold text-neutral-400">
              Every signal counted — wins, losses and superseded, nothing hidden.
            </p>
            <button type="button" onClick={() => onOpenTab("results")} className="mt-4 text-left text-xs leading-[1.5] font-black text-yellow-300 hover:underline focus-visible:outline-2 focus-visible:outline-yellow-300">
              See full results →
            </button>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Daily brief · sessions" >
            {brief?.sessions?.length ? (
              <ul className="grid gap-2.5 min-[560px]:grid-cols-2">
                {brief.sessions.map((s) => (
                  <li key={s.name} className={`ep-glass-inset min-w-0 overflow-hidden rounded-2xl px-3.5 py-3 ${s.open ? "ep-glass-inset-open" : ""}`}>
                    <p className="flex min-w-0 items-center gap-1.5 text-sm leading-[1.4] font-black">
                      <span aria-hidden className={`h-2 w-2 rounded-full ${s.open ? "animate-pulse bg-emerald-400" : "bg-neutral-600"}`} />
                      {s.name}
                    </p>
                    <p className="mt-1 text-[11px] leading-[1.5] font-bold text-neutral-400 tabular-nums">{s.windowUTC} UTC · {s.open ? "open now" : "closed"}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm font-bold text-neutral-400">{loaded ? "Brief unavailable right now." : "Loading brief…"}</p>
            )}
            <p className="mt-3 text-xs leading-[1.6] font-bold text-neutral-400">
              Engine {brief?.engine?.status || "—"} · {brief?.engine?.pairsConfigured ?? "—"} pairs ·{" "}
              {(brief?.engine?.strategiesScanned || []).join(" + ") || "Strategy A + C + Gold Scalping"} scanning every 5 minutes.
            </p>
          </Panel>

          <Panel title="How it decides" >
            <ol className="space-y-3 text-sm leading-[1.5] font-bold text-neutral-200">
              {[
                "Trend, momentum & levels scanned",
                "Smart-money sweep + structure check",
                "Quality gate — weak setups rejected",
                "One verdict: entry · SL · TP · grade",
              ].map((step, i) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="ep-glass-chip flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-yellow-200">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>
            <p className="mt-4 text-xs leading-[1.6] font-bold text-neutral-400">
              Anti-scam: FXDADY is free right now — anyone charging you for it is not us.
            </p>
          </Panel>
        </div>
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
              <span className={`shrink-0 leading-[1.35] whitespace-nowrap tabular-nums transition-colors duration-500 ${t?.dir === 1 ? "text-emerald-300" : t?.dir === -1 ? "text-rose-300" : "text-white"}`}>
                {t ? fmt(t.price, sym === "XAU/USD" ? 2 : 5) : "—"}
              </span>
            </button>
          );
        })}
      </div>

      <footer className="ep-glass-panel flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-[1.75rem] px-4 py-3.5 text-xs leading-[1.55] sm:rounded-full font-bold text-neutral-300 sm:px-5">
        <span className="flex min-w-0 items-center gap-2">
          <LogoMark size={22} /> FXDADY — educational analysis only, not financial advice.
        </span>
        <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-2">
          <a href={YOUTUBE_URL} target="_blank" rel="noopener noreferrer" className="transition hover:text-yellow-300">YouTube {YOUTUBE_HANDLE}</a>
          <Link href="/legal/disclaimer" className="transition hover:text-yellow-300">Risk disclaimer</Link>
          <Link href="/legal/terms" className="transition hover:text-yellow-300">Terms</Link>
          <Link href="/legal/privacy" className="transition hover:text-yellow-300">Privacy</Link>
        </nav>
      </footer>
    </div>
  );
}
