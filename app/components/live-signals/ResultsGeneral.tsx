"use client";

import { useEffect, useMemo, useState } from "react";
import { signalProgress, type CircleSignal } from "../signals/CircleSignalCard";

/**
 * Results & General — professional results area below the live rounded-square
 * signals. Every signal (active, upcoming, TP-protected, closed) is
 * reflected here so traders can see the full record at a glance:
 * summary stats, breakdowns, cumulative-R curve, win/loss donut and a
 * filterable table of ALL signals.
 *
 * Everything is computed from the real API rows passed in. When there
 * are no closed signals yet, win rate / R stats show "—" honestly
 * instead of invented numbers. Protected (TP hit, still running)
 * signals are never counted as closed wins.
 */

export type ResultSignal = CircleSignal & {
  published_at?: string;
};

type Category = "active" | "upcoming" | "protected" | "closed";

type Row = {
  s: ResultSignal;
  key: string;
  category: Category;
  symbol: string;
  buy: boolean;
  isGold: boolean;
  outcomeKind: "win" | "loss" | "breakeven" | "superseded" | null;
  r: number | null;
  openedMs: number;
  closedMs: number;
};

const FILTERS = ["All", "Wins", "Losses", "Active", "Protected", "Superseded", "Gold", "Forex"] as const;
type ResultFilter = (typeof FILTERS)[number];
const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "bestR", label: "Best R" },
  { id: "worstR", label: "Worst R" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function fmtPrice(v: unknown): string {
  const x = num(v);
  if (x === null) return "—";
  return Math.abs(x) >= 100 ? x.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(v);
}
function fmtR(r: number | null): string {
  if (r === null) return "—";
  return `${r > 0 ? "+" : ""}${r.toFixed(2)}R`;
}
function gradeOf(s: ResultSignal): string {
  if (s.grade) return s.grade;
  const c = num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score);
  if (c === null) return "—";
  return c >= 92 ? "A" : c >= 88 ? "B" : c >= 80 ? "C" : "D";
}
function localDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return "—";
  return t.toLocaleString(undefined, {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}
function sessionOf(iso?: string | null): string {
  if (!iso) return "Unknown";
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return "Unknown";
  const h = t.getUTCHours();
  return h < 8 ? "Asia" : h < 13 ? "London" : "New York";
}
function keyOf(s: ResultSignal): string {
  return String(s.id || `${s.symbol || s.pair_name}-${s.direction}-${s.entry}-${s.created_at || ""}`);
}

function classify(s: ResultSignal, hint: Category): Category {
  const status = String(s.status || "").toUpperCase();
  if (hint === "closed" || status === "CLOSED") return "closed";
  if (s.isProtected || hint === "protected") return "protected";
  if (hint === "upcoming" || status === "UPCOMING") return "upcoming";
  return "active";
}

function outcomeKindOf(s: ResultSignal, category: Category): Row["outcomeKind"] {
  if (category !== "closed") return null;
  if (String(s.outcome || s.result || "").toUpperCase() === "SUPERSEDED") return "superseded";
  const r = num(s.rMultiple);
  if (r !== null) return r > 0 ? "win" : r < 0 ? "loss" : "breakeven";
  const outcome = String(s.outcome || s.result || "").toUpperCase();
  if (outcome === "SL" || s.hit_sl) return "loss";
  if (outcome.startsWith("TP") || s.hit_tp1 || s.hit_tp2 || s.hit_tp3) return "win";
  return "breakeven";
}

export default function ResultsGeneral({
  active,
  upcoming,
  closed,
  protectedSignals,
  prices,
  loading,
}: {
  active: ResultSignal[];
  upcoming: ResultSignal[];
  closed: ResultSignal[];
  protectedSignals: ResultSignal[];
  prices: Record<string, string | number | null | undefined>;
  loading?: boolean;
}) {
  const [filter, setFilter] = useState<ResultFilter>("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortId>("newest");

  /* Recent-outcomes bar pills open this tab pre-filtered: the click
     stores {filter, search} in sessionStorage (panel may mount after
     the click) and fires an event for already-mounted instances. */
  useEffect(() => {
    const apply = (detail: { filter?: string; search?: string } | null) => {
      if (!detail) return;
      if (detail.filter && (FILTERS as readonly string[]).includes(detail.filter)) {
        setFilter(detail.filter as ResultFilter);
      }
      if (typeof detail.search === "string") setSearch(detail.search);
    };
    try {
      const saved = sessionStorage.getItem("ep-results-filter");
      if (saved) {
        apply(JSON.parse(saved) as { filter?: string; search?: string });
        sessionStorage.removeItem("ep-results-filter");
      }
    } catch {
      /* storage optional */
    }
    const onEvent = (e: Event) =>
      apply((e as CustomEvent<{ filter?: string; search?: string }>).detail);
    window.addEventListener("ep:results-filter", onEvent);
    return () => window.removeEventListener("ep:results-filter", onEvent);
  }, []);

  const rows = useMemo<Row[]>(() => {
    const byKey = new Map<string, Row>();
    const add = (list: ResultSignal[], hint: Category) => {
      list.forEach((s) => {
        const key = keyOf(s);
        const category = classify(s, hint);
        const existing = byKey.get(key);
        // Richest lifecycle wins: closed > protected > active > upcoming.
        const rank: Record<Category, number> = { upcoming: 0, active: 1, protected: 2, closed: 3 };
        if (existing && rank[existing.category] >= rank[category]) return;
        const symbol = String(s.symbol || s.pair || s.pair_name || "—");
        byKey.set(key, {
          s,
          key,
          category,
          symbol,
          buy: String(s.direction || s.type || "").toUpperCase().includes("BUY"),
          isGold: symbol.includes("XAU"),
          outcomeKind: outcomeKindOf(s, category),
          r: category === "closed" ? num(s.rMultiple) : null,
          openedMs: new Date(s.published_at || s.created_at || 0).getTime() || 0,
          closedMs: new Date(s.closed_at || 0).getTime() || 0,
        });
      });
    };
    add(upcoming, "upcoming");
    add(active, "active");
    add(protectedSignals, "protected");
    add(closed, "closed");
    return [...byKey.values()];
  }, [active, upcoming, closed, protectedSignals]);

  const stats = useMemo(() => {
    const supersededRows = rows.filter((r) => r.outcomeKind === "superseded");
    const closedRows = rows.filter((r) => r.category === "closed" && r.outcomeKind !== "superseded");
    const wins = closedRows.filter((r) => r.outcomeKind === "win").length;
    const losses = closedRows.filter((r) => r.outcomeKind === "loss").length;
    const breakeven = closedRows.filter((r) => r.outcomeKind === "breakeven").length;
    const decided = wins + losses;
    const rValues = closedRows.map((r) => r.r).filter((r): r is number => r !== null);
    const totalR = rValues.length ? rValues.reduce((a, b) => a + b, 0) : null;
    const protectedRows = rows.filter((r) => r.category === "protected");
    const secured = protectedRows.map((r) => num(r.s.securedR)).filter((r): r is number => r !== null);
    const best = closedRows.reduce<Row | null>((acc, r) => (r.r !== null && (acc === null || r.r > (acc.r ?? -Infinity)) ? r : acc), null);
    const worst = closedRows.reduce<Row | null>((acc, r) => (r.r !== null && (acc === null || r.r < (acc.r ?? Infinity)) ? r : acc), null);
    return {
      total: rows.length,
      active: rows.filter((r) => r.category === "active").length,
      upcoming: rows.filter((r) => r.category === "upcoming").length,
      closed: closedRows.length,
      superseded: supersededRows.length,
      wins, losses, breakeven,
      winRate: decided > 0 ? Math.round((wins / decided) * 1000) / 10 : null,
      totalR,
      avgR: totalR !== null && rValues.length ? totalR / rValues.length : null,
      protectedCount: protectedRows.length,
      securedR: secured.length ? secured.reduce((a, b) => a + b, 0) : null,
      best, worst,
      closedRows,
    };
  }, [rows]);

  const breakdowns = useMemo(() => {
    const build = (label: (r: Row) => string) => {
      const map = new Map<string, { name: string; total: number; wins: number; losses: number; r: number; hasR: boolean }>();
      rows.forEach((row) => {
        const name = label(row);
        const entry = map.get(name) ?? { name, total: 0, wins: 0, losses: 0, r: 0, hasR: false };
        entry.total += 1;
        if (row.outcomeKind === "win") entry.wins += 1;
        if (row.outcomeKind === "loss") entry.losses += 1;
        if (row.r !== null) { entry.r += row.r; entry.hasR = true; }
        map.set(name, entry);
      });
      return [...map.values()].sort((a, b) => b.total - a.total);
    };
    return {
      pair: build((r) => r.symbol).slice(0, 6),
      strategy: build((r) => String(r.s.strategyName || r.s.strategy || "Strategy")),
      direction: build((r) => (r.buy ? "BUY" : "SELL")),
      session: build((r) => sessionOf(r.s.published_at || r.s.created_at)),
    };
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toUpperCase();
    const filtered = rows.filter((r) => {
      if (q && !r.symbol.toUpperCase().includes(q)) return false;
      switch (filter) {
        case "Wins": return r.outcomeKind === "win";
        case "Losses": return r.outcomeKind === "loss";
        case "Active": return r.category === "active" || r.category === "upcoming";
        case "Protected": return r.category === "protected";
        case "Superseded": return r.outcomeKind === "superseded";
        case "Gold": return r.isGold;
        case "Forex": return !r.isGold && !r.symbol.includes("BTC");
        default: return true;
      }
    });
    const byNewest = (a: Row, b: Row) => Math.max(b.closedMs, b.openedMs) - Math.max(a.closedMs, a.openedMs);
    return [...filtered].sort((a, b) => {
      if (sort === "oldest") return -byNewest(a, b);
      if (sort === "bestR") return (b.r ?? -Infinity) - (a.r ?? -Infinity) || byNewest(a, b);
      if (sort === "worstR") return (a.r ?? Infinity) - (b.r ?? Infinity) || byNewest(a, b);
      return byNewest(a, b);
    });
  }, [rows, filter, search, sort]);

  const statCards: { label: string; value: string; sub: string; tone: string }[] = [
    { label: "Total signals", value: String(stats.total), sub: "every signal on record", tone: "text-white" },
    { label: "Active now", value: String(stats.active), sub: stats.upcoming ? `+ ${stats.upcoming} publishing soon` : "running live", tone: "text-yellow-200" },
    { label: "Closed", value: String(stats.closed), sub: `${stats.wins}W · ${stats.losses}L · ${stats.breakeven} BE${stats.superseded ? ` · ${stats.superseded} superseded` : ""}`, tone: "text-white" },
    { label: "Win rate", value: stats.winRate === null ? "—" : `${stats.winRate}%`, sub: stats.winRate === null ? "no decided trades yet" : "closed wins ÷ decided", tone: "text-emerald-300" },
    { label: "Total R", value: fmtR(stats.totalR), sub: stats.totalR === null ? "awaiting first close" : "closed signals only", tone: stats.totalR !== null && stats.totalR < 0 ? "text-rose-300" : "text-emerald-300" },
    { label: "Average R", value: fmtR(stats.avgR), sub: "per closed signal", tone: stats.avgR !== null && stats.avgR < 0 ? "text-rose-300" : "text-emerald-300" },
    { label: "TP protected", value: String(stats.protectedCount), sub: stats.securedR !== null ? `+${stats.securedR.toFixed(2)}R secured, still running` : "TP hit, still running", tone: "text-emerald-300" },
    { label: "Best / Worst", value: stats.best && stats.worst ? `${fmtR(stats.best.r)} / ${fmtR(stats.worst.r)}` : "—", sub: stats.best && stats.worst ? `${stats.best.symbol} · ${stats.worst.symbol}` : "no closed signals yet", tone: "text-white" },
  ];

  return (
    <section
      id="results-general"
      aria-label="Results and general signal record"
      className="ep-luxury-panel relative scroll-mt-24 overflow-hidden rounded-3xl p-5 sm:p-7"
    >
      <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-yellow-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" />

      <div className="relative">
        <p className="text-[11px] font-black uppercase tracking-[0.24em] text-yellow-300">
          Results &amp; General
        </p>
        <h3 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
          Every signal.{" "}
          <span className="bg-gradient-to-r from-yellow-200 via-yellow-400 to-emerald-300 bg-clip-text text-transparent">
            Every result.
          </span>
        </h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
          The full EasyPips record below the live signals — active, publishing soon,
          TP-protected and closed, wins and losses alike. Nothing hidden, nothing invented.
        </p>

        {/* Summary stat cards */}
        <div className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-live="polite">
          {statCards.map((card) => (
            <div key={card.label} className="ep-luxury-panel rounded-2xl px-4 py-3.5 transition hover:border-yellow-300/60">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{card.label}</p>
              <p className={`mt-1 text-2xl font-black tabular-nums ${card.tone}`}>{loading ? "…" : card.value}</p>
              <p className="mt-0.5 text-[11px] font-bold text-slate-400">{card.sub}</p>
            </div>
          ))}
        </div>

        {/* Curve + donut + breakdowns */}
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          <div className="ep-luxury-panel rounded-2xl p-4 lg:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">Cumulative R curve</h4>
              <span className="text-xs font-black tabular-nums text-slate-300">
                {stats.totalR === null ? "No closed signals yet" : `${fmtR(stats.totalR)} across ${stats.closed} closed`}
              </span>
            </div>
            <RCurve closedRows={stats.closedRows} />
          </div>
          <div className="ep-luxury-panel rounded-2xl p-4">
            <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">Win / Loss</h4>
            <WinLossDonut wins={stats.wins} losses={stats.losses} breakeven={stats.breakeven} winRate={stats.winRate} />
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Breakdown title="By pair" items={breakdowns.pair} />
          <Breakdown title="By strategy" items={breakdowns.strategy} />
          <Breakdown title="By direction" items={breakdowns.direction} />
          <Breakdown title="By session" items={breakdowns.session} />
        </div>

        {/* Filters / search / sort */}
        <div className="ep-tabbar ep-no-scrollbar mt-6 overflow-x-auto" role="tablist" aria-label="Result filters">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className="ep-tab min-w-[5.5rem] focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              {f}
            </button>
          ))}
          <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2 pl-2">
            <label className="sr-only" htmlFor="results-search">Search pair</label>
            <input
              id="results-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pair…"
              className="h-11 w-36 rounded-xl border border-neutral-300/25 bg-[#0a0a0a]/80 px-3 text-sm font-bold text-white placeholder:text-slate-500 focus:border-yellow-300/60 focus:outline-none"
            />
            <label className="sr-only" htmlFor="results-sort">Sort results</label>
            <select
              id="results-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortId)}
              className="h-11 rounded-xl border border-neutral-300/25 bg-[#0a0a0a]/80 px-3 text-sm font-bold text-white focus:border-yellow-300/60 focus:outline-none"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* All-signals table */}
        <div className="ep-luxury-panel ep-panel-scroll mt-3 overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[860px] text-left text-sm">
            <caption className="sr-only">All EasyPips signals and their results</caption>
            <thead>
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-[0.14em] text-slate-400">
                <th scope="col" className="px-4 py-3.5 font-black">Signal</th>
                <th scope="col" className="px-4 py-3.5 font-black">Entry / SL / TP1</th>
                <th scope="col" className="px-4 py-3.5 font-black">Result</th>
                <th scope="col" className="px-4 py-3.5 font-black">Pips / R</th>
                <th scope="col" className="px-4 py-3.5 font-black" title="Setup Score is setup quality out of 100 — not a win probability.">Grade · Setup Score · Strategy</th>
                <th scope="col" className="px-4 py-3.5 font-black">Opened → Closed</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <ResultRow key={row.key} row={row} livePrice={num(prices[row.symbol])} />
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center">
                    <p className="font-black text-white">
                      {loading ? "Loading the record…" : rows.length === 0 ? "No signals on record yet" : "No signals match this filter"}
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
                      {rows.length === 0 && !loading
                        ? "When the scanner publishes a setup it will appear here automatically — and stay here when it closes, win or lose."
                        : "Try a different filter or pair search."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-xs leading-5 text-slate-500">
          R = result measured against the signal&apos;s own stop-loss distance (1R = full stop).
          TP-protected signals show secured R separately and are never counted as closed wins.
          Superseded signals were replaced by a newer call on the same pair and are excluded from win/loss/R.
          Past results do not guarantee future performance. Times shown in your local timezone.
        </p>
      </div>
    </section>
  );
}

function ResultRow({ row, livePrice }: { row: Row; livePrice: number | null }) {
  const { s, category } = row;
  const progress = signalProgress(
    s,
    livePrice,
    category === "closed" ? "closed" : category === "upcoming" ? "upcoming" : "active"
  );
  const ringColor =
    progress.tone === "green" ? "#34d399" : progress.tone === "red" ? "#fb7185" : progress.tone === "gold" ? "#facc15" : "#64748b";
  const resultLabel =
    row.outcomeKind === "superseded"
      ? "↪ Superseded"
      : category === "closed"
      ? row.outcomeKind === "win"
        ? `🏆 ${String(s.outcome || s.result || "TP hit")}`
        : row.outcomeKind === "loss"
          ? "🛑 Stopped out (SL)"
          : "➖ Breakeven"
      : category === "protected"
        ? `🛡️ ${s.protectedLabel || "TP hit — protected, still running"}`
        : category === "upcoming"
          ? "⏳ Publishing soon"
          : "● Running live";
  const resultTone =
    row.outcomeKind === "superseded"
      ? "border-slate-400/40 bg-slate-400/10 text-slate-300"
      : row.outcomeKind === "win" || category === "protected"
      ? "border-emerald-300/40 bg-emerald-400/10 text-emerald-200"
      : row.outcomeKind === "loss"
        ? "border-rose-300/40 bg-rose-400/10 text-rose-200"
        : category === "upcoming"
          ? "border-yellow-300/40 bg-yellow-400/10 text-yellow-200"
          : "border-white/15 bg-white/[0.06] text-slate-200";
  const unitsLabel =
    progress.units === null
      ? "—"
      : `${progress.units > 0 ? "+" : ""}${progress.units.toFixed(1)} ${progress.unitLabel}`;
  const rLabel =
    category === "protected" && num(s.securedR) !== null
      ? `+${Number(s.securedR).toFixed(2)}R secured`
      : fmtR(category === "closed" ? row.r : progress.rMultiple);

  return (
    <tr className="border-b border-yellow-300/[0.08] transition last:border-0 hover:bg-yellow-400/[0.045]">
      <td className="px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span className="relative inline-flex h-10 w-10 shrink-0" aria-hidden>
            <svg viewBox="0 0 36 36" className="h-10 w-10" aria-hidden>
              <rect x="3" y="3" width="30" height="30" rx="9" fill="rgba(0,0,0,0.55)" stroke="rgba(250,204,21,0.35)" strokeWidth="3.5" />
              <rect
                x="3" y="3" width="30" height="30" rx="9" fill="none"
                stroke={ringColor} strokeWidth="3.5" strokeLinecap="round"
                pathLength={100}
                strokeDasharray={category === "upcoming" ? "4 5" : 100}
                strokeDashoffset={category === "upcoming" ? 0 : 100 * (1 - Math.min(1, Math.max(0, progress.fraction)))}
                className="transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none"
              />
            </svg>
            <span className={`absolute inset-0 flex items-center justify-center text-[10px] font-black ${row.buy ? "text-emerald-300" : "text-rose-300"}`}>
              {row.buy ? "▲" : "▼"}
            </span>
          </span>
          <span>
            <span className="block font-black text-white">{row.symbol}</span>
            <span className={`block text-xs font-black ${row.buy ? "text-emerald-300" : "text-rose-300"}`}>
              {row.buy ? "BUY" : "SELL"}
              <span className="ml-1.5 font-bold text-slate-400">{s.timeframe || "15m"}</span>
            </span>
          </span>
        </div>
      </td>
      <td className="px-4 py-3.5 tabular-nums text-slate-300">
        <span className="font-black text-white">{fmtPrice(s.entry ?? s.entry_price)}</span>
        <span className="block text-xs">
          <span className="text-rose-300">SL {fmtPrice(s.sl ?? s.stop_loss)}</span>
          {" · "}
          <span className="text-emerald-300">TP1 {fmtPrice(s.tp1 ?? s.take_profit)}</span>
          {num(s.tp2) !== null ? <span className="text-slate-400"> · TP2 {fmtPrice(s.tp2)}</span> : null}
          {num(s.tp3) !== null ? <span className="text-slate-400"> · TP3 {fmtPrice(s.tp3)}</span> : null}
        </span>
      </td>
      <td className="px-4 py-3.5">
        <span className={`inline-block rounded-full border px-3 py-1 text-xs font-black ${resultTone}`}>{resultLabel}</span>
      </td>
      <td className="px-4 py-3.5 tabular-nums">
        <span className={`block font-black ${progress.tone === "green" ? "text-emerald-300" : progress.tone === "red" ? "text-rose-300" : "text-slate-200"}`}>
          {category === "upcoming" || row.outcomeKind === "superseded" ? "—" : unitsLabel}
        </span>
        <span className="block text-xs font-bold text-slate-400">{category === "upcoming" ? "awaiting publish" : row.outcomeKind === "superseded" ? "replaced by newer call" : rLabel}</span>
      </td>
      <td className="px-4 py-3.5">
        <span
          className="ep-gold-badge px-2.5 py-0.5 text-xs uppercase tracking-wider"
          title="Setup Score is setup quality out of 100 — not a win probability. Grade is based on this score."
        >
          Grade {gradeOf(s)}{num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score) !== null ? ` · Setup Score ${num(s.setupScore ?? s.confidenceScore ?? s.confidence ?? s.score)}/100` : ""}
        </span>
        <span className="mt-1 block text-xs font-bold text-slate-400">
          {String(s.strategyName || s.strategy || "Strategy")}
        </span>
      </td>
      <td className="px-4 py-3.5 text-xs font-bold tabular-nums text-slate-400">
        {localDateTime(s.published_at || s.created_at)}
        <span className="block">
          {category === "closed" ? `→ ${localDateTime(s.closed_at)}` : category === "upcoming" ? `→ publishes ${localDateTime(s.scheduled_publish_time)}` : "→ still open"}
        </span>
      </td>
    </tr>
  );
}

function RCurve({ closedRows }: { closedRows: Row[] }) {
  const points = useMemo(() => {
    const sorted = [...closedRows]
      .filter((r) => r.r !== null)
      .sort((a, b) => (a.closedMs || a.openedMs) - (b.closedMs || b.openedMs));
    return sorted.reduce<{ cumulative: number; symbol: string }[]>((acc, r) => {
      const prev = acc.length ? acc[acc.length - 1].cumulative : 0;
      acc.push({ cumulative: prev + (r.r ?? 0), symbol: r.symbol });
      return acc;
    }, []);
  }, [closedRows]);

  if (points.length === 0) {
    return (
      <div className="mt-3 flex h-36 items-center justify-center rounded-xl border border-dashed border-white/15 px-6 text-center">
        <p className="max-w-sm text-sm leading-6 text-slate-400">
          The R curve starts with the first closed signal. We would rather show an
          empty chart than a fabricated equity curve.
        </p>
      </div>
    );
  }

  const W = 640;
  const H = 160;
  const PAD = 18;
  const values = [0, ...points.map((p) => p.cumulative)];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i / Math.max(1, values.length - 1)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const line = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`;
  const finalR = values[values.length - 1];
  const stroke = finalR >= 0 ? "#34d399" : "#fb7185";

  return (
    <figure className="mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-36 w-full"
        role="img"
        aria-label={`Cumulative R curve ending at ${fmtR(finalR)} over ${points.length} closed signals`}
      >
        <defs>
          <linearGradient id="ep-r-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.35" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
        <path d={area} fill="url(#ep-r-area)" />
        <path d={line} fill="none" stroke={stroke} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {values.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 5 : 3.5} fill="#111111" stroke={stroke} strokeWidth="2.5" />
        ))}
        <text x={PAD} y={14} fill="#94a3b8" fontSize="12" fontWeight="800">{fmtR(max)}</text>
        <text x={PAD} y={H - 4} fill="#94a3b8" fontSize="12" fontWeight="800">{fmtR(min)}</text>
        <text x={W - PAD} y={14} textAnchor="end" fill={stroke} fontSize="14" fontWeight="900">{fmtR(finalR)}</text>
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] font-bold text-slate-500">
        <span>First close</span>
        <span>{points.length} closed signal{points.length === 1 ? "" : "s"} · dashed line = breakeven</span>
        <span>Latest</span>
      </figcaption>
    </figure>
  );
}

function WinLossDonut({
  wins, losses, breakeven, winRate,
}: {
  wins: number; losses: number; breakeven: number; winRate: number | null;
}) {
  const total = wins + losses + breakeven;
  const R = 52;
  const C = 2 * Math.PI * R;
  const segments = [
    { label: "Wins", value: wins, color: "#34d399" },
    { label: "Losses", value: losses, color: "#fb7185" },
    { label: "Breakeven", value: breakeven, color: "#facc15" },
  ];
  let offset = 0;
  return (
    <div className="mt-3 flex items-center gap-4">
      <span className="relative inline-flex shrink-0">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" role="img"
          aria-label={total ? `${wins} wins, ${losses} losses, ${breakeven} breakeven` : "No closed signals yet"}>
          <circle cx="64" cy="64" r={R} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="14" />
          {total > 0 && segments.map((seg) => {
            const fraction = seg.value / total;
            const dash = `${fraction * C} ${C}`;
            const el = (
              <circle
                key={seg.label} cx="64" cy="64" r={R} fill="none"
                stroke={seg.color} strokeWidth="14"
                strokeDasharray={dash} strokeDashoffset={-offset * C}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-700 motion-reduce:transition-none"
              />
            );
            offset += fraction;
            return el;
          })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-black tabular-nums text-white">
            {winRate === null ? "—" : `${winRate}%`}
          </span>
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">win rate</span>
        </span>
      </span>
      <ul className="space-y-2 text-sm font-bold text-slate-300">
        {segments.map((seg) => (
          <li key={seg.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: seg.color }} aria-hidden />
            {seg.label}
            <span className="ml-auto pl-4 font-black tabular-nums text-white">{seg.value}</span>
          </li>
        ))}
        {total === 0 && <li className="text-xs leading-5 text-slate-500">No closed signals yet — the donut fills honestly as trades close.</li>}
      </ul>
    </div>
  );
}

function Breakdown({
  title, items,
}: {
  title: string;
  items: { name: string; total: number; wins: number; losses: number; r: number; hasR: boolean }[];
}) {
  const maxTotal = Math.max(1, ...items.map((i) => i.total));
  return (
    <div className="ep-luxury-panel rounded-2xl p-4">
      <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No signals yet.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.map((item) => (
            <li key={item.name}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-black text-slate-200">{item.name}</span>
                <span className="shrink-0 text-xs font-bold tabular-nums text-slate-400">
                  {item.total} signal{item.total === 1 ? "" : "s"}
                  {item.wins + item.losses > 0 ? ` · ${item.wins}W/${item.losses}L` : ""}
                  {item.hasR ? (
                    <span className={item.r < 0 ? "text-rose-300" : "text-emerald-300"}> · {fmtR(item.r)}</span>
                  ) : null}
                </span>
              </div>
              <div className="ep-meter mt-1.5" aria-hidden>
                <div
                  className="h-full rounded-full bg-gradient-to-r from-yellow-400 to-emerald-400 transition-[width] duration-700 motion-reduce:transition-none"
                  style={{ width: `${Math.round((item.total / maxTotal) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
