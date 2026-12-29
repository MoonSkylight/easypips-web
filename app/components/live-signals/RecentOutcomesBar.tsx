"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { signalProgress, type CircleSignal } from "../signals/CircleSignalCard";

/**
 * Recent outcomes as ONE horizontal line bar (ticker strip) — never a
 * card grid, never wraps. Summary sits fixed at the start of the bar,
 * then each outcome is a compact pill: pair · direction · result ·
 * R/pips · time. The strip auto-scrolls smoothly, pauses on
 * hover/touch/focus, and can be swiped/scrolled manually. Clicking a
 * pill opens the Results tab filtered to that outcome.
 */

export type OutcomeSummary = {
  wins?: number;
  losses?: number;
  winRate?: number | null;
  totalR?: number | null;
  protectedCount?: number;
  securedR?: number | null;
};

type OutcomeKind = "tp" | "sl" | "protected" | "superseded" | "closed";

type Outcome = {
  key: string;
  symbol: string;
  direction: string;
  kind: OutcomeKind;
  label: string;
  r: number | null;
  units: number | null;
  unitLabel: string;
  timeLabel: string;
  filter: string;
};

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function fmtR(r: number | null): string {
  if (r === null) return "—R";
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(2)}R`;
}
function fmtUnits(u: number | null, label: string): string | null {
  if (u === null) return null;
  const sign = u > 0 ? "+" : u < 0 ? "−" : "";
  return `${sign}${Math.abs(u).toFixed(label === "pts" ? 1 : 0)} ${label}`;
}
function timeLabel(iso?: string | null): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return "";
  const today = new Date().toDateString() === t.toDateString();
  return today
    ? t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : t.toLocaleDateString(undefined, { day: "numeric", month: "short" }) +
        " " +
        t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function keyOf(s: CircleSignal): string {
  return String(s.id || `${s.symbol || s.pair || s.pair_name}-${s.direction || s.type}-${s.entry}-${s.created_at || ""}`);
}

function toOutcome(s: CircleSignal, protectedRow: boolean): Outcome {
  const symbol = String(s.symbol || s.pair || s.pair_name || "—");
  const direction = String(s.direction || s.type || "").toUpperCase().includes("BUY") ? "BUY" : "SELL";
  const outcome = String(s.outcome || s.result || "").toUpperCase();
  const progress = signalProgress(s, null, protectedRow ? "active" : "closed");
  let kind: OutcomeKind;
  let label: string;
  let filter: string;
  if (outcome === "SUPERSEDED") {
    kind = "superseded";
    label = "Superseded";
    filter = "Superseded";
  } else if (protectedRow || s.isProtected) {
    kind = "protected";
    label = s.protectedTarget ? `${s.protectedTarget} protected` : "TP protected";
    filter = "Protected";
  } else if (outcome === "SL" || s.hit_sl) {
    kind = "sl";
    label = "SL hit";
    filter = "Losses";
  } else if (outcome.startsWith("TP") || s.hit_tp1 || s.hit_tp2 || s.hit_tp3) {
    kind = "tp";
    label = outcome.startsWith("TP") ? `${outcome} hit` : "TP hit";
    filter = "Wins";
  } else {
    kind = "closed";
    label = outcome ? `Closed ${outcome}` : "Closed";
    filter = "All";
  }
  return {
    key: keyOf(s),
    symbol,
    direction,
    kind,
    label,
    r: kind === "superseded" ? null : kind === "protected" ? num(s.securedR) ?? progress.rMultiple : progress.rMultiple,
    units: kind === "superseded" ? null : progress.units,
    unitLabel: progress.unitLabel,
    timeLabel: timeLabel(s.closed_at || s.created_at),
    filter,
  };
}

const KIND_STYLE: Record<OutcomeKind, { pill: string; dot: string; text: string }> = {
  tp: {
    pill: "border-emerald-300/40 bg-emerald-400/10 hover:bg-emerald-400/20",
    dot: "bg-emerald-400",
    text: "text-emerald-300",
  },
  protected: {
    pill: "border-yellow-300/45 bg-yellow-400/10 hover:bg-yellow-400/20",
    dot: "bg-yellow-300",
    text: "text-yellow-200",
  },
  sl: {
    pill: "border-rose-300/40 bg-rose-500/10 hover:bg-rose-500/20",
    dot: "bg-rose-400",
    text: "text-rose-300",
  },
  superseded: {
    pill: "border-slate-400/40 bg-slate-400/10 hover:bg-slate-400/20",
    dot: "bg-slate-400",
    text: "text-slate-300",
  },
  closed: {
    pill: "border-white/20 bg-white/[0.06] hover:bg-white/10",
    dot: "bg-slate-400",
    text: "text-slate-300",
  },
};

export default function RecentOutcomesBar({
  closed,
  protectedSignals,
  summary,
  loading = false,
}: {
  closed: CircleSignal[];
  protectedSignals: CircleSignal[];
  summary?: OutcomeSummary | null;
  loading?: boolean;
}) {
  const outcomes = useMemo<Outcome[]>(() => {
    const byKey = new Map<string, { s: CircleSignal; protectedRow: boolean }>();
    protectedSignals.forEach((s) => byKey.set(keyOf(s), { s, protectedRow: true }));
    // Closed wins over protected for the same signal (richest lifecycle).
    closed.forEach((s) => byKey.set(keyOf(s), { s, protectedRow: false }));
    return [...byKey.values()]
      .sort(
        (a, b) =>
          new Date(b.s.closed_at || b.s.created_at || 0).getTime() -
          new Date(a.s.closed_at || a.s.created_at || 0).getTime()
      )
      .map(({ s, protectedRow }) => toOutcome(s, protectedRow));
  }, [closed, protectedSignals]);

  const wins = summary?.wins ?? outcomes.filter((o) => o.kind === "tp").length;
  const losses = summary?.losses ?? outcomes.filter((o) => o.kind === "sl").length;
  const totalR =
    summary?.totalR ??
    (outcomes.some((o) => o.kind !== "protected" && o.r !== null)
      ? outcomes.filter((o) => o.kind !== "protected" && o.kind !== "superseded").reduce((acc, o) => acc + (o.r ?? 0), 0)
      : null);
  const protectedCount = summary?.protectedCount ?? outcomes.filter((o) => o.kind === "protected").length;
  const securedR = summary?.securedR ?? null;

  /* Smooth auto-scroll of the one-line strip; pauses on hover, touch,
     focus or reduced-motion. Content is duplicated for a seamless loop
     only when it actually overflows. */
  const stripRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  useEffect(() => {
    const el = stripRef.current;
    if (!el || outcomes.length === 0) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (!pausedRef.current && el.scrollWidth > el.clientWidth + 4) {
        el.scrollLeft += dt * 0.035; // ~35px/s, gentle ticker pace
        const half = el.scrollWidth / 2;
        if (el.scrollLeft >= half) el.scrollLeft -= half;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [outcomes.length]);

  const openResults = (o: Outcome) => {
    try {
      sessionStorage.setItem(
        "ep-results-filter",
        JSON.stringify({ filter: o.filter, search: o.symbol })
      );
    } catch {
      /* storage optional */
    }
    window.dispatchEvent(
      new CustomEvent("ep:results-filter", { detail: { filter: o.filter, search: o.symbol } })
    );
  };

  const pill = (o: Outcome, duplicate: boolean) => {
    const style = KIND_STYLE[o.kind];
    const units = fmtUnits(o.units, o.unitLabel);
    return (
      <Link
        key={`${duplicate ? "dup-" : ""}${o.key}`}
        href="/#results"
        aria-hidden={duplicate || undefined}
        tabIndex={duplicate ? -1 : undefined}
        onClick={() => openResults(o)}
        title={`See ${o.symbol} in Results & General`}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-black tabular-nums text-white transition focus-visible:outline-2 focus-visible:outline-yellow-300 ${style.pill}`}
      >
        <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
        {o.symbol}
        <span className={o.direction === "BUY" ? "text-emerald-300" : "text-rose-300"}>{o.direction}</span>
        <span className={style.text}>{o.label}</span>
        {o.kind !== "superseded" && <span className="tabular-nums">{fmtR(o.r)}</span>}
        {units && <span className="tabular-nums text-slate-300">· {units}</span>}
        {o.timeLabel && <span className="font-bold text-slate-400">· {o.timeLabel}</span>}
      </Link>
    );
  };

  return (
    <section
      aria-label="Recent outcomes"
      className="ep-bar-shell flex h-12 items-center gap-3 overflow-hidden py-1.5 pl-4 pr-1.5"
    >
      {/* Summary fixed at the start of the bar */}
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-white">
          🏁 <span className="hidden sm:inline">Recent outcomes</span>
          <span className="sm:hidden">Outcomes</span>
        </h3>
        <span className="hidden text-xs font-bold text-slate-300 md:inline" aria-live="polite">
          Closed {wins}W/{losses}L
          {totalR !== null && (
            <span className={totalR < 0 ? "text-rose-300" : "text-emerald-300"}> · {fmtR(totalR)}</span>
          )}
          {protectedCount > 0 && (
            <span className="text-yellow-200">
              {" "}· Protected {protectedCount}
              {securedR !== null ? ` ${fmtR(securedR)}` : ""}
            </span>
          )}
        </span>
        <span aria-hidden className="h-5 w-px bg-white/15" />
      </div>

      {/* One-line strip: never wraps */}
      <div
        ref={stripRef}
        className="ep-no-scrollbar ep-fade-x min-w-0 flex-1 overflow-x-auto"
        onPointerEnter={() => { pausedRef.current = true; }}
        onPointerLeave={() => { pausedRef.current = false; }}
        onPointerDown={() => { pausedRef.current = true; }}
        onPointerUp={() => { pausedRef.current = false; }}
        onFocus={() => { pausedRef.current = true; }}
        onBlur={() => { pausedRef.current = false; }}
        onTouchStart={() => { pausedRef.current = true; }}
        onTouchEnd={() => { pausedRef.current = false; }}
      >
        {loading && outcomes.length === 0 ? (
          <span className="ep-skeleton block h-8 w-56 rounded-full" aria-label="Loading recent outcomes" />
        ) : outcomes.length === 0 ? (
          <p className="whitespace-nowrap text-xs font-bold text-slate-400">
            No closed signals yet — wins and stopped-out losses will appear here automatically.
          </p>
        ) : (
          <div className="flex w-max flex-nowrap items-center gap-2 pr-2">
            {outcomes.map((o) => pill(o, false))}
            {outcomes.length > 2 && outcomes.map((o) => pill(o, true))}
          </div>
        )}
      </div>
    </section>
  );
}
