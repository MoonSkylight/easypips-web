"use client";

import { memo, useEffect, useState, type ReactNode } from "react";

/**
 * Option 5 ticket-stub glass signal box: compact quick-scan ticket,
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


type MiniCandle = { open: number; high: number; low: number; close: number };
const candleCache = new Map<string, Promise<MiniCandle[]>>();
function fetchMiniCandles(symbol: string): Promise<MiniCandle[]> {
  if (!candleCache.has(symbol)) {
    const api = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
    candleCache.set(symbol, fetch(`${api}/candles?symbol=${encodeURIComponent(symbol)}&interval=15m`)
      .then((r) => r.json())
      .then((d) => (Array.isArray(d.candles) ? d.candles.slice(-36) : []))
      .catch(() => []));
  }
  return candleCache.get(symbol)!;
}
function useMiniCandles(symbol: string): MiniCandle[] {
  const [candles, setCandles] = useState<MiniCandle[]>([]);
  useEffect(() => {
    let alive = true;
    fetchMiniCandles(symbol).then((c) => { if (alive) setCandles(c); });
    return () => { alive = false; };
  }, [symbol]);
  return candles;
}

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
  // Never sit on "connecting" forever: if no real tick arrives within
  // 8s the card says so honestly while the feed keeps retrying.
  const [priceTimedOut, setPriceTimedOut] = useState(false);
  useEffect(() => {
    if (livePrice !== null && livePrice !== undefined) return; // timed-out label only shows while price is missing
    const t = window.setTimeout(() => setPriceTimedOut(true), 8000);
    return () => window.clearTimeout(t);
  }, [livePrice]);
  const prog = signalProgress(s, livePrice, variant, priceTimedOut);
  const entry = s.entry ?? s.entry_price;
  const sl = s.sl ?? s.stop_loss;
  const tp1 = s.tp1 ?? s.take_profit;
  const rr = s.riskRewardByTarget || {};
  const ringColor =
    prog.tone === "green" ? "#34d399" : prog.tone === "red" ? "#fb7185" : prog.tone === "gold" ? "#facc15" : "#64748b";
  const positive = (prog.units ?? prog.rMultiple ?? 0) >= 0;
  const statusLabel =
    variant === "upcoming"
      ? "Publishing soon"
      : variant === "closed"
        ? prog.headline
        : s.hit_tp2
          ? "TP2 hit · running"
          : s.hit_tp1 || s.isProtected
            ? "TP1 hit · protected"
            : "Live · running";
  const ariaSummary = `${symbol} ${buy ? "BUY" : "SELL"}, grade ${signalGrade(s)}${conf !== null ? `, setup score ${conf} out of 100, not a win probability` : ""}. Entry ${fmt(entry)}, stop loss ${fmt(sl)}, TP1 ${fmt(tp1)}, TP2 ${fmt(s.tp2)}, TP3 ${fmt(s.tp3)}. ${prog.headline}${prog.units !== null ? `, ${prog.units >= 0 ? "positive" : "negative"} ${Math.abs(prog.units).toFixed(1)} ${prog.unitLabel}` : ""}.`;
  const cells: { label: string; value: unknown; hit?: boolean; danger?: boolean; rr?: number | null }[] = [
    { label: "Entry", value: entry },
    { label: "SL", value: sl, hit: s.hit_sl, danger: true },
    { label: "TP1", value: tp1, hit: s.hit_tp1, rr: rr.tp1 },
    { label: "TP2", value: s.tp2, hit: s.hit_tp2, rr: rr.tp2 },
    { label: "TP3", value: s.tp3, hit: s.hit_tp3, rr: rr.tp3 },
  ];
  const candles = useMiniCandles(symbol);
  const entryN = num(entry), slN = num(sl), tp1N = num(tp1), tp2N = num(s.tp2);
  const rGrade = rr.tp2 ?? rr.tp1 ?? (entryN !== null && slN !== null && Math.abs(entryN - slN) > 0
    ? Math.abs((tp2N ?? tp1N ?? entryN) - entryN) / Math.abs(entryN - slN) : null);
  const grade = signalGrade(s);
  const stars = grade.startsWith("A") ? 5 : grade === "B" ? 4 : grade === "C" ? 3 : 2;
  const chartVals = candles.flatMap((c) => [c.high, c.low]);
  const levels = [entryN, slN, tp1N].filter((v): v is number => v !== null);
  const lo = Math.min(...chartVals, ...levels, entryN ?? 0);
  const hi = Math.max(...chartVals, ...levels, entryN ?? 1);
  const y = (v: number) => 92 - ((v - lo) / Math.max(hi - lo, 1e-9)) * 84;
  const linePts = candles.map((c, i) => `${(i / Math.max(candles.length - 1, 1)) * 100},${y(c.close)}`).join(" ");

  return (
    <article
      id={id}
      aria-label={ariaSummary}
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      className="ep-signal-card group relative mx-auto w-full max-w-[540px]"
    >
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        .ep-signal-border { transition: stroke-dashoffset .8s cubic-bezier(.22,1,.36,1), stroke .4s ease; }
        .ep-signal-card { animation: ep-signal-in .45s cubic-bezier(.22,1,.36,1) backwards; }
        @media (prefers-reduced-motion: reduce) {
          .ep-signal-border { transition: none !important; }
          .ep-signal-card { animation: none !important; }
        }
      `}</style>

      <div className={`relative ${highlighted ? "drop-shadow-[0_0_24px_rgba(212,175,55,0.45)]" : "drop-shadow-[0_18px_36px_rgba(0,0,0,0.55)]"}`}>
        <svg viewBox="0 0 100 80" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 z-[3] h-full w-full" aria-hidden="true">
          {variant === "upcoming" ? (
            <rect x="0.6" y="0.6" width="98.8" height="78.8" rx="3" fill="none" stroke="#d4af37" strokeWidth="1.4" strokeDasharray="3.5 3.5" strokeLinecap="round" opacity="0.9" vectorEffect="non-scaling-stroke" />
          ) : prog.fraction > 0 ? (
            <rect className="ep-signal-border" x="0.6" y="0.6" width="98.8" height="78.8" rx="3" fill="none" stroke={ringColor} strokeWidth="1.6" strokeLinecap="round" pathLength={BORDER_PATH_LENGTH} strokeDasharray={BORDER_PATH_LENGTH} strokeDashoffset={BORDER_PATH_LENGTH * (1 - Math.max(0, Math.min(1, prog.fraction)))} vectorEffect="non-scaling-stroke" />
          ) : null}
        </svg>

        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(prog.fraction * 100)}
          aria-label={variant === "upcoming" ? "Upcoming signal, not yet published" : prog.tone === "red" ? `Progress toward stop loss: ${Math.round(prog.fraction * 100)}%` : `Progress toward take profit: ${Math.round(prog.fraction * 100)}%`}
          className="relative overflow-hidden rounded-[16px] border border-[#d4af37]/55 bg-[linear-gradient(160deg,rgba(34,30,20,0.94),rgba(8,8,8,0.97)_48%,rgba(3,3,3,0.99))] shadow-[inset_0_1px_0_rgba(255,235,180,0.15),inset_0_0_70px_rgba(212,175,55,0.05)] backdrop-blur-xl transition-transform duration-300 group-hover:-translate-y-0.5"
        >
          {/* Option 8 sample: header */}
          <div className="flex items-start justify-between px-5 pt-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h3 className="truncate text-[26px] font-extrabold leading-none tracking-tight text-white">{symbol}</h3>
                <span className={`rounded-[6px] px-2.5 py-1 text-[12px] font-extrabold tracking-wide text-white ${buy ? "bg-[linear-gradient(180deg,#22c55e,#16a34a)]" : "bg-[linear-gradient(180deg,#f43f5e,#e11d48)]"}`}>
                  {buy ? "BUY" : "SELL"}
                </span>
              </div>
              <p className="mt-1.5 truncate text-[12px] text-neutral-300">
                {symbol.includes("XAU") ? "Gold" : symbol.includes("BTC") ? "Crypto" : "Forex"} · {s.timeframe || "H1"} Signal
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="flex items-center justify-end gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-neutral-200">
                <span aria-hidden className={`h-2 w-2 rounded-full ${variant === "active" ? "animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" : variant === "upcoming" ? "bg-yellow-300" : "bg-neutral-500"}`} />
                {variant === "upcoming" ? "Soon" : variant === "closed" ? "Done" : "Live"}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-neutral-500">{variant === "closed" ? timeAgo(s.closed_at || s.created_at) : timeAgo(s.created_at)}</p>
            </div>
          </div>

          {/* Option 8 sample: mini chart with TP / ENTRY / SL lines */}
          <div className="relative mx-2 mt-2 h-[188px]" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
              {[20, 40, 60, 80].map((gy) => (
                <line key={gy} x1="0" x2="100" y1={gy} y2={gy} stroke="rgba(255,255,255,0.05)" strokeWidth="0.3" />
              ))}
              {candles.map((c, i) => {
                const x = (i / Math.max(candles.length - 1, 1)) * 100;
                const up = c.close >= c.open;
                const col = up ? "#22c55e" : "#f43f5e";
                return (
                  <g key={i}>
                    <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth="0.35" opacity="0.85" />
                    <rect x={x - 0.75} width="1.5" y={y(Math.max(c.open, c.close))} height={Math.max(Math.abs(y(c.open) - y(c.close)), 0.8)} fill={col} opacity="0.9" />
                  </g>
                );
              })}
              {candles.length > 1 && (
                <polyline points={linePts} fill="none" stroke={buy ? "#4ade80" : "#fb7185"} strokeWidth="0.9" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 3px ${buy ? "rgba(74,222,128,0.8)" : "rgba(251,113,133,0.8)"})` }} />
              )}
              {!locked && tp1N !== null && <line x1="0" x2="100" y1={y(tp1N)} y2={y(tp1N)} stroke="#4ade80" strokeWidth="0.4" strokeDasharray="2 1.6" opacity="0.8" />}
              {!locked && entryN !== null && <line x1="0" x2="100" y1={y(entryN)} y2={y(entryN)} stroke="#e8c766" strokeWidth="0.4" strokeDasharray="2 1.6" opacity="0.8" />}
              {!locked && slN !== null && <line x1="0" x2="100" y1={y(slN)} y2={y(slN)} stroke="#fb7185" strokeWidth="0.4" strokeDasharray="2 1.6" opacity="0.8" />}
            </svg>
            {!locked && (
              <div className="absolute right-1 top-0 h-full w-24 text-[10px] font-bold tabular-nums">
                {tp1N !== null && <span className="absolute right-0 -translate-y-1/2 text-emerald-300" style={{ top: `${y(tp1N)}%` }}>TP&nbsp;&nbsp;{fmt(tp1)}</span>}
                {entryN !== null && <span className="absolute right-0 -translate-y-1/2 text-[#e8c766]" style={{ top: `${y(entryN)}%` }}>ENTRY&nbsp;&nbsp;{fmt(entry)}</span>}
                {slN !== null && <span className="absolute right-0 -translate-y-1/2 text-rose-300" style={{ top: `${y(slN)}%` }}>SL&nbsp;&nbsp;{fmt(sl)}</span>}
              </div>
            )}
            {locked && <p className="absolute inset-0 flex items-center justify-center text-sm font-bold text-white">🔒 Entry, SL and TP hidden</p>}
          </div>

          {/* Option 8 sample: ENTRY / SL / TP strip */}
          {!locked && (
            <ol className="grid grid-cols-3 border-t border-white/[0.09]">
              {cells.slice(0, 3).map((c, i) => (
                <li key={c.label} className={`px-3 py-2.5 text-center ${i > 0 ? "border-l border-white/[0.09]" : ""}`}>
                  <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-400">{c.label === "TP1" ? "TP" : c.label}{c.hit ? " ✓" : ""}</span>
                  <span className={`mt-1 block truncate text-[17px] font-bold tabular-nums leading-none ${c.danger ? "text-[#fb7185]" : c.label === "TP1" ? "text-[#4ade80]" : "text-white"}`}>{fmt(c.value)}</span>
                </li>
              ))}
            </ol>
          )}

          {/* Option 8 sample: footer R grade / stars / session / arrow */}
          <div className="flex items-center gap-2.5 border-t border-white/[0.09] px-4 py-2.5">
            <span className="shrink-0 rounded-[6px] border border-[#d4af37]/70 bg-[#d4af37]/10 px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#e8c766]" title={conf !== null ? `Grade ${grade} · Setup Score ${conf}/100 — setup quality, not a win probability` : undefined}>
              R Grade
            </span>
            <span className="shrink-0 text-[15px] font-extrabold tabular-nums text-white">{rGrade !== null ? `${rGrade.toFixed(1)}R` : "—"}</span>
            <span aria-hidden className="shrink-0 text-[11px] tracking-[0.1em] text-[#e8c766]">{"★".repeat(stars)}<span className="text-neutral-600">{"★".repeat(5 - stars)}</span></span>
            <span className="min-w-0 flex-1 truncate text-center text-[11px] text-neutral-400">
              {s.strategyName || s.strategy || "Pullback"} · {statusLabel}
              {prog.rMultiple !== null && variant === "active" ? <span className={positive ? " text-emerald-300" : " text-rose-300"}> · {prog.rMultiple >= 0 ? "+" : "−"}{Math.abs(prog.rMultiple).toFixed(2)}R</span> : null}
              {variant === "upcoming" && (countdownLabel || queueLabel) ? ` · ${countdownLabel || queueLabel}` : ""}
            </span>
            <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[#d4af37]/60 bg-[#d4af37]/10 text-sm font-bold text-[#e8c766]">›</span>
          </div>
          {(s.reason || s.note || s.pattern) && !locked && (
            <details className="border-t border-white/[0.07] px-4 py-1.5 text-xs text-neutral-300">
              <summary className="cursor-pointer list-none font-bold text-[#e8c766]/90 [&::-webkit-details-marker]:hidden">Why this trade? ▾</summary>
              <p className="mt-1 leading-snug">{s.reason || s.note || s.pattern} TP2 {fmt(s.tp2)} · TP3 {fmt(s.tp3)}.</p>
            </details>
          )}
          {footer && <div className="px-4 pb-3">{footer}</div>}
        </div>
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
