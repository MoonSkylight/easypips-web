"use client";

import { useMemo, useState } from "react";
import {
  signalGrade,
  signalProgress,
  type CircleSignal,
} from "./CircleSignalCard";

/**
 * Active signals rolling bar — one-line luxury marquee of every live
 * signal: pair, direction, entry, live pips/R and grade.
 *
 * - Seamless loop: the track holds two identical groups and animates
 *   translateX(-50%); few signals are repeated inside each group so the
 *   bar is always full. The second group is aria-hidden / unfocusable.
 * - Pauses on hover, keyboard focus (CSS :focus-within) and touch.
 * - Clicking a pill calls onSelect (scroll to / highlight its card) or,
 *   without a handler, follows href.
 * - prefers-reduced-motion: no marquee — the bar becomes a manually
 *   scrollable strip (see .ep-rolling in globals.css).
 * - Honest empty / loading states: never invents a signal.
 */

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
export function rollingSignalKey(s: CircleSignal): string {
  return String(
    s.id || `${s.symbol || s.pair || s.pair_name}-${s.direction || s.type}-${s.entry ?? s.entry_price}-${s.created_at || ""}`
  );
}
function isActive(s: CircleSignal): boolean {
  const status = String(s.status || "").toUpperCase();
  const outcome = String(s.outcome || s.result || "").toUpperCase();
  return (
    !["CLOSED", "UPCOMING", "SUPERSEDED"].includes(status) &&
    outcome !== "SUPERSEDED"
  );
}

export default function ActiveSignalsRollingBar({
  signals,
  prices,
  loading = false,
  onSelect,
  href = "/?tab=signals",
  className = "",
}: {
  signals: CircleSignal[];
  prices?: Record<string, string | number | null | undefined>;
  loading?: boolean;
  onSelect?: (s: CircleSignal) => void;
  href?: string;
  className?: string;
}) {
  const [touchPaused, setTouchPaused] = useState(false);
  const active = useMemo(() => signals.filter(isActive), [signals]);
  // Repeat inside each half so the loop is full even with 1–2 signals.
  const repeats = active.length ? Math.max(1, Math.ceil(6 / active.length)) : 1;
  const group = useMemo(
    () => Array.from({ length: repeats }, () => active).flat(),
    [active, repeats]
  );
  const duration = Math.max(20, group.length * 5.5);

  const pill = (s: CircleSignal, duplicate: boolean, i: number) => {
    const symbol = String(s.symbol || s.pair || s.pair_name || "Signal");
    const buy = String(s.direction || s.type || "").toUpperCase().includes("BUY");
    const prog = signalProgress(s, num(prices?.[symbol]), "active");
    const positive = (prog.units ?? prog.rMultiple ?? 0) >= 0;
    const liveLabel =
      prog.units === null && prog.rMultiple === null
        ? prog.headline
        : `${positive ? "▲ +" : "▼ −"}${prog.units !== null ? `${Math.abs(prog.units).toFixed(1)} ${prog.unitLabel}` : ""}${
            prog.rMultiple !== null
              ? ` · ${prog.rMultiple >= 0 ? "+" : "−"}${Math.abs(prog.rMultiple).toFixed(2)}R`
              : ""
          }`;
    const inner = (
      <>
        <span aria-hidden className="ep-live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
        <span className="font-black tracking-wide text-white">{symbol}</span>
        <span className={`font-black ${buy ? "text-emerald-300" : "text-rose-300"}`}>
          {buy ? "▲ BUY" : "▼ SELL"}
        </span>
        <span className="text-neutral-400">
          Entry <span className="font-black tabular-nums text-neutral-100">{fmt(s.entry ?? s.entry_price)}</span>
        </span>
        <span
          className={`font-black tabular-nums ${
            prog.units === null && prog.rMultiple === null
              ? "text-neutral-400"
              : positive
                ? "text-emerald-300"
                : "text-rose-300"
          }`}
        >
          {liveLabel}
        </span>
        <span className="ep-gold-badge px-2 py-0.5 text-[10px] uppercase tracking-widest">
          Grade {signalGrade(s)}
        </span>
      </>
    );
    const cls =
      "ep-rolling-pill mx-1.5 inline-flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full border border-yellow-300/25 bg-gradient-to-b from-white/[0.06] to-black/70 px-4 py-2 text-[13px] shadow-[inset_0_1px_0_rgba(253,230,138,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300";
    const label = `${symbol} ${buy ? "BUY" : "SELL"}, entry ${fmt(s.entry ?? s.entry_price)}, ${liveLabel}, grade ${signalGrade(s)}. View signal card.`;
    return onSelect ? (
      <button
        key={`${rollingSignalKey(s)}-${i}`}
        type="button"
        tabIndex={duplicate ? -1 : undefined}
        aria-hidden={duplicate || undefined}
        aria-label={duplicate ? undefined : label}
        onClick={() => onSelect(s)}
        className={cls}
      >
        {inner}
      </button>
    ) : (
      <a
        key={`${rollingSignalKey(s)}-${i}`}
        href={href}
        tabIndex={duplicate ? -1 : undefined}
        aria-hidden={duplicate || undefined}
        aria-label={duplicate ? undefined : label}
        className={cls}
      >
        {inner}
      </a>
    );
  };

  return (
    <section
      aria-label="Active signals rolling bar"
      data-paused={touchPaused || undefined}
      onTouchStart={() => setTouchPaused(true)}
      onTouchEnd={() => setTouchPaused(false)}
      onTouchCancel={() => setTouchPaused(false)}
      className={`ep-rolling flex items-stretch rounded-full ${className}`}
    >
      <div className="relative z-[4] flex shrink-0 items-center gap-2 border-r border-yellow-300/25 bg-black/80 py-2 pl-4 pr-3 sm:pl-5">
        <span aria-hidden className="ep-live-dot h-2 w-2 rounded-full bg-emerald-400" />
        <span className="ep-gold-foil-text text-[11px] font-black uppercase tracking-[0.22em]">
          Active
        </span>
        <span className="hidden text-[11px] font-black tabular-nums text-neutral-400 sm:inline">
          {loading && !active.length ? "…" : active.length}
        </span>
      </div>

      {active.length === 0 ? (
        <p className="flex min-h-12 flex-1 items-center px-4 py-2 text-[13px] font-bold text-neutral-300" aria-live="polite">
          {loading
            ? "Connecting to the live signal desk…"
            : "No active signals right now — the scanner publishes only when a setup passes every check. New signals will roll here automatically."}
        </p>
      ) : (
        <div className="ep-rolling-viewport min-w-0 flex-1">
          <div
            className="ep-rolling-track items-center py-1.5"
            style={{ animationDuration: `${duration}s` }}
          >
            <div className="flex shrink-0 items-center">
              {group.map((s, i) => pill(s, i >= active.length, i))}
            </div>
            <div className="flex shrink-0 items-center" aria-hidden="true">
              {group.map((s, i) => pill(s, true, group.length + i))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
