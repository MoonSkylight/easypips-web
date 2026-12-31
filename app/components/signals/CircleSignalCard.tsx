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


const COIN: Record<string, string> = { XAU: "XAU", GBP: "£", EUR: "€", JPY: "¥", BTC: "₿", AUD: "A$", NZD: "NZ$", CHF: "₣", CAD: "C$", USD: "$" };
const NAME: Record<string, string> = { "XAU/USD": "Gold / US Dollar", "GBP/USD": "British Pound / US Dollar", "EUR/USD": "Euro / US Dollar", "BTC/USD": "Bitcoin / US Dollar", "USD/JPY": "US Dollar / Yen", "AUD/USD": "Aussie / US Dollar", "NZD/USD": "Kiwi / US Dollar", "USD/CHF": "US Dollar / Franc", "USD/CAD": "US Dollar / Canadian" };

function RoundedSquareSignalCardInner({
  s, livePrice, variant = "active", index = 0, highlighted = false, locked = false, queueLabel, countdownLabel, footer, id,
}: {
  s: CircleSignal; livePrice?: number | null; variant?: "active" | "upcoming" | "closed"; index?: number;
  highlighted?: boolean; locked?: boolean; queueLabel?: string; countdownLabel?: string; footer?: ReactNode; id?: string;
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
  const entry = s.entry ?? s.entry_price, sl = s.sl ?? s.stop_loss, tp1 = s.tp1 ?? s.take_profit;
  const entryN = num(entry);
  const pct = (v: unknown) => {
    const x = num(v);
    if (x === null || entryN === null || entryN === 0) return "";
    const p = ((x - entryN) / entryN) * 100;
    return `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
  };
  const positive = (prog.rMultiple ?? prog.units ?? 0) >= 0;
  const grade = signalGrade(s);
  const barPct = Math.round(Math.max(0, Math.min(1, prog.fraction)) * 100);
  const rLabel = prog.rMultiple !== null ? `${prog.rMultiple >= 0 ? "+" : "−"}${Math.abs(prog.rMultiple).toFixed(2)}R` : "—R";
  const liveN = num(livePrice);
  const liveFmt = liveN === null ? "—" : liveN.toLocaleString(undefined, { minimumFractionDigits: symbol.includes("JPY") ? 3 : liveN >= 100 ? 2 : 5, maximumFractionDigits: symbol.includes("JPY") ? 3 : liveN >= 100 ? 2 : 5 });
  const plUnits = prog.units !== null ? `${prog.units >= 0 ? "+" : "−"}${Math.abs(prog.units).toFixed(prog.unitLabel === "pts" ? 2 : 1)} ${prog.unitLabel}` : "—";
  const plPct = liveN !== null && entryN ? ((buy ? liveN - entryN : entryN - liveN) / entryN) * 100 : null;
  const plPctLabel = plPct !== null ? `${plPct >= 0 ? "+" : "−"}${Math.abs(plPct).toFixed(3)}%` : "—";
  const status = variant === "upcoming" ? (countdownLabel || queueLabel || "Soon") : variant === "closed" ? prog.headline : s.hit_tp2 ? "TP2 hit" : s.hit_tp1 || s.isProtected ? "TP1 hit" : "Live";
  const ariaSummary = `${symbol} ${buy ? "BUY" : "SELL"}, grade ${grade}. Entry ${fmt(entry)}, SL ${fmt(sl)}, TP1 ${fmt(tp1)}, TP2 ${fmt(s.tp2)}, TP3 ${fmt(s.tp3)}. ${prog.headline}.`;
  const neon = buy
    ? "text-transparent bg-clip-text bg-[linear-gradient(180deg,#fff7d6,#f5c542_55%,#b8860b)] drop-shadow-[0_0_10px_rgba(245,197,66,0.65)]"
    : "text-transparent bg-clip-text bg-[linear-gradient(180deg,#ffe1d6,#ff5a1f_55%,#c2410c)] drop-shadow-[0_0_10px_rgba(255,90,31,0.65)]";

  return (
    <article id={id} aria-label={ariaSummary} style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }} className="ep-signal-card group relative mx-auto w-full max-w-[340px] h-full">
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .ep-signal-card { animation: ep-signal-in .4s cubic-bezier(.22,1,.36,1) backwards; }
        .ep-signal-bar { transition: width .8s cubic-bezier(.22,1,.36,1); }
        @media (prefers-reduced-motion: reduce) { .ep-signal-card { animation: none !important; } .ep-signal-bar { transition: none !important; } }
      `}</style>
      <div
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={barPct}
        aria-label={prog.tone === "red" ? `Progress toward stop loss: ${barPct}%` : `Progress toward take profit: ${barPct}%`}
        className={`relative overflow-hidden ep-card-inner flex h-full flex-col rounded-[16px] border bg-[linear-gradient(160deg,rgba(38,32,16,0.88),rgba(8,8,10,0.96)_45%,rgba(3,3,4,0.99))] p-2.5 shadow-[inset_0_1px_0_rgba(255,235,180,0.22),inset_0_0_40px_rgba(212,175,55,0.06),0_0_18px_rgba(212,175,55,0.18),0_14px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-transform duration-300 group-hover:-translate-y-0.5 ${highlighted ? "border-[#f5d67b]" : "border-[#d4af37]/60"}`}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgba(255,255,255,0.07)_45%,transparent_60%)]" />
        <div aria-hidden className={`pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full blur-3xl ${buy ? "bg-amber-400/20" : "bg-orange-600/20"}`} />

        {/* header: coin + symbol + grade hexagon */}
        <div className="relative flex items-start gap-2">
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e8c766]/80 bg-[radial-gradient(circle_at_35%_30%,#f5d67b,#b8860b_70%)] text-[10px] font-black text-black shadow-[0_0_12px_rgba(232,199,102,0.55)]">
            {COIN[symbol.slice(0, 3)] || symbol.slice(0, 3)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-extrabold leading-none tracking-tight text-white">{symbol}</h3>
            <p className="mt-0.5 truncate text-[8px] uppercase tracking-[0.18em] text-[#e8c766]/90">{NAME[symbol] || "Forex"}</p>
            <p className="text-[8px] uppercase tracking-[0.18em] text-neutral-500">{s.strategyName || s.strategy || "FXDADY"} · {timeAgo(s.created_at)}</p>
          </div>
          <div aria-label={`Grade ${grade}`} className="flex h-11 w-10 shrink-0 flex-col items-center justify-center bg-[linear-gradient(180deg,rgba(212,175,55,0.25),rgba(0,0,0,0.6))] text-center shadow-[0_0_12px_rgba(212,175,55,0.35)] [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]">
            <span className="text-[6px] uppercase tracking-[0.2em] text-[#e8c766]">Signal</span>
            <span className="text-[16px] font-black leading-none text-[#f5d67b]">{grade}</span>
            <span className="text-[6px] uppercase tracking-[0.2em] text-[#e8c766]">Grade</span>
          </div>
        </div>

        {/* neon direction */}
        <div className="relative mt-1 flex items-end justify-between border-t border-[#d4af37]/25 pt-1.5">
          <div>
            <p className="text-[8px] uppercase tracking-[0.28em] text-neutral-400">Trading Signal</p>
            <p className={`ep-card-dir text-[28px] font-black italic leading-[0.95] tracking-tight ${neon}`}>{buy ? "BUY" : "SELL"}<span className="not-italic text-[17px]"> »</span></p>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-neutral-200">{buy ? "Long Position" : "Short Position"}</p>
          </div>
          <span className="mb-1 flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${variant === "active" ? "animate-pulse bg-emerald-400" : "bg-neutral-500"}`} />
            {status} <span className={positive ? "text-emerald-300" : "text-rose-300"}>{variant === "upcoming" ? "" : rLabel}</span>
          </span>
        </div>

        {variant === "active" && !locked && (
          <div aria-live="off" className={`relative mt-1.5 flex items-center gap-2 rounded-[10px] border px-2.5 py-1 ${positive ? "border-emerald-500/40 bg-emerald-500/[0.08]" : "border-rose-500/40 bg-rose-500/[0.08]"}`}>
            <span className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-[0.18em] text-neutral-400"><span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />Live</span>
            <span className="text-[15px] font-extrabold tabular-nums leading-none text-white">{liveFmt}</span>
            <span className={`ml-auto text-right text-[11px] font-extrabold tabular-nums leading-tight ${positive ? "text-emerald-300" : "text-rose-300"}`}>
              {positive ? "Profit" : "Loss"} {plUnits} · {rLabel}
              <span className="block text-[9px] font-bold opacity-80">{plPctLabel} from entry</span>
            </span>
          </div>
        )}

        {!locked ? (
          <div className="ep-card-levels relative mt-1.5 space-y-1">
            <div className="flex items-center gap-2 rounded-[10px] border border-[#d4af37]/40 bg-white/[0.04] px-2.5 py-1">
              <span aria-hidden className="text-[#e8c766]">◎</span>
              <span className="text-[8px] uppercase tracking-[0.2em] text-neutral-400">Entry</span>
              <span className="text-[15px] font-extrabold tabular-nums leading-none text-white">{fmt(entry)}</span>
              <span className="ml-auto rounded border border-[#d4af37]/50 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-widest text-[#e8c766]">{variant === "active" ? "Live" : variant}</span>
            </div>
            {[{ l: "TP1", v: tp1, hit: s.hit_tp1 }, { l: "TP2", v: s.tp2, hit: s.hit_tp2 }, { l: "TP3", v: s.tp3, hit: s.hit_tp3 }].map((t) => (
              <div key={t.l} className="flex items-center gap-2 rounded-[10px] border border-white/10 bg-white/[0.03] px-2.5 py-1">
                <span className="rounded border border-[#d4af37]/60 px-1.5 py-0.5 text-[9px] font-extrabold text-[#e8c766]">{t.l}{t.hit ? " " : ""}</span>
                <span className="text-[14px] font-bold tabular-nums leading-none text-white">{fmt(t.v)}</span>
                <span className="ml-auto text-[11px] font-bold tabular-nums text-emerald-300">{pct(t.v)}</span>
              </div>
            ))}
            <div className="flex items-center gap-2 rounded-[10px] border border-rose-500/40 bg-rose-500/[0.07] px-2.5 py-1">
              <span aria-hidden className="text-rose-400"></span>
              <span className="text-[8px] uppercase tracking-[0.2em] text-rose-300">Stop Loss{s.hit_sl ? " " : ""}</span>
              <span className="text-[14px] font-extrabold tabular-nums leading-none text-rose-300">{fmt(sl)}</span>
              <span className="ml-auto rounded border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-rose-300">{pct(sl)}</span>
            </div>
          </div>
        ) : (
          <p className="relative mt-2 rounded-[10px] border border-white/10 px-3 py-2 text-center text-xs font-bold text-white">Entry, SL and TP hidden</p>
        )}

        {/* bottom strip */}
        <div className="ep-card-stats relative mt-1.5 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-[10px] border border-white/10 bg-black/40 px-1 py-1">
            <p className="text-[7px] uppercase tracking-[0.18em] text-neutral-500">Timeframe</p>
            <p className="text-[13px] font-extrabold uppercase leading-tight text-white">{s.timeframe || "15m"}</p>
          </div>
          <div className="rounded-[10px] border border-white/10 bg-black/40 px-1 py-1">
            <p className="text-[7px] uppercase tracking-[0.18em] text-neutral-500">Status</p>
            <p className={`text-[13px] font-extrabold tabular-nums leading-tight ${positive ? "text-emerald-300" : "text-rose-300"}`}>{variant === "upcoming" ? "Soon" : rLabel}</p>
            <div className="mx-auto mt-1 h-[3px] w-4/5 overflow-hidden rounded-full bg-white/10">
              <div className={`ep-signal-bar h-full rounded-full ${prog.tone === "red" ? "bg-rose-400" : "bg-[linear-gradient(90deg,#b8860b,#f5d67b)]"}`} style={{ width: `${barPct}%` }} />
            </div>
          </div>
          <div className="rounded-[10px] border border-white/10 bg-black/40 px-1 py-1" title="Setup quality score — not a win probability">
            <p className="text-[7px] uppercase tracking-[0.18em] text-neutral-500">Setup Score</p>
            <p className="text-[13px] font-extrabold tabular-nums leading-tight text-[#f5d67b]">{conf !== null ? `${Math.round(conf)}/100` : "—"}</p>
          </div>
        </div>

        {(s.reason || s.note || s.pattern) && !locked && (
          <details className="ep-card-why relative mt-1 text-[11px] text-neutral-300">
            <summary className="cursor-pointer list-none font-bold text-[#e8c766]/90 [&::-webkit-details-marker]:hidden">Why this trade? ▾</summary>
            <p className="mt-0.5 leading-snug">{s.reason || s.note || s.pattern} TP3 {fmt(s.tp3)}.</p>
          </details>
        )}
        {footer && <div className="relative mt-1.5">{footer}</div>}
        <p className="ep-card-foot relative mt-auto flex justify-between pt-1 text-[7px] uppercase tracking-[0.18em] text-neutral-600">
          <span>FXDADY Signals</span><span>Not financial advice</span>
        </p>
      </div>
      <span className="sr-only">{ariaSummary}</span>
    </article>
  );
}

const RoundedSquareSignalCard = memo(RoundedSquareSignalCardInner);
export default RoundedSquareSignalCard;
export { RoundedSquareSignalCard as CircleSignalCard };
