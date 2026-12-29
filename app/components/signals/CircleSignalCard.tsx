"use client";

import { useId, type ReactNode } from "react";

/**
 * Luxury rounded-square signal card: black glass, gold-foil border
 * gradient under the progress border, bull watermark, shine sweep on
 * hover, gold grade badge and a luxury entry/SL/TP ladder.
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

  const ladder: { label: string; value: unknown; hit?: boolean; danger?: boolean; rr?: number | null }[] = [
    { label: "SL", value: sl, hit: s.hit_sl, danger: true },
    { label: "Entry", value: entry },
    { label: "TP1", value: tp1, hit: s.hit_tp1, rr: rr.tp1 },
    { label: "TP2", value: s.tp2, hit: s.hit_tp2, rr: rr.tp2 },
    { label: "TP3", value: s.tp3, hit: s.hit_tp3, rr: rr.tp3 },
  ];

  return (
    <article
      id={id}
      aria-label={ariaSummary}
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
      className="ep-signal-in mx-auto flex w-full max-w-[380px] flex-col items-center"
    >
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(14px) scale(.97); } to { opacity: 1; transform: none; } }
        .ep-signal-border { transition: stroke-dashoffset .8s cubic-bezier(.22,1,.36,1), stroke .4s ease; }
        .ep-signal-card { animation: ep-signal-in .55s cubic-bezier(.22,1,.36,1) backwards; }
        @media (prefers-reduced-motion: reduce) {
          .ep-signal-border { transition: none !important; }
          .ep-signal-card { animation: none !important; }
        }
      `}</style>

      {/* Live positive / negative amount ABOVE the card */}
      <div
        aria-live="off"
        className={`ep-luxury-live-pill mb-3 flex min-h-11 min-w-[min(92vw,320px)] flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border px-5 py-2 text-center transition-colors duration-500 ${
          variant === "upcoming"
            ? "border-yellow-300/50 text-yellow-100"
            : prog.units === null && prog.rMultiple === null
              ? "border-yellow-300/25 text-neutral-300"
              : positive
                ? "border-emerald-300/45 text-emerald-100"
                : "border-rose-300/45 text-rose-100"
        }`}
      >
        {variant === "upcoming" ? (
          <span className="text-sm font-black tabular-nums">
            {queueLabel ? `${queueLabel} · ` : ""}⏳ {countdownLabel || "Publishing soon"}
          </span>
        ) : prog.units === null && prog.rMultiple === null ? (
          <span className="text-sm font-black">{prog.headline}</span>
        ) : (
          <>
            <span className={`text-lg font-black tabular-nums ${positive ? "text-emerald-300" : "text-rose-300"}`}>
              {positive ? "▲ +" : "▼ −"}
              {prog.units !== null ? `${Math.abs(prog.units).toFixed(1)} ${prog.unitLabel}` : ""}
            </span>
            {prog.rMultiple !== null && (
              <span className="text-sm font-black tabular-nums">
                {prog.rMultiple >= 0 ? "+" : "−"}{Math.abs(prog.rMultiple).toFixed(2)}R
              </span>
            )}
            <span className="text-xs font-black uppercase tracking-wider opacity-90">{prog.headline}</span>
          </>
        )}
      </div>

      {/* The rounded square */}
      <div
        className={`ep-signal-card ep-luxury-lift group relative aspect-[1/1.04] w-[min(94vw,384px)] rounded-[2.4rem] ${
          highlighted ? "drop-shadow-[0_0_28px_rgba(250,204,21,0.45)]" : ""
        }`}
        style={{
          filter: highlighted
            ? undefined
            : prog.tone === "green" && prog.fraction > 0
              ? `drop-shadow(0 0 ${Math.round(6 + prog.fraction * (prog.fraction >= 1 ? 52 : 22))}px rgba(52,211,153,${0.15 + prog.fraction * 0.5}))`
              : prog.tone === "red" && prog.fraction > 0
                ? `drop-shadow(0 0 ${Math.round(6 + prog.fraction * 22)}px rgba(251,113,133,${0.15 + prog.fraction * 0.35}))`
                : "drop-shadow(0 14px 30px rgba(0,0,0,0.45))",
        }}
      >
        <svg viewBox="0 0 100 104" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={`ep-foil-${foilId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff7cc" />
              <stop offset="24%" stopColor="#fde68a" />
              <stop offset="48%" stopColor="#facc15" />
              <stop offset="70%" stopColor="#b45309" />
              <stop offset="90%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#fff7cc" />
            </linearGradient>
          </defs>
          {/* Gold-foil border gradient (progress border draws over it) */}
          <rect x="1.1" y="1.1" width="97.8" height="101.8" rx="13.6" fill="none" stroke={`url(#ep-foil-${foilId})`} strokeWidth="1.1" opacity="0.85" vectorEffect="non-scaling-stroke" />
          <rect x="2.2" y="2.2" width="95.6" height="99.6" rx="13" fill="none" stroke="rgba(250,204,21,0.16)" strokeWidth="2.6" vectorEffect="non-scaling-stroke" />
          {variant === "upcoming" ? (
            <rect
              x="2.2" y="2.2" width="95.6" height="99.6" rx="13" fill="none" stroke="#facc15" strokeWidth="2.6"
              strokeDasharray="3.5 3.5" strokeLinecap="round" opacity="0.85" vectorEffect="non-scaling-stroke"
            />
          ) : (
            <rect
              className="ep-signal-border"
              x="2.2" y="2.2" width="95.6" height="99.6" rx="13" fill="none" stroke={ringColor} strokeWidth="2.6"
              strokeLinecap="round"
              pathLength={BORDER_PATH_LENGTH}
              strokeDasharray={BORDER_PATH_LENGTH}
              strokeDashoffset={BORDER_PATH_LENGTH * (1 - Math.max(0, Math.min(1, prog.fraction)))}
              vectorEffect="non-scaling-stroke"
            />
          )}
          {/* TP milestone markers on the border: TP1 right, TP2 bottom, TP3 left */}
          {variant !== "upcoming" &&
            [
              { hit: s.hit_tp1, cx: 97.8, cy: 52 },
              { hit: s.hit_tp2, cx: 50, cy: 101.8 },
              { hit: s.hit_tp3, cx: 2.2, cy: 52 },
            ].map((m, i) => (
              <circle
                key={i}
                cx={m.cx}
                cy={m.cy}
                r="2"
                fill={m.hit ? "#34d399" : "#111111"}
                stroke={m.hit ? "#a7f3d0" : "rgba(250,204,21,0.7)"}
                strokeWidth="0.8"
                vectorEffect="non-scaling-stroke"
              />
            ))}
        </svg>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(prog.fraction * 100)}
          aria-label={
            variant === "upcoming"
              ? "Upcoming signal, not yet published"
              : prog.tone === "red"
                ? `Progress toward stop loss: ${Math.round(prog.fraction * 100)}%`
                : `Progress toward take profit: ${Math.round(prog.fraction * 100)}%`
          }
          className="ep-luxury-inner absolute inset-[3.2%] flex flex-col items-center justify-center overflow-hidden rounded-[2rem] border border-yellow-300/20 px-[7%] py-[5.5%] text-center"
        >
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-x-8 top-0 h-16 rounded-full blur-2xl ${
              buy ? "bg-emerald-400/15" : "bg-rose-500/15"
            }`}
          />
          {/* Bull watermark + gold corner accents */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/easypips-bull-logo.svg"
            alt=""
            aria-hidden
            className="pointer-events-none absolute -right-[13%] top-1/2 w-[72%] -translate-y-1/2 opacity-[0.08] saturate-150"
          />
          <span aria-hidden className="pointer-events-none absolute left-3 top-3 h-4 w-4 rounded-tl-xl border-l border-t border-yellow-300/50" />
          <span aria-hidden className="pointer-events-none absolute right-3 top-3 h-4 w-4 rounded-tr-xl border-r border-t border-yellow-300/50" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 rounded-bl-xl border-b border-l border-yellow-300/50" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 rounded-br-xl border-b border-r border-yellow-300/50" />
          <p className="relative max-w-full truncate text-[9px] leading-snug font-black uppercase tracking-[0.3em] text-yellow-200/80">
            EasyPips <span aria-hidden className="text-yellow-400">◆</span> {variant === "closed" ? "Result" : variant === "upcoming" ? "Upcoming" : "Live Signal"}
          </p>
          <h3 className="ep-gold-foil-text relative mt-1.5 max-w-full truncate px-1 pb-0.5 text-[clamp(1.2rem,5.6vw,1.7rem)] leading-[1.15] font-black tracking-[0.01em]">
            {symbol}
          </h3>
          <span aria-hidden className="relative mt-2 h-px w-24 bg-gradient-to-r from-transparent via-yellow-300/80 to-transparent" />
          <div className="relative mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
            <span className={`rounded-full border px-3 py-1 text-xs font-black tracking-[0.14em] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur ${buy ? "border-emerald-300/50 bg-emerald-400/15 text-emerald-200" : "border-rose-300/50 bg-rose-500/15 text-rose-200"}`}>
              {buy ? "▲ BUY" : "▼ SELL"}
            </span>
            <span
              className="ep-gold-badge px-2.5 py-1 text-[10px] uppercase tracking-[0.14em]"
              title="Setup Score is setup quality out of 100 — not a win probability. Grade is based on this score."
            >
              Grade {signalGrade(s)}{conf !== null ? ` · Setup Score ${conf}/100` : ""}
            </span>
          </div>
          <p className="relative mt-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-neutral-400">
            {s.strategyName || s.strategy || "AI Engine"} · {s.timeframe || "15m"} ·{" "}
            {variant === "closed" ? timeAgo(s.closed_at || s.created_at) : timeAgo(s.created_at)}
          </p>

          {locked ? (
            <div className="relative mt-3">
              <p className="text-2xl" aria-hidden>🔒</p>
              <p className="mt-1 text-xs font-black text-white">Entry, SL and TP hidden</p>
            </div>
          ) : (
            <ol className="relative z-[2] mt-3 w-full space-y-1.5">
              {ladder.map((row) => (
                <li
                  key={row.label}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-[5px] text-[clamp(0.74rem,3.6vw,0.9rem)] backdrop-blur-sm ${
                    row.hit
                      ? row.danger
                        ? "border-rose-300/45 bg-rose-500/15 shadow-[inset_2px_0_0_rgba(251,113,133,0.9)]"
                        : "border-emerald-300/45 bg-emerald-400/15 shadow-[inset_2px_0_0_rgba(52,211,153,0.9)]"
                      : row.label === "Entry"
                        ? "ep-luxury-row-entry border-yellow-300/35"
                        : "ep-luxury-row border-white/[0.07]"
                  }`}
                >
                  <span className={`text-[0.72em] font-black uppercase tracking-[0.22em] ${row.danger ? "text-rose-300" : row.label === "Entry" ? "text-yellow-200" : "text-emerald-300/90"}`}>
                    {row.label}{row.hit ? " ✓" : ""}
                  </span>
                  <span className="font-black tabular-nums text-white">
                    {fmt(row.value)}
                    {row.rr != null ? <span className="ml-1.5 text-[10px] font-bold text-yellow-200">{row.rr}R</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          )}

          {(s.reason || s.note || s.pattern) && !locked && (
            <p className="relative z-[2] mt-2.5 line-clamp-2 max-w-[96%] text-xs leading-snug text-neutral-300">
              {s.reason || s.note || s.pattern}
            </p>
          )}
          <span
            className={`relative z-[2] mt-2 inline-block rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] backdrop-blur ${
              variant === "upcoming"
                ? "border-yellow-300/40 bg-yellow-400/10 text-yellow-200"
                : prog.tone === "red"
                  ? "border-rose-300/40 bg-rose-500/15 text-rose-200"
                  : prog.tone === "green"
                    ? "border-emerald-300/40 bg-emerald-400/15 text-emerald-200"
                    : "border-white/20 bg-white/10 text-slate-200"
            }`}
          >
            {statusLabel}
          </span>
          {footer && <div className="relative z-[2] mt-2.5 w-full">{footer}</div>}
        </div>
      </div>
      <span className="sr-only">{ariaSummary}</span>
    </article>
  );
}

/** Legacy alias — older imports keep working. */
export { RoundedSquareSignalCard as CircleSignalCard };
