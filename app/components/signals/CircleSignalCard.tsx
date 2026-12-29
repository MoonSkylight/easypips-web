"use client";

import { memo, useEffect, useState, type ReactNode } from "react";

/**
 * FXDADY luxury glass signal box (no chart): short quick-scan card,
 * gold border, live R, entry/SL/TP and grade at a glance.
 *
 * - All signal details live inside the rounded square, with more
 *   room to breathe than the old circle.
 * - Above the card: live positive/negative amount (pips/points, R,
 *   % toward TP1 or SL) from the real live price.
 * - The progress border fills GREEN clockwise from the top as price
 *   moves toward TP1 (full green border on TP hit) and RED as price
 *   moves toward SL (full red border on stop-out). Upcoming signals
 *   get a dashed gold border. Closed signals get a full
 *   outcome-coloured border.
 *
 * Progress is real: BUY (price-entry)/(tp1-entry) when positive,
 * (entry-price)/(entry-sl) when negative; SELL is the inverse.
 */

export type CircleSignal = {
  /* legacy name kept for existing imports */
  id?: string | number;
  symbol?: string;
  pair?: string;
  pair_name?: string;
  direction?: string;
  type?: string;
  entry?: string | number;
  entry_price?: string | number;
  sl?: string | number;
  stop_loss?: string | number;
  tp1?: string | number;
  tp2?: string | number;
  tp3?: string | number;
  take_profit?: string | number;
  confidence?: string | number;
  score?: string | number;
  confidenceScore?: number | null;
  setupScore?: number | null;
  grade?: string | null;
  strategy?: string;
  strategyName?: string | null;
  timeframe?: string;
  reason?: string | null;
  note?: string;
  pattern?: string;
  status?: string;
  result?: string;
  outcome?: string | null;
  rMultiple?: number | null;
  pips?: number | null;
  is_premium?: boolean;
  isProtected?: boolean;
  protectedTarget?: string | null;
  protectedLabel?: string | null;
  securedR?: number | null;
  hit_tp1?: boolean;
  hit_tp2?: boolean;
  hit_tp3?: boolean;
  hit_sl?: boolean;
  created_at?: string;
  closed_at?: string;
  scheduled_publish_time?: string;
  riskRewardByTarget?: Record<string, number | null>;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function fmt(v: unknown): string {
  const x = num(v);
  if (x === null) return "—";
  return Math.abs(x) >= 100
    ? x.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : String(v);
}
export function signalGrade(s: CircleSignal): string {
  if (s.grade) return s.grade;
  const c = num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score);
  if (c === null) return "—";
  return c >= 92 ? "A" : c >= 88 ? "B" : c >= 80 ? "C" : "D";
}
function timeAgo(iso?: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = Math.round((t - Date.now()) / 1000);
  const abs = Math.abs(diff);
  const label = abs < 60 ? `${abs}s` : abs < 3600 ? `${Math.round(abs / 60)}m` : `${Math.round(abs / 3600)}h`;
  return diff >= 0 ? `in ${label}` : `${label} ago`;
}

/** Pip/point size: FX pip, JPY pip, gold/BTC counted in points ($). */
function unitFor(symbol: string): { size: number; label: string } {
  if (symbol.includes("XAU") || symbol.includes("BTC")) return { size: 1, label: "pts" };
  if (symbol.includes("JPY")) return { size: 0.01, label: "pips" };
  return { size: 0.0001, label: "pips" };
}

export type SignalCardData = CircleSignal;

export type SignalProgress = {
  /** 0..1 ring fill */
  fraction: number;
  tone: "green" | "red" | "gold" | "neutral";
  /** signed move in pips/points, null when no live price */
  units: number | null;
  unitLabel: string;
  rMultiple: number | null;
  /** signed % toward TP1 (positive) or toward SL (negative) */
  pct: number | null;
  headline: string;
};

export function signalProgress(
  s: CircleSignal,
  livePrice: number | null | undefined,
  variant: "active" | "upcoming" | "closed",
  priceTimedOut = false
): SignalProgress {
  const symbol = String(s.symbol || s.pair || s.pair_name || "");
  const buy = String(s.direction || s.type || "").toUpperCase().includes("BUY");
  const entry = num(s.entry ?? s.entry_price);
  const sl = num(s.sl ?? s.stop_loss);
  const tp1 = num(s.tp1 ?? s.take_profit);
  const unit = unitFor(symbol);
  const outcome = String(s.outcome || s.result || "").toUpperCase();
  if (variant === "closed" && outcome === "SUPERSEDED") {
    return { fraction: 0, tone: "neutral", units: null, unitLabel: unit.label, rMultiple: null, pct: null, headline: "Superseded · newer call replaced this" };
  }
  const closedTp = variant === "closed" && (outcome.startsWith("TP") || s.hit_tp1 || s.hit_tp2 || s.hit_tp3) && !s.hit_sl;
  const closedSl = variant === "closed" && (outcome === "SL" || s.hit_sl);

  if (variant === "upcoming") {
    return { fraction: 0, tone: "gold", units: null, unitLabel: unit.label, rMultiple: null, pct: null, headline: "Publishing soon" };
  }
  if (closedTp || s.hit_tp3) {
    const r = s.rMultiple ?? null;
    return {
      fraction: 1, tone: "green",
      units: s.pips ?? (r !== null && entry !== null && sl !== null ? (r * Math.abs(entry - sl)) / unit.size : null),
      unitLabel: unit.label, rMultiple: r, pct: 100,
      headline: `TP hit${outcome && outcome !== "TP" ? ` · ${outcome}` : ""}`,
    };
  }
  if (closedSl) {
    const r = s.rMultiple ?? -1;
    return {
      fraction: 1, tone: "red",
      units: s.pips ?? (entry !== null && sl !== null ? -Math.abs(entry - sl) / unit.size : null),
      unitLabel: unit.label, rMultiple: r, pct: -100,
      headline: "Stopped out · SL hit",
    };
  }
  if (variant === "closed") {
    const r = s.rMultiple ?? null;
    return {
      fraction: r === null ? 0 : Math.min(1, Math.abs(r)),
      tone: r === null || r === 0 ? "gold" : r > 0 ? "green" : "red",
      units: s.pips ?? null, unitLabel: unit.label, rMultiple: r,
      pct: r === null ? null : Math.round(r * 100),
      headline: outcome ? `Closed · ${outcome}` : "Closed",
    };
  }
  // TP1 already banked: ring stays full green (protected, still running).
  if (s.hit_tp1 || s.hit_tp2 || s.isProtected) {
    const price = num(livePrice);
    const move = price !== null && entry !== null ? (buy ? price - entry : entry - price) : null;
    const risk = entry !== null && sl !== null ? Math.abs(entry - sl) : null;
    return {
      fraction: 1, tone: "green",
      units: move !== null ? move / unit.size : null,
      unitLabel: unit.label,
      rMultiple: move !== null && risk ? move / risk : s.securedR ?? null,
      pct: 100,
      headline: s.protectedLabel || (s.hit_tp2 ? "TP2 hit · running" : "TP1 hit · protected"),
    };
  }
  const price = num(livePrice);
  if (price === null || entry === null || sl === null || tp1 === null) {
    return { fraction: 0, tone: "neutral", units: null, unitLabel: unit.label, rMultiple: null, pct: null, headline: priceTimedOut ? "Live price unavailable — retrying" : "Live price connecting…" };
  }
  const move = buy ? price - entry : entry - price; // signed, + is winning
  const risk = Math.abs(entry - sl);
  const reward = Math.abs(tp1 - entry);
  const units = move / unit.size;
  const rMultiple = risk > 0 ? move / risk : null;
  if (move >= 0) {
    const frac = reward > 0 ? Math.min(1, move / reward) : 0;
    return {
      fraction: frac, tone: "green", units, unitLabel: unit.label, rMultiple,
      pct: Math.round(frac * 100),
      headline: frac >= 1 ? "TP1 reached" : `${Math.round(frac * 100)}% to TP1`,
    };
  }
  const frac = risk > 0 ? Math.min(1, -move / risk) : 0;
  return {
    fraction: frac, tone: "red", units, unitLabel: unit.label, rMultiple,
    pct: -Math.round(frac * 100),
    headline: frac >= 1 ? "SL reached" : `${Math.round(frac * 100)}% to SL`,
  };
}

/* Rounded-rect progress border: pathLength normalises the perimeter
   to 100 so dashoffset maps directly to progress fraction. The rect
   path starts at the top edge and runs clockwise. */
const BORDER_PATH_LENGTH = 100;


function RoundedSquareSignalCardInner({
  s,
  livePrice,
  variant = "active",
  index = 0,
  highlighted = false,
  locked = false,
  queueLabel,
  countdownLabel,
  footer,
  id,
}: {
  s: CircleSignal;
  livePrice?: number | null;
  variant?: "active" | "upcoming" | "closed";
  index?: number;
  highlighted?: boolean;
  locked?: boolean;
  queueLabel?: string;
  countdownLabel?: string;
  footer?: ReactNode;
  id?: string;
}) {
  const symbol = s.symbol || s.pair || s.pair_name || "Signal";
  const buy = String(s.direction || s.type || "").toUpperCase().includes("BUY");
  const conf = num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score);
  const [priceTimedOut, setPriceTimedOut] = useState(false);
  useEffect(() => {
    if (livePrice !== null && livePrice !== undefined) return;
    const t = window.setTimeout(() => setPriceTimedOut(true), 8000);
    return () => window.clearTimeout(t);
  }, [livePrice]);
  const prog = signalProgress(s, livePrice, variant, priceTimedOut);
  const entry = s.entry ?? s.entry_price;
  const sl = s.sl ?? s.stop_loss;
  const tp1 = s.tp1 ?? s.take_profit;
  const rr = s.riskRewardByTarget || {};
  const positive = (prog.rMultiple ?? prog.units ?? 0) >= 0;
  const grade = signalGrade(s);
  const statusLabel =
    variant === "upcoming"
      ? countdownLabel || queueLabel || "Publishing soon"
      : variant === "closed"
        ? prog.headline
        : s.hit_tp2
          ? "TP2 hit · protected"
          : s.hit_tp1 || s.isProtected
            ? "TP1 hit · protected"
            : prog.headline;
  const ariaSummary = `${symbol} ${buy ? "BUY" : "SELL"}, grade ${grade}${conf !== null ? `, setup score ${conf} out of 100, not a win probability` : ""}. Entry ${fmt(entry)}, stop loss ${fmt(sl)}, TP1 ${fmt(tp1)}, TP2 ${fmt(s.tp2)}, TP3 ${fmt(s.tp3)}. ${prog.headline}.`;
  const cells = [
    { label: "Entry", value: entry, cls: "text-white", hit: false },
    { label: "SL", value: sl, cls: "text-rose-300", hit: !!s.hit_sl },
    { label: "TP1", value: tp1, cls: "text-emerald-300", hit: !!s.hit_tp1 },
    { label: "TP2", value: s.tp2, cls: "text-emerald-300", hit: !!s.hit_tp2 },
  ];
  const barPct = Math.round(Math.max(0, Math.min(1, prog.fraction)) * 100);
  const barCls =
    prog.tone === "red"
      ? "bg-[linear-gradient(90deg,#e11d48,#fb7185)] shadow-[0_0_12px_rgba(251,113,133,0.55)]"
      : prog.tone === "gold"
        ? "bg-[linear-gradient(90deg,#b8860b,#f5d67b)] shadow-[0_0_12px_rgba(212,175,55,0.5)]"
        : "bg-[linear-gradient(90deg,#059669,#4ade80)] shadow-[0_0_12px_rgba(74,222,128,0.55)]";
  const rLabel =
    prog.rMultiple !== null
      ? `${prog.rMultiple >= 0 ? "+" : "−"}${Math.abs(prog.rMultiple).toFixed(2)}R`
      : variant === "upcoming"
        ? "Soon"
        : "—R";

  return (
    <article
      id={id}
      aria-label={ariaSummary}
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      className="ep-signal-card group relative mx-auto w-full max-w-[540px]"
    >
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        .ep-signal-card { animation: ep-signal-in .45s cubic-bezier(.22,1,.36,1) backwards; }
        .ep-signal-bar { transition: width .8s cubic-bezier(.22,1,.36,1); }
        @media (prefers-reduced-motion: reduce) {
          .ep-signal-card { animation: none !important; }
          .ep-signal-bar { transition: none !important; }
        }
      `}</style>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={barPct}
        aria-label={variant === "upcoming" ? "Upcoming signal, not yet published" : prog.tone === "red" ? `Progress toward stop loss: ${barPct}%` : `Progress toward take profit: ${barPct}%`}
        className={`relative overflow-hidden rounded-[20px] border bg-[linear-gradient(155deg,rgba(42,35,18,0.92),rgba(10,10,10,0.96)_45%,rgba(4,4,4,0.99))] shadow-[inset_0_1px_0_rgba(255,235,180,0.16),0_18px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl transition-transform duration-300 group-hover:-translate-y-0.5 ${
          highlighted ? "border-[#e8c766] shadow-[0_0_28px_rgba(212,175,55,0.4)]" : "border-[#d4af37]/45"
        }`}
      >
        {/* gold hairline + direction glow */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,#e8c766,transparent)]" />
        <div aria-hidden className={`pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full blur-3xl ${buy ? "bg-emerald-500/15" : "bg-rose-500/15"}`} />

        {/* header */}
        <div className="relative flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h3 className="truncate text-[24px] font-extrabold leading-none tracking-tight text-white">{symbol}</h3>
              <span className={`rounded-full px-3 py-1 text-[11px] font-extrabold tracking-[0.12em] text-white ${buy ? "bg-[linear-gradient(180deg,#22c55e,#15803d)] shadow-[0_0_14px_rgba(34,197,94,0.45)]" : "bg-[linear-gradient(180deg,#f43f5e,#be123c)] shadow-[0_0_14px_rgba(244,63,94,0.45)]"}`}>
                {buy ? "▲ BUY" : "▼ SELL"}
              </span>
            </div>
            <p className="mt-1.5 truncate text-[11px] uppercase tracking-[0.14em] text-neutral-400">
              {symbol.includes("XAU") ? "Gold" : symbol.includes("BTC") ? "Crypto" : "Forex"} · {s.timeframe || "15m"} · {s.strategyName || s.strategy || "FXDADY"}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className={`text-[20px] font-extrabold leading-none tabular-nums ${variant === "upcoming" ? "text-[#e8c766]" : positive ? "text-emerald-300" : "text-rose-300"}`}>{rLabel}</p>
            <p className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${variant === "active" ? "animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" : variant === "upcoming" ? "bg-yellow-300" : "bg-neutral-500"}`} />
              {variant === "upcoming" ? "Soon" : variant === "closed" ? "Closed" : "Live"} · {variant === "closed" ? timeAgo(s.closed_at || s.created_at) : timeAgo(s.created_at)}
            </p>
          </div>
        </div>

        {/* progress SL -> TP1 */}
        <div className="relative px-5 pt-4">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em]">
            <span className="text-rose-300/90">SL</span>
            <span className="normal-case tracking-normal text-neutral-300">{statusLabel}{prog.units !== null && variant === "active" ? <span className={positive ? " text-emerald-300" : " text-rose-300"}> · {prog.units >= 0 ? "+" : "−"}{Math.abs(prog.units).toFixed(1)} {prog.unitLabel}</span> : null}</span>
            <span className="text-emerald-300/90">TP1</span>
          </div>
          <div className="mt-1.5 h-[7px] overflow-hidden rounded-full bg-white/[0.08] shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]">
            <div className={`ep-signal-bar h-full rounded-full ${barCls}`} style={{ width: `${variant === "upcoming" ? 0 : Math.max(barPct, prog.fraction > 0 ? 3 : 0)}%` }} />
          </div>
        </div>

        {/* levels */}
        {!locked ? (
          <ol className="relative mt-4 grid grid-cols-4 border-t border-white/[0.08]">
            {cells.map((c, i) => (
              <li key={c.label} className={`px-2 py-3 text-center ${i > 0 ? "border-l border-white/[0.08]" : ""}`}>
                <span className="block text-[9px] font-bold uppercase tracking-[0.2em] text-neutral-500">{c.label}{c.hit ? " ✓" : ""}</span>
                <span className={`mt-1 block truncate text-[15px] font-bold tabular-nums leading-none sm:text-[16px] ${c.cls}`}>{fmt(c.value)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="relative mt-4 border-t border-white/[0.08] px-5 py-3 text-center text-sm font-bold text-white">🔒 Entry, SL and TP hidden</p>
        )}

        {/* footer */}
        <div className="relative flex items-center gap-2 border-t border-white/[0.08] px-5 py-2.5">
          <span className="shrink-0 rounded-full border border-[#d4af37]/60 bg-[#d4af37]/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#e8c766]" title={conf !== null ? `Setup Score ${conf}/100 — setup quality, not a win probability` : undefined}>
            Grade {grade}
          </span>
          {conf !== null && (
            <span className="shrink-0 text-[11px] tabular-nums text-neutral-400" title="Setup quality score — not a win probability">
              Setup <span className="font-bold text-white">{Math.round(conf)}</span>/100
            </span>
          )}
          {(rr.tp1 || rr.tp2) && <span className="shrink-0 text-[11px] tabular-nums text-neutral-500">RR 1:{(rr.tp2 ?? rr.tp1 ?? 0).toFixed(1)}</span>}
          <span aria-hidden className="ml-auto text-[11px] font-bold uppercase tracking-[0.2em] text-[#e8c766]/80">FXDADY</span>
        </div>

        {(s.reason || s.note || s.pattern) && !locked && (
          <details className="relative border-t border-white/[0.06] px-5 py-1.5 text-xs text-neutral-300">
            <summary className="cursor-pointer list-none font-bold text-[#e8c766]/90 [&::-webkit-details-marker]:hidden">Why this trade? ▾</summary>
            <p className="mt-1 leading-snug">{s.reason || s.note || s.pattern} TP3 {fmt(s.tp3)}.</p>
          </details>
        )}
        {footer && <div className="relative px-5 pb-3">{footer}</div>}
      </div>
      <span className="sr-only">{ariaSummary}</span>
    </article>
  );
}

/* Memoized: live ticks re-render the parent every ~1s; a card only
   re-renders when its own signal/price/props actually change. */
const RoundedSquareSignalCard = memo(RoundedSquareSignalCardInner);
export default RoundedSquareSignalCard;
/** Legacy alias — older imports keep working. */
export { RoundedSquareSignalCard as CircleSignalCard };
