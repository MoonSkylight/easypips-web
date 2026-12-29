"use client";

import { useId, type ReactNode } from "react";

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
  variant: "active" | "upcoming" | "closed"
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
    return { fraction: 0, tone: "neutral", units: null, unitLabel: unit.label, rMultiple: null, pct: null, headline: "Live price connecting…" };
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

export default function RoundedSquareSignalCard({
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
  const foilId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const symbol = s.symbol || s.pair || s.pair_name || "Signal";
  const buy = String(s.direction || s.type || "").toUpperCase().includes("BUY");
  const conf = num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score);
  const prog = signalProgress(s, livePrice, variant);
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

  return (
    <article
      id={id}
      aria-label={ariaSummary}
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      className="ep-signal-card group relative mx-auto w-full max-w-[380px]"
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

      <div
        className={`relative rounded-[1.4rem] ${highlighted ? "drop-shadow-[0_0_24px_rgba(250,204,21,0.45)]" : ""}`}
        style={{
          filter: highlighted
            ? undefined
            : prog.tone === "green" && prog.fraction > 0
              ? `drop-shadow(0 0 ${Math.round(5 + prog.fraction * 18)}px rgba(52,211,153,${0.12 + prog.fraction * 0.35}))`
              : prog.tone === "red" && prog.fraction > 0
                ? `drop-shadow(0 0 ${Math.round(5 + prog.fraction * 16)}px rgba(251,113,133,${0.12 + prog.fraction * 0.3}))`
                : "drop-shadow(0 10px 24px rgba(0,0,0,0.4))",
        }}
      >
        {/* Progress border preserved: green to TP, red to SL, dashed gold upcoming */}
        <svg viewBox="0 0 100 62" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 z-[3] h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={`ep-foil-${foilId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff7cc" />
              <stop offset="35%" stopColor="#facc15" />
              <stop offset="70%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#fde68a" />
            </linearGradient>
          </defs>
          <rect x="0.8" y="0.8" width="98.4" height="60.4" rx="7" fill="none" stroke={`url(#ep-foil-${foilId})`} strokeWidth="1" opacity="0.8" vectorEffect="non-scaling-stroke" />
          {variant === "upcoming" ? (
            <rect x="1.6" y="1.6" width="96.8" height="58.8" rx="6.4" fill="none" stroke="#facc15" strokeWidth="2.2" strokeDasharray="3.5 3.5" strokeLinecap="round" opacity="0.85" vectorEffect="non-scaling-stroke" />
          ) : (
            <rect
              className="ep-signal-border"
              x="1.6" y="1.6" width="96.8" height="58.8" rx="6.4" fill="none" stroke={ringColor} strokeWidth="2.2"
              strokeLinecap="round" pathLength={BORDER_PATH_LENGTH} strokeDasharray={BORDER_PATH_LENGTH}
              strokeDashoffset={BORDER_PATH_LENGTH * (1 - Math.max(0, Math.min(1, prog.fraction)))}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(prog.fraction * 100)}
          aria-label={variant === "upcoming" ? "Upcoming signal, not yet published" : prog.tone === "red" ? `Progress toward stop loss: ${Math.round(prog.fraction * 100)}%` : `Progress toward take profit: ${Math.round(prog.fraction * 100)}%`}
          className="relative overflow-hidden rounded-[1.4rem] border border-yellow-200/25 bg-white/[0.06] px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_18px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl backdrop-saturate-150 transition-transform duration-300 group-hover:-translate-y-0.5"
        >
          <div aria-hidden className={`pointer-events-none absolute inset-x-10 top-0 h-10 rounded-full blur-2xl ${buy ? "bg-emerald-400/15" : "bg-rose-500/15"}`} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/easypips-bull-logo.svg" alt="" aria-hidden className="pointer-events-none absolute -right-8 top-1/2 w-36 -translate-y-1/2 opacity-[0.07] saturate-150" />

          {/* Option 5 · Ticket Stub: main ticket + perforated grade stub */}
          <div className="relative grid grid-cols-[1fr_74px] gap-0">
            <div className="min-w-0 pr-3">
              <div className="flex items-center gap-2">
                <h3 className="min-w-0 truncate text-xl font-black leading-tight tracking-tight text-white">{symbol}</h3>
                <span className="shrink-0 rounded-md border border-yellow-300/50 bg-yellow-400/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-yellow-200">
                  {symbol.includes("XAU") ? "Gold" : symbol.includes("BTC") ? "Crypto" : "FX"}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-black tracking-wider ${buy ? "bg-emerald-400 text-black" : "bg-rose-500 text-white"}`}>
                  {buy ? "↑ BUY" : "↓ SELL"}
                </span>
                <span className="truncate text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  {s.strategyName || s.strategy || "AI Signal"} · {s.timeframe || "15m"}
                </span>
              </div>

              {locked ? (
                <p className="mt-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-center text-xs font-black text-white backdrop-blur">🔒 Entry, SL and TP hidden</p>
              ) : (
                <>
                  <ol className="mt-2 grid grid-cols-3 gap-1.5">
                    {cells.slice(0, 3).map((c) => (
                      <li key={c.label} className={`min-w-0 rounded-lg border px-2 py-1.5 backdrop-blur ${c.hit ? (c.danger ? "border-rose-300/45 bg-rose-500/15" : "border-emerald-300/45 bg-emerald-400/15") : "border-white/10 bg-black/30"}`}>
                        <span className={`block text-[9px] font-black uppercase tracking-[0.16em] ${c.danger ? "text-rose-300" : c.label === "Entry" ? "text-neutral-400" : "text-emerald-300/90"}`}>
                          {c.label}{c.hit ? " ✓" : ""}
                        </span>
                        <span className={`block truncate text-[13px] font-black tabular-nums leading-snug ${c.danger ? "text-rose-300" : c.label === "TP1" ? "text-emerald-300" : "text-white"}`}>{fmt(c.value)}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-1.5 truncate text-[11px] font-bold tabular-nums text-neutral-400">
                    TP2 <span className="text-emerald-300">{fmt(s.tp2)}</span>{rr.tp2 != null ? ` ${rr.tp2}R` : ""} · TP3 <span className="text-emerald-300">{fmt(s.tp3)}</span>{rr.tp3 != null ? ` ${rr.tp3}R` : ""}
                  </p>
                </>
              )}

              <div className="mt-2 flex items-center gap-2 border-t border-white/[0.07] pt-1.5 text-[10px] font-bold text-neutral-500">
                <span aria-hidden>◷</span>
                <span className="truncate">{statusLabel} · {variant === "closed" ? timeAgo(s.closed_at || s.created_at) : timeAgo(s.created_at)}</span>
              </div>
              {(s.reason || s.note || s.pattern) && !locked && (
                <details className="mt-1 text-xs text-neutral-300">
                  <summary className="cursor-pointer list-none font-bold text-yellow-200/90 [&::-webkit-details-marker]:hidden">Why this trade? ▾</summary>
                  <p className="mt-1 leading-snug">{s.reason || s.note || s.pattern}</p>
                </details>
              )}
              {footer && <div className="mt-2">{footer}</div>}
            </div>

            {/* Perforated stub */}
            <div className="relative flex flex-col items-center justify-between border-l border-dashed border-yellow-200/35 py-0.5 pl-2 text-center">
              <span aria-hidden className="absolute -left-[7px] -top-[22px] h-3.5 w-3.5 rounded-full bg-black" />
              <span aria-hidden className="absolute -bottom-[22px] -left-[7px] h-3.5 w-3.5 rounded-full bg-black" />
              <span aria-hidden className="text-lg leading-none text-yellow-300">♛</span>
              <span className="mt-1 flex items-center gap-1 text-[9px] font-black uppercase tracking-[0.18em] text-neutral-400">
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${variant === "active" ? "animate-pulse bg-emerald-400" : variant === "upcoming" ? "bg-yellow-300" : "bg-neutral-500"}`} />
                {variant === "upcoming" ? "Soon" : variant === "closed" ? "Done" : "Live"}
              </span>
              <span className="mt-1 text-[26px] font-black leading-none text-yellow-100" title="Setup Score is setup quality out of 100 — not a win probability. Grade is based on this score.">
                {signalGrade(s)}
              </span>
              <span className="text-[9px] font-black uppercase tracking-[0.22em] text-neutral-500">Grade</span>
              {conf !== null && <span className="text-[10px] font-black tabular-nums text-yellow-200">{conf}/100</span>}
              <span className={`mt-1 text-[13px] font-black tabular-nums leading-tight ${variant === "upcoming" ? "text-yellow-100" : positive ? "text-emerald-300" : "text-rose-300"}`}>
                {variant === "upcoming"
                  ? countdownLabel || queueLabel || "—"
                  : prog.rMultiple !== null
                    ? `${prog.rMultiple >= 0 ? "+" : "−"}${Math.abs(prog.rMultiple).toFixed(2)}R`
                    : prog.units !== null
                      ? `${positive ? "+" : "−"}${Math.abs(prog.units).toFixed(1)}`
                      : "—"}
              </span>
              {variant !== "upcoming" && prog.units !== null && (
                <span className={`text-[9px] font-bold tabular-nums ${positive ? "text-emerald-300/80" : "text-rose-300/80"}`}>
                  {positive ? "+" : "−"}{Math.abs(prog.units).toFixed(1)} {prog.unitLabel}
                </span>
              )}
              <span aria-hidden className="mt-1.5 flex h-6 w-6 items-center justify-center rounded-md border border-yellow-300/40 bg-yellow-400/10 text-xs font-black text-yellow-200">›</span>
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">{ariaSummary}</span>
    </article>
  );
}

/** Legacy alias — older imports keep working. */
export { RoundedSquareSignalCard as CircleSignalCard };
