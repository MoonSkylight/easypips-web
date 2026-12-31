"use client";

import { memo, useEffect, useState, type ReactNode } from "react";

/**
 * FXDADY signal card — flat dark desk card (Jan 2027 redesign):
 * near-black card, thin muted-gold border, soft diffuse gold glow,
 * centred layout. Pair header in small bold gold, direction HUGE and
 * glowing (BUY mint green / SELL pink-red), live price in bold white,
 * an inset P/L pill (dark green for profit, dark maroon for loss),
 * then the full level set — Entry / TP1 / TP2 / TP3 / Stop Loss, each
 * with direction-adjusted % and R — a progress bar toward TP1/SL, and
 * a footer with live dot + Setup Score. Upcoming signals get a dashed
 * gold border; closed signals an outcome-tinted border.
 *
 * Styles live in globals.css under .fxc-* (dedicated classes, because
 * the Grand Desk light-theme remaps rewrite dark utility classes).
 * All figures are real: P/L and progress come from the live price via
 * signalProgress(); per-level % and R are computed from entry/SL/TP.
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
  const positive = (prog.rMultiple ?? prog.units ?? 0) >= 0;
  const grade = signalGrade(s);
  const barPct = Math.round(Math.max(0, Math.min(1, prog.fraction)) * 100);
  const rLabel = prog.rMultiple !== null ? `${prog.rMultiple >= 0 ? "+" : "−"}${Math.abs(prog.rMultiple).toFixed(2)}R` : "—R";
  const liveN = num(livePrice);
  const liveFmt = liveN === null ? "—" : liveN.toLocaleString(undefined, { minimumFractionDigits: symbol.includes("JPY") ? 3 : liveN >= 100 ? 2 : 5, maximumFractionDigits: symbol.includes("JPY") ? 3 : liveN >= 100 ? 2 : 5 });
  const plUnits = prog.units !== null ? `${prog.units >= 0 ? "+" : "−"}${Math.abs(prog.units).toFixed(prog.unitLabel === "pts" ? 2 : 1)} ${prog.unitLabel}` : "—";
  const plPct = liveN !== null && entryN ? ((buy ? liveN - entryN : entryN - liveN) / entryN) * 100 : null;
  const plPctLabel = plPct !== null ? `${plPct >= 0 ? "+" : "−"}${Math.abs(plPct).toFixed(3)}%` : "—";
  const ariaSummary = `${symbol} ${buy ? "BUY" : "SELL"}, grade ${grade}. Entry ${fmt(entry)}, SL ${fmt(sl)}, TP1 ${fmt(tp1)}, TP2 ${fmt(s.tp2)}, TP3 ${fmt(s.tp3)}. ${prog.headline}.`;
  const slN = num(sl);
  const riskDist = entryN !== null && slN !== null ? Math.abs(entryN - slN) : null;
  const pctDir = (v: unknown) => {
    const x = num(v);
    if (x === null || entryN === null || entryN === 0) return "";
    const p = ((buy ? x - entryN : entryN - x) / entryN) * 100;
    return `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
  };
  const rFor = (v: unknown) => {
    const x = num(v);
    if (x === null || entryN === null || !riskDist) return "";
    const r = (buy ? x - entryN : entryN - x) / riskDist;
    return `${r >= 0 ? "+" : "−"}${Math.abs(r).toFixed(2)}R`;
  };
  const statusLine =
    variant === "upcoming"
      ? "Waiting · Publishing Soon"
      : variant === "closed"
        ? prog.headline
        : s.hit_tp2
          ? "TP2 Hit · Protected"
          : s.hit_tp1 || s.isProtected
            ? "TP1 Hit · Protected"
            : "Live · Running";
  const pillTone = variant === "closed" ? prog.tone : positive ? "green" : "red";
  const pillClass = variant === "upcoming" ? "fxc-pl-wait" : pillTone === "green" ? "fxc-pl-pos" : pillTone === "red" ? "fxc-pl-neg" : "fxc-pl-wait";
  const levels: { l: string; v: unknown; hit?: boolean; slRow?: boolean }[] = [
    { l: "Entry", v: entry },
    { l: "TP1", v: tp1, hit: s.hit_tp1 },
    { l: "TP2", v: s.tp2, hit: s.hit_tp2 },
    { l: "TP3", v: s.tp3, hit: s.hit_tp3 },
    { l: "Stop Loss", v: sl, hit: s.hit_sl, slRow: true },
  ];

  return (
    <article id={id} aria-label={ariaSummary} style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }} className="ep-signal-card group relative mx-auto w-full max-w-[340px] h-full">
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .ep-signal-card { animation: ep-signal-in .4s cubic-bezier(.22,1,.36,1) backwards; }
        .ep-signal-bar { transition: width .8s cubic-bezier(.22,1,.36,1); }
        @media (prefers-reduced-motion: reduce) { .ep-signal-card { animation: none !important; } .ep-signal-bar { transition: none !important; } }
      `}</style>
      <div
        className={`fxc-inner ${highlighted ? "fxc-hl" : ""} ${variant === "upcoming" ? "fxc-upcoming" : ""} ${variant === "closed" && prog.tone === "green" ? "fxc-closed-win" : ""} ${variant === "closed" && prog.tone === "red" ? "fxc-closed-loss" : ""}`}
      >
        {/* header: coin + pair, centred */}
        <div className="fxc-head">
          <span aria-hidden className="fxc-coin">
            {COIN[symbol.slice(0, 3)] || symbol.slice(0, 3)}
          </span>
          <h3 className="fxc-sym">{symbol}</h3>
          <p className="fxc-name">{NAME[symbol] || "Forex"}</p>
          <p className="fxc-meta">
            Grade <b>{grade}</b> · {s.strategyName || s.strategy || "FXDADY"} · {s.timeframe || "15m"} · {timeAgo(s.created_at)}
          </p>
        </div>

        {/* direction: huge glowing BUY / SELL */}
        <div className="fxc-dirwrap">
          <p className={`fxc-dir ${buy ? "fxc-buy" : "fxc-sell"}`}>{buy ? "BUY" : "SELL"}</p>
          <p className="fxc-side">{buy ? "Long Position" : "Short Position"}</p>
          <p className="fxc-status">{statusLine}</p>
        </div>

        {/* live price */}
        {variant === "active" && !locked && (
          <div className="fxc-price">
            <span className="fxc-price-lab">Live Price</span>
            <span className="fxc-price-val">{liveFmt}</span>
          </div>
        )}

        {/* P/L inset pill (or waiting / final result) */}
        {!locked && variant === "upcoming" ? (
          <div className="fxc-pl fxc-pl-wait">
            <p className="fxc-pl-big">{countdownLabel || queueLabel || "Publishing soon"}</p>
            <p className="fxc-pl-sub">Entry · TP · SL locked in at publish</p>
          </div>
        ) : !locked ? (
          <div className={`fxc-pl ${pillClass}`}>
            <p className="fxc-pl-big">
              {variant === "closed" ? `${rLabel} · ${plUnits}` : plUnits}
            </p>
            <p className="fxc-pl-sub">
              {variant === "closed"
                ? `${prog.unitLabel === "pts" ? "Points" : "Pips"} · Final result`
                : `${prog.unitLabel === "pts" ? "Points" : "Pips"} · ${rLabel} · ${plPctLabel} from entry`}
            </p>
          </div>
        ) : null}

        {/* levels: full info set, nothing cut off */}
        {!locked ? (
          <div className="fxc-levels ep-card-levels">
            {levels.map((row) => (
              <div key={row.l} className={`fxc-row ${row.slRow ? "fxc-row-sl" : ""}`}>
                <span className="fxc-lab">
                  {row.l}
                  {row.hit && !row.slRow ? <span className="fxc-hit">Hit</span> : null}
                  {row.hit && row.slRow ? <span className="fxc-hit fxc-hit-sl">Hit</span> : null}
                </span>
                <span className="fxc-val">{fmt(row.v)}</span>
                <span className={`fxc-pct ${row.slRow ? "fxc-neg" : "fxc-pos"}`}>{row.l === "Entry" ? "+0.00%" : pctDir(row.v)}</span>
                <span className="fxc-r">{row.l === "Entry" ? "—" : rFor(row.v)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="fxc-locked">Entry, SL and TP hidden</p>
        )}

        {/* progress toward TP1 / SL */}
        <div
          className="fxc-prog"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={barPct}
          aria-label={prog.tone === "red" ? `Progress toward stop loss: ${barPct}%` : `Progress toward take profit: ${barPct}%`}
        >
          <div
            className={`ep-signal-bar fxc-prog-fill ${prog.tone === "green" ? "fxc-fill-green" : prog.tone === "red" ? "fxc-fill-red" : ""}`}
            style={{ width: `${barPct}%` }}
          />
        </div>

        {/* footer: live dot + setup score */}
        <div className="fxc-foot ep-card-foot">
          <span className="fxc-live">
            <span aria-hidden className={`fxc-dot ${variant === "upcoming" ? "wait" : variant === "closed" ? "closed" : ""}`} />
            {variant === "active" ? "Live" : variant === "upcoming" ? "Waiting" : "Closed"}
            {variant === "active" ? <span className="fxc-foot-r">{rLabel}</span> : null}
          </span>
          <span className="fxc-score" title="Setup quality score — not a win probability">
            Setup Score <b>{conf !== null ? `${Math.round(conf)}/100` : "—"}</b>
          </span>
        </div>

        {(s.reason || s.note || s.pattern) && !locked && (
          <details className="fxc-why ep-card-why">
            <summary>Why this trade?</summary>
            <p>{s.reason || s.note || s.pattern}</p>
          </details>
        )}
        {footer && <div className="fxc-extra">{footer}</div>}
        <p className="fxc-tiny">
          <span>FXDADY Signals</span>
          <span>Not financial advice</span>
        </p>
      </div>
      <span className="sr-only">{ariaSummary}</span>
    </article>
  );
}

const RoundedSquareSignalCard = memo(RoundedSquareSignalCardInner);
export default RoundedSquareSignalCard;
export { RoundedSquareSignalCard as CircleSignalCard };
