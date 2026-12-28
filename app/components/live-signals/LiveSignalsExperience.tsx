"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLivePrices, useAnimatedPrice } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
const POLL_MS = 15000;

export type LiveSignal = {
  id?: string;
  symbol?: string;
  pair_name?: string;
  direction?: string;
  entry?: string | number;
  sl?: string | number;
  tp1?: string | number;
  tp2?: string | number;
  tp3?: string | number;
  confidence?: string | number;
  score?: string | number;
  confidenceScore?: number | null;
  grade?: string | null;
  strategy?: string;
  strategyName?: string | null;
  pattern?: string;
  note?: string;
  reason?: string | null;
  checklist?: { check: string; detail: string }[];
  riskReward?: number | null;
  riskRewardByTarget?: Record<string, number | null>;
  outcome?: string | null;
  rMultiple?: number | null;
  status?: string;
  result?: string;
  timeframe?: string;
  is_premium?: boolean;
  coin_cost?: number;
  created_at?: string;
  closed_at?: string;
  scheduled_publish_time?: string;
  isProtected?: boolean;
  protectedTarget?: string | null;
  securedR?: number | null;
  protectedLabel?: string | null;
  hit_tp1?: boolean;
  hit_tp2?: boolean;
  hit_tp3?: boolean;
  hit_sl?: boolean;
};

type ScanDetail = { symbol: string; outcome: string; reason: string; rsi?: number | null; trend?: string | null };
type StrategyScan = {
  created?: number;
  rejected?: number;
  scanned?: number;
  wouldCreate?: { symbol: string; direction: string; entry?: string | number; strategy?: string }[];
  rejectReasons?: Record<string, number>;
  details?: ScanDetail[];
};
type EngineHealth = {
  status?: string;
  last_scan_finished_at?: string | null;
  next_scan_due_at?: string | null;
  last_error?: string | null;
  strategyA?: StrategyScan | null;
  strategyC?: StrategyScan | null;
  would_create?: { symbol: string; direction: string; strategy?: string; entry?: string | number; detectedAt?: string }[];
  pairs_configured?: number;
};
type SystemStatus = {
  database?: string;
  telegram?: string;
  activeSignals?: number;
  engineHealth?: EngineHealth;
  databaseHealth?: { ok?: boolean; host?: string; error?: string | null };
  serverTimeUTC?: string;
};

type Popup = {
  key: string;
  kind: "new" | "outcome";
  signal: LiveSignal;
  title: string;
};

function num(v: unknown): number | null {
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function fmt(v: unknown): string {
  const x = num(v);
  if (x === null) return "—";
  return Math.abs(x) >= 100 ? x.toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(v);
}
function signalKey(s: LiveSignal): string {
  return String(s.id || `${s.symbol}-${s.direction}-${s.entry}-${s.created_at || ""}`);
}
function isLocked(s: LiveSignal, isPremium: boolean, unlocked: string[]): boolean {
  if (FREE_MODE) return false; // free mode: every signal fully unlocked
  const conf = num(s.confidence ?? s.score) ?? 0;
  return !isPremium && conf >= 85 && !unlocked.includes(String(s.id || s.symbol || "")) && !s.hit_tp2 && !s.hit_tp3;
}
function gradeOf(s: LiveSignal): string {
  if (s.grade) return s.grade;
  const c = num(s.confidenceScore ?? s.confidence ?? s.score);
  if (c === null) return "—";
  return c >= 92 ? "A" : c >= 88 ? "B" : c >= 80 ? "C" : "D";
}
function lifecycle(s: LiveSignal): { label: string; cls: string } {
  if (s.hit_tp3) return { label: "TP3 hit", cls: "bg-yellow-400/20 text-yellow-200 border-yellow-300/40" };
  if (s.hit_tp2) return { label: "TP2 hit · running", cls: "bg-emerald-400/15 text-emerald-200 border-emerald-300/30" };
  if (s.hit_tp1) return { label: "TP1 hit · protected", cls: "bg-emerald-400/15 text-emerald-200 border-emerald-300/30" };
  if (s.hit_sl) return { label: "Stopped out", cls: "bg-rose-500/15 text-rose-200 border-rose-300/30" };
  const st = String(s.status || "ACTIVE").toUpperCase();
  if (st === "UPCOMING") return { label: "Publishing soon", cls: "bg-cyan-400/15 text-cyan-200 border-cyan-300/30" };
  if (st === "CLOSED") return { label: s.outcome ? `Closed · ${s.outcome}` : "Closed", cls: "bg-white/10 text-slate-200 border-white/20" };
  return { label: "Live · running", cls: "bg-emerald-400/15 text-emerald-200 border-emerald-300/30" };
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

function localTime(iso?: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return "—";
  return t.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}
function publishCountdown(iso: string | undefined, nowMs: number): string {
  if (!iso) return "—";
  const diff = Math.round((new Date(iso).getTime() - nowMs) / 1000);
  if (!Number.isFinite(diff)) return "—";
  if (diff <= 0) return "publishing now…";
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return m > 0 ? `in ${m}m ${String(s).padStart(2, "0")}s` : `in ${s}s`;
}

const FILTERS = ["All", "Strategy A", "Strategy C", "BUY", "SELL"] as const;

export default function LiveSignalsExperience({
  isPremium,
  unlockedSignals,
  onUnlocked,
}: {
  isPremium: boolean;
  unlockedSignals: string[];
  onUnlocked: (signalId: string, coinBalance: number, message: string) => void;
}) {
  const [signals, setSignals] = useState<LiveSignal[]>([]);
  const [upcoming, setUpcoming] = useState<LiveSignal[]>([]);
  const [closed, setClosed] = useState<LiveSignal[]>([]);
  const [protectedSignals, setProtectedSignals] = useState<LiveSignal[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<{
    wins?: number; losses?: number; winRate?: number | null;
    totalR?: number | null; protectedCount?: number; securedR?: number | null;
  } | null>(null);
  const [polledPrices, setPrices] = useState<Record<string, string | number | null>>({});
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [filter, setFilter] = useState<string>("All");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [popups, setPopups] = useState<Popup[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  const [highlight, setHighlight] = useState<string>("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const { ticks: liveTicks, live: ticksLive, goldHistory: goldTicks } = useLivePrices();
  const reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const prices = { ...polledPrices, ...Object.fromEntries(Object.values(liveTicks).map((t) => [t.symbol, t.price])) };
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const seenActive = useRef<Set<string> | null>(null);
  const seenClosed = useRef<Set<string> | null>(null);
  const soundRef = useRef(false);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const beep = useCallback(() => {
    if (!soundRef.current) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      /* sound is optional */
    }
  }, []);

  const enqueuePopups = useCallback(
    (items: Popup[]) => {
      if (!items.length) return;
      beep();
      setPopups((prev) => [...prev, ...items].slice(-5));
      items.forEach((item) => {
        window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.key !== item.key));
        }, 14000);
      });
    },
    [beep]
  );

  const load = useCallback(async () => {
    const urls = ["/all-paid-signals", "/upcoming-signals", "/closed-signals", "/live-prices", "/system-status"];
    const results = await Promise.allSettled(
      urls.map((u) => fetch(`${API}${u}`, { cache: "no-store" }).then((r) => r.json()))
    );
    const [paid, up, cl, pr, st] = results.map((r) => (r.status === "fulfilled" ? r.value : null));
    if (results.every((r) => r.status === "rejected")) {
      setLoadError("Live feed unreachable right now — retrying automatically.");
      setLoading(false);
      return;
    }
    setLoadError("");

    if (paid) {
      const merged: LiveSignal[] = [
        ...(paid.strategyASignals || []),
        ...(paid.strategyCSignals || []),
        ...(paid.desk1Signals || []),
        ...(paid.desk2Signals || []),
        ...(paid.aiSignals || []),
      ].filter((s, i, arr) => arr.findIndex((x) => signalKey(x) === signalKey(s)) === i);
      const active = merged.filter((s) => ["ACTIVE", "LIVE", ""].includes(String(s.status || "").toUpperCase()));
      // Automatic new-signal popup: seed on first load, popup only for
      // genuinely new IDs afterwards. No signals -> no popups, ever.
      if (seenActive.current === null) {
        seenActive.current = new Set(active.map(signalKey));
      } else {
        const fresh = active.filter((s) => !seenActive.current!.has(signalKey(s)));
        fresh.forEach((s) => seenActive.current!.add(signalKey(s)));
        enqueuePopups(
          fresh.map((s) => ({
            key: `new-${signalKey(s)}`,
            kind: "new" as const,
            signal: s,
            title: "New live signal",
          }))
        );
      }
      setSignals(active);
    }
    if (up) setUpcoming(Array.isArray(up.upcoming) ? up.upcoming : []);
    if (cl) {
      const rows: LiveSignal[] = Array.isArray(cl.closedSignals) ? cl.closedSignals : [];
      if (seenClosed.current === null) {
        seenClosed.current = new Set(rows.map(signalKey));
      } else {
        const fresh = rows.filter((s) => !seenClosed.current!.has(signalKey(s)));
        fresh.forEach((s) => seenClosed.current!.add(signalKey(s)));
        enqueuePopups(
          fresh.map((s) => ({
            key: `closed-${signalKey(s)}`,
            kind: "outcome" as const,
            signal: s,
            title: s.outcome === "SL" ? "Signal stopped out" : `Signal closed · ${s.outcome || s.result || ""}`,
          }))
        );
      }
      setClosed(rows);
      setProtectedSignals(Array.isArray(cl.protectedSignals) ? cl.protectedSignals : []);
      setLedgerSummary(cl.summary ?? null);
    }
    if (pr) {
      setPrices(pr);
    }
    if (st) setStatus(st);
    setLoading(false);
  }, [enqueuePopups]);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const t = window.setInterval(load, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [load]);

  const visible = useMemo(
    () =>
      signals.filter((s) => {
        if (filter === "All") return true;
        if (filter === "BUY" || filter === "SELL") return String(s.direction || "").toUpperCase().includes(filter);
        return (s.strategyName || s.strategy) === filter;
      }),
    [signals, filter]
  );

  const engine = status?.engineHealth;
  const dbDown = status?.database && status.database !== "connected";
  const wouldCreate = useMemo(() => engine?.would_create || [], [engine]);
  const rejectSummary = useMemo(() => {
    const counts: Record<string, number> = {};
    [engine?.strategyA, engine?.strategyC].forEach((scan) => {
      Object.entries(scan?.rejectReasons || {}).forEach(([k, v]) => {
        counts[k] = (counts[k] || 0) + Number(v || 0);
      });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [engine]);

  const topSignal = useMemo(() => {
    if (!signals.length) return null;
    return [...signals].sort((a, b) => {
      const goldBoost = (x: LiveSignal) => (String(x.symbol || "").includes("XAU") ? 1000 : 0);
      return goldBoost(b) + (num(b.confidenceScore ?? b.confidence ?? b.score) ?? 0)
        - (goldBoost(a) + (num(a.confidenceScore ?? a.confidence ?? a.score) ?? 0));
    })[0];
  }, [signals]);
  const breadth = useMemo(() => {
    const pool = signals.length
      ? signals.map((x) => String(x.direction || ""))
      : wouldCreate.map((x) => String(x.direction || ""));
    const buys = pool.filter((d) => d.toUpperCase().includes("BUY")).length;
    const sells = pool.filter((d) => d.toUpperCase().includes("SELL")).length;
    return { buys, sells, total: buys + sells, fromSignals: signals.length > 0 };
  }, [signals, wouldCreate]);
  const goldDetail = useMemo(() => {
    const all = [...(engine?.strategyA?.details || []), ...(engine?.strategyC?.details || [])];
    return all.find((d) => d.symbol === "XAU/USD") || null;
  }, [engine]);
  const nextScanMs = engine?.next_scan_due_at ? new Date(engine.next_scan_due_at).getTime() - nowMs : null;
  const countdown =
    nextScanMs === null || !Number.isFinite(nextScanMs)
      ? "—"
      : nextScanMs <= 0
        ? "due now"
        : `${String(Math.floor(nextScanMs / 60000)).padStart(2, "0")}:${String(Math.floor((nextScanMs % 60000) / 1000)).padStart(2, "0")}`;

  const viewSignal = (s: LiveSignal) => {
    const key = signalKey(s);
    setHighlight(key);
    document.getElementById(`signal-${CSS.escape(key)}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => setHighlight(""), 4000);
  };

  return (
    <div className="space-y-4">
      <style jsx global>{`
        @keyframes ep-signal-in { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
        @keyframes ep-popup-in { from { opacity: 0; transform: translateY(18px) scale(.96); } to { opacity: 1; transform: none; } }
        @keyframes ep-bar-grow { from { width: 0; } }
        .ep-signal-in { animation: ep-signal-in .55s cubic-bezier(.22,1,.36,1) both; }
        .ep-popup-in { animation: ep-popup-in .45s cubic-bezier(.22,1,.36,1) both; }
        .ep-bar-grow { animation: ep-bar-grow .9s cubic-bezier(.22,1,.36,1) both; }
        @keyframes ep-check-in { from { opacity: 0; transform: translateX(-10px); } to { opacity: 1; transform: none; } }
        @keyframes ep-verdict-glow { 0%,100% { box-shadow: 0 0 0 1px rgba(250,204,21,.25), 0 18px 50px -18px rgba(250,204,21,.45); } 50% { box-shadow: 0 0 0 1px rgba(250,204,21,.5), 0 18px 60px -14px rgba(250,204,21,.65); } }
        @keyframes ep-scan-sweep { from { transform: translateX(-100%);} to { transform: translateX(240%);} }
        .ep-check-in { animation: ep-check-in .5s cubic-bezier(.22,1,.36,1) both; }
        .ep-verdict-glow { animation: ep-verdict-glow 3.2s ease-in-out infinite; }
        .ep-scan-sweep { animation: ep-scan-sweep 2.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .ep-signal-in, .ep-popup-in, .ep-bar-grow, .ep-check-in, .ep-verdict-glow, .ep-scan-sweep { animation: none !important; }
        }
      `}</style>

      {/* Header */}
      <section className="relative overflow-hidden rounded-3xl border border-yellow-300/25 bg-gradient-to-br from-yellow-400/[0.12] via-white/[0.04] to-emerald-400/[0.08] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-yellow-400/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.24em] text-yellow-300">
              <span className="ep-live-dot inline-block h-2 w-2 rounded-full bg-emerald-400" />
              EasyPips AI · Live desk
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
              Live <span className="bg-gradient-to-r from-yellow-200 via-yellow-400 to-emerald-300 bg-clip-text text-transparent">Signals</span>
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Real setups from Strategy A (EMA/RSI momentum) and Strategy C (smart-money structure),
              scanned every 5 minutes across {engine?.pairs_configured ?? 17} pairs. New signals pop up
              automatically on this page.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/" className="rounded-xl border border-yellow-300/40 bg-yellow-400/10 px-4 py-2 text-sm font-black text-yellow-200 transition hover:bg-yellow-400/20">
              ← Home
            </Link>
            <Link href="/live-stream" className="inline-flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2 text-sm font-black text-rose-200 transition hover:bg-rose-500/20">
              <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
              Watch Live
            </Link>
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              aria-pressed={soundOn}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-black text-slate-200 transition hover:bg-white/10"
            >
              {soundOn ? "🔔 Alert sound on" : "🔕 Alert sound off"}
            </button>
          </div>
        </div>

        {/* Live prices strip */}
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {["XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD"].map((pair) => (
            <div key={pair} className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3 backdrop-blur">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">{pair}</p>
              <p key={liveTicks[pair]?.seq ?? pair} className={`mt-1 text-lg font-black tabular-nums ${liveTicks[pair]?.dir === 1 ? "text-emerald-300" : liveTicks[pair]?.dir === -1 ? "text-rose-300" : "text-white"}`}>
                {prices[pair] != null ? fmt(prices[pair]) : <span className="text-slate-500">—</span>}
              </p>
            </div>
          ))}
        </div>
      </section>


      {/* Decision terminal */}
      <section className="grid gap-3 lg:grid-cols-5" aria-label="Signal decision terminal">
        <VerdictCard
          top={topSignal}
          locked={topSignal ? isLocked(topSignal, isPremium, unlockedSignals) : false}
          dbDown={!!dbDown}
          wouldCount={wouldCreate.length}
          goldWould={wouldCreate.find((w) => w.symbol === "XAU/USD") || null}
          lastScan={engine?.last_scan_finished_at}
          countdown={countdown}
          onView={topSignal ? () => viewSignal(topSignal) : undefined}
        />
        <div className="space-y-3 lg:col-span-2">
          <GoldPanel price={prices["XAU/USD"]} ticks={goldTicks} detail={goldDetail} tick={liveTicks["XAU/USD"]} live={ticksLive} reduced={!!reducedMotion} nowMs={nowMs} />
          <SessionClocks nowMs={nowMs} />
          <BreadthPanel breadth={breadth} dbDown={!!dbDown} />
        </div>
        <AiChecklist
          detail={goldDetail}
          dbDown={!!dbDown}
          wouldCount={wouldCreate.length}
          hasSignal={!!topSignal}
          engineStatus={engine?.status}
          lastScan={engine?.last_scan_finished_at}
        />
      </section>

      {/* Engine status */}
      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-xl" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">Scanner engine</h3>
          <span
            className={`rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-widest ${
              engine?.status === "running"
                ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200"
                : "border-yellow-300/30 bg-yellow-400/10 text-yellow-200"
            }`}
          >
            {engine?.status || "connecting…"}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <MiniStat label="Last scan" value={timeAgo(engine?.last_scan_finished_at)} />
          <MiniStat label="Next scan" value={timeAgo(engine?.next_scan_due_at)} />
          <MiniStat label="Active signals" value={String(status?.activeSignals ?? signals.length)} />
          <MiniStat label="Database" value={status?.database || "—"} danger={!!dbDown} />
        </div>

        {(engine?.strategyA || engine?.strategyC) && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {(
              [
                ["Strategy A · EMA/RSI", engine?.strategyA],
                ["Strategy C · Smart money", engine?.strategyC],
              ] as const
            ).map(([name, scan]) => (
              <div key={name} className="rounded-2xl border border-white/10 bg-black/30 p-4">
                <p className="text-xs font-black uppercase tracking-widest text-yellow-200">{name}</p>
                <p className="mt-2 text-sm text-slate-300">
                  Scanned {scan?.scanned ?? "—"} pairs · created{" "}
                  <span className="font-black text-emerald-300">{scan?.created ?? 0}</span> · rejected{" "}
                  <span className="font-black text-slate-100">{scan?.rejected ?? 0}</span>
                  {scan?.wouldCreate?.length ? (
                    <>
                      {" "}· <span className="font-black text-yellow-300">{scan.wouldCreate.length} passed but unsaved</span>
                    </>
                  ) : null}
                </p>
              </div>
            ))}
          </div>
        )}

        {rejectSummary.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">Why pairs were rejected last scan</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {rejectSummary.map(([reason, count]) => (
                <span key={reason} className="rounded-full border border-white/10 bg-black/35 px-3 py-1 text-xs font-bold text-slate-300">
                  {reason.replace(/_/g, " ")} · {count}
                </span>
              ))}
            </div>
          </div>
        )}

        {dbDown && (
          <div className="mt-4 rounded-2xl border border-rose-300/30 bg-rose-500/10 p-4 text-sm leading-6 text-rose-100">
            <p className="font-black">Signals cannot be saved right now — database unreachable.</p>
            <p className="text-rose-200/90">
              The scanner is running and finding setups
              {wouldCreate.length
                ? ` (${wouldCreate.length} passed every check on the last scan: ${wouldCreate
                    .map((w) => `${w.symbol} ${w.direction}`)
                    .join(", ")})`
                : ""}
              , but they are <span className="font-black">not published</span> until the database connection
              is restored. Nothing here is faked to fill the gap.
            </p>
          </div>
        )}
        {loadError && <p className="mt-3 text-sm font-bold text-yellow-200">{loadError}</p>}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Signal filters">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-xl px-4 py-2 text-sm font-black transition ${
              filter === f
                ? "bg-yellow-400 text-black shadow-lg shadow-yellow-400/20"
                : "bg-white/10 text-white hover:bg-white/15"
            }`}
          >
            {f}
          </button>
        ))}
        <span className="ml-auto self-center text-xs font-bold text-slate-400">
          Auto-refreshes every {POLL_MS / 1000}s
        </span>
      </div>

      {/* Upcoming */}
      {upcoming.length > 0 && (
        <section className="rounded-3xl border border-cyan-300/25 bg-cyan-400/[0.06] p-5">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-cyan-200">
            Publishing soon ({upcoming.length})
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...upcoming]
              .sort(
                (a, b) =>
                  new Date(a.scheduled_publish_time || a.created_at || 0).getTime() -
                  new Date(b.scheduled_publish_time || b.created_at || 0).getTime()
              )
              .map((s, i) => (
                <div key={signalKey(s)} className="rounded-2xl border border-white/10 bg-black/35 p-4">
                  <p className="font-black text-white">
                    <span className="mr-2 rounded-full bg-cyan-400/15 px-2 py-0.5 text-xs font-black text-cyan-200">
                      #{i + 1} in queue
                    </span>
                    {s.symbol || s.pair_name} · {s.direction}
                  </p>
                  <p className="mt-1 text-sm text-slate-300">
                    {s.strategyName || s.strategy || "AI Engine"} · grade {gradeOf(s)}
                  </p>
                  <p className="mt-2 text-sm font-bold text-cyan-100">
                    Publishes {localTime(s.scheduled_publish_time)}{" "}
                    <span className="tabular-nums text-yellow-200">
                      ({publishCountdown(s.scheduled_publish_time, nowMs)})
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Detected {localTime(s.created_at)} · your local time
                  </p>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Signals */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading signals">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/[0.04]" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-white/15 bg-black/25 p-10 text-center">
          <p className="text-4xl" aria-hidden>📡</p>
          <h3 className="mt-3 text-xl font-black text-white">No live signals right now</h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-400">
            {dbDown
              ? "The scanner is working, but the database is unreachable so passing setups cannot be published yet. The engine panel above shows exactly what the last scan found."
              : `The scanner checked ${engine?.pairs_configured ?? 17} pairs ${timeAgo(engine?.last_scan_finished_at)} and no setup passed every quality check. Next scan ${timeAgo(engine?.next_scan_due_at)} — new signals will pop up here automatically.`}
          </p>
        </section>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((s, i) => (
            <SignalCard
              key={signalKey(s)}
              s={s}
              index={i}
              locked={isLocked(s, isPremium, unlockedSignals)}
              highlighted={highlight === signalKey(s)}
              onUnlocked={onUnlocked}
            />
          ))}
        </div>
      )}

      {/* Recent outcomes */}
      {(closed.length > 0 || protectedSignals.length > 0) && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-5">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white">Recent outcomes</h3>
          {ledgerSummary && (
            <p className="mt-2 text-sm font-bold text-slate-300">
              Closed: {ledgerSummary.wins ?? 0}W / {ledgerSummary.losses ?? 0}L
              {ledgerSummary.winRate != null ? ` · ${ledgerSummary.winRate}%` : ""}
              {ledgerSummary.totalR != null ? ` · ${ledgerSummary.totalR > 0 ? "+" : ""}${ledgerSummary.totalR}R` : ""}
              {(ledgerSummary.protectedCount ?? 0) > 0 && (
                <span className="text-emerald-300">
                  {" "}· TP hit protected, still running: {ledgerSummary.protectedCount}
                  {ledgerSummary.securedR != null ? ` (+${ledgerSummary.securedR}R secured, not counted as a closed win)` : ""}
                </span>
              )}
            </p>
          )}
          <div className="mt-3 space-y-1.5">
            {protectedSignals.map((s) => (
              <div
                key={`protected-${signalKey(s)}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300/30 bg-emerald-400/[0.06] px-4 py-2.5 text-sm"
              >
                <span className="font-black text-white">
                  {s.symbol} · {s.direction}
                  <span className="ml-2 font-bold text-slate-400">{s.strategyName || s.strategy || ""}</span>
                </span>
                <span className="font-black text-emerald-300">
                  {s.protectedLabel || "TP1 hit — protected, still running"}
                  {s.securedR != null ? ` · +${s.securedR}R secured` : ""}
                </span>
              </div>
            ))}
            {closed.slice(0, 6).map((s) => (
              <div
                key={signalKey(s)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/5 bg-black/30 px-4 py-2.5 text-sm"
              >
                <span className="font-black text-white">
                  {s.symbol} · {s.direction}
                  <span className="ml-2 font-bold text-slate-400">{s.strategyName || s.strategy || ""}</span>
                </span>
                <span className={`font-black ${s.outcome === "SL" ? "text-rose-300" : "text-emerald-300"}`}>
                  {s.outcome || s.result || "Closed"}
                  {s.rMultiple != null ? ` · ${s.rMultiple > 0 ? "+" : ""}${s.rMultiple}R` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Automatic popups */}
      <div className="pointer-events-none fixed bottom-24 right-3 z-[60] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 sm:right-5" aria-live="polite">
        {popups.map((p) => {
          const s = p.signal;
          const buy = String(s.direction || "").toUpperCase().includes("BUY");
          const locked = isLocked(s, isPremium, unlockedSignals);
          return (
            <article
              key={p.key}
              className="ep-popup-in pointer-events-auto overflow-hidden rounded-3xl border border-yellow-300/40 bg-[#07101b]/95 shadow-2xl shadow-yellow-500/20 backdrop-blur-xl"
            >
              <div className="h-1 bg-gradient-to-r from-yellow-300 via-yellow-400 to-emerald-300" />
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-yellow-300">
                    {p.kind === "new" ? "⚡" : "🏁"} {p.title}
                  </p>
                  <button
                    type="button"
                    aria-label="Dismiss popup"
                    onClick={() => setPopups((prev) => prev.filter((x) => x.key !== p.key))}
                    className="rounded-lg bg-white/10 px-2 py-0.5 text-sm font-black text-white hover:bg-white/20"
                  >
                    ×
                  </button>
                </div>
                <p className="mt-2 text-xl font-black text-white">
                  {s.symbol || s.pair_name}{" "}
                  <span className={buy ? "text-emerald-300" : "text-rose-300"}>{s.direction}</span>
                  <span className="ml-2 rounded-full border border-yellow-300/40 bg-yellow-400/10 px-2 py-0.5 align-middle text-[11px] font-black text-yellow-200">
                    Grade {gradeOf(s)}
                  </span>
                </p>
                {locked ? (
                  <p className="mt-2 text-sm text-slate-300">Entry, SL and TP hidden — unlock with coins to reveal.</p>
                ) : (
                  <p className="mt-2 text-sm font-bold text-slate-300">
                    Entry {fmt(s.entry)} · SL {fmt(s.sl)} · TP1 {fmt(s.tp1)} · TP2 {fmt(s.tp2)}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPopups((prev) => prev.filter((x) => x.key !== p.key));
                    viewSignal(s);
                  }}
                  className="mt-3 w-full rounded-xl bg-gradient-to-r from-yellow-300 to-amber-500 px-4 py-2.5 text-sm font-black text-black shadow-lg shadow-yellow-500/25 transition hover:scale-[1.02]"
                >
                  View signal
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function MiniStat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className={`mt-1 font-black ${danger ? "text-rose-300" : "text-white"}`}>{value}</p>
    </div>
  );
}

function SignalCard({
  s,
  index,
  locked,
  highlighted,
  onUnlocked,
}: {
  s: LiveSignal;
  index: number;
  locked: boolean;
  highlighted: boolean;
  onUnlocked: (signalId: string, coinBalance: number, message: string) => void;
}) {
  const [unlocking, setUnlocking] = useState(false);
  const buy = String(s.direction || "").toUpperCase().includes("BUY");
  const conf = num(s.confidenceScore ?? s.confidence ?? s.score);
  const life = lifecycle(s);
  const rr = s.riskRewardByTarget || {};
  const ladder: { label: string; value: unknown; hit?: boolean; danger?: boolean; rr?: number | null }[] = [
    { label: "Stop loss", value: s.sl, hit: s.hit_sl, danger: true },
    { label: "Entry", value: s.entry },
    { label: "TP1", value: s.tp1, hit: s.hit_tp1, rr: rr.tp1 },
    { label: "TP2", value: s.tp2, hit: s.hit_tp2, rr: rr.tp2 },
    { label: "TP3", value: s.tp3, hit: s.hit_tp3, rr: rr.tp3 },
  ];

  async function unlock() {
    try {
      setUnlocking(true);
      const token = localStorage.getItem("easypips_client_token");
      if (!token) {
        window.location.href = "/client/login";
        return;
      }
      const res = await fetch(`${API}/client/unlock-signal`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ signal_id: s.id || s.symbol || "single-signal", confidence: conf ?? 0 }),
      });
      const data = await res.json();
      if (!data.success) {
        window.location.href = "/pricing";
        return;
      }
      onUnlocked(
        String(data.signal_id || s.id || s.symbol || "single-signal"),
        Number(data.coin_balance || 0),
        data.message || "Signal unlocked."
      );
    } catch {
      /* keep card as-is; user can retry */
    } finally {
      setUnlocking(false);
    }
  }

  return (
    <article
      id={`signal-${signalKey(s)}`}
      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
      className={`ep-signal-in group relative overflow-hidden rounded-3xl border bg-gradient-to-b from-white/[0.07] to-white/[0.025] p-5 shadow-lg shadow-black/30 backdrop-blur-xl transition hover:-translate-y-1 hover:shadow-yellow-500/10 ${
        highlighted ? "border-yellow-300 shadow-yellow-400/30" : "border-white/10 hover:border-yellow-300/40"
      }`}
    >
      <div className={`absolute inset-x-0 top-0 h-1 ${buy ? "bg-gradient-to-r from-emerald-400 to-yellow-300" : "bg-gradient-to-r from-rose-500 to-yellow-300"}`} />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black tracking-tight text-white">{s.symbol || s.pair_name}</h3>
          <p className="mt-0.5 text-xs font-bold text-slate-400">
            {s.strategyName || s.strategy || "AI Engine"} · {s.timeframe || "15m"} · {timeAgo(s.created_at)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span className={`rounded-full px-3 py-1 text-sm font-black ${buy ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"}`}>
            {buy ? "▲ BUY" : "▼ SELL"}
          </span>
          <span className="rounded-full border border-yellow-300/40 bg-yellow-400/10 px-2.5 py-0.5 text-[11px] font-black text-yellow-200">
            Grade {gradeOf(s)}{conf !== null ? ` · ${conf}%` : ""}
          </span>
          {FREE_MODE && (s.is_premium || (conf ?? 0) >= 90) && (
            <span className="rounded-full border border-emerald-300/40 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-black text-emerald-200">
              High conviction · Free
            </span>
          )}
        </div>
      </div>

      <span className={`mt-3 inline-block rounded-full border px-2.5 py-1 text-[11px] font-black uppercase tracking-widest ${life.cls}`}>
        {life.label}
      </span>

      {conf !== null && (
        <div className="mt-4">
          <div className="flex justify-between text-[11px] font-black uppercase tracking-widest text-slate-400">
            <span>Confidence</span>
            <span className="text-yellow-200">{conf}%</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="ep-bar-grow h-full rounded-full bg-gradient-to-r from-yellow-300 via-amber-400 to-emerald-300"
              style={{ width: `${Math.max(0, Math.min(100, conf))}%` }}
            />
          </div>
        </div>
      )}

      {locked ? (
        <div className="mt-4 rounded-2xl border border-yellow-300/30 bg-black/40 p-4 text-center">
          <p className="text-2xl" aria-hidden>🔒</p>
          <p className="mt-1 text-sm font-black text-white">Entry, SL and TP hidden</p>
          <p className="mt-1 text-xs text-slate-400">Unlock this signal with EasyPips coins.</p>
          <button
            type="button"
            onClick={unlock}
            disabled={unlocking}
            className="mt-3 w-full rounded-xl bg-gradient-to-r from-yellow-300 to-amber-500 px-4 py-2.5 text-sm font-black text-black shadow-lg shadow-yellow-500/25 transition hover:scale-[1.02] disabled:opacity-60"
          >
            {unlocking ? "Unlocking…" : `Unlock (${(conf ?? 0) >= 90 ? 2 : 1} coin${(conf ?? 0) >= 90 ? "s" : ""})`}
          </button>
        </div>
      ) : (
        <ol className="mt-4 space-y-1.5">
          {ladder.map((row) => (
            <li
              key={row.label}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${
                row.hit
                  ? row.danger
                    ? "border-rose-300/40 bg-rose-500/15"
                    : "border-emerald-300/40 bg-emerald-400/15"
                  : "border-white/5 bg-black/35"
              }`}
            >
              <span className={`text-[11px] font-black uppercase tracking-widest ${row.danger ? "text-rose-300" : "text-slate-400"}`}>
                {row.label}
                {row.hit ? " ✓" : ""}
              </span>
              <span className="font-black text-white">
                {fmt(row.value)}
                {row.rr != null ? <span className="ml-2 text-xs font-bold text-yellow-200">{row.rr}R</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}

      {(s.reason || s.note || s.pattern) && (
        <p className="mt-4 text-sm leading-6 text-slate-300">{s.reason || s.note || s.pattern}</p>
      )}
      {s.checklist && s.checklist.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs font-bold text-slate-400">
          {s.checklist.map((c) => (
            <li key={c.check} className="flex justify-between gap-3">
              <span>✓ {c.check}</span>
              <span className="text-slate-200">{c.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

const SESSIONS = [
  { name: "Sydney", start: 21, end: 6 },
  { name: "Tokyo", start: 0, end: 9 },
  { name: "London", start: 8, end: 17 },
  { name: "New York", start: 13, end: 22 },
] as const;

function sessionOpen(start: number, end: number, hourUtc: number): boolean {
  return start < end ? hourUtc >= start && hourUtc < end : hourUtc >= start || hourUtc < end;
}

function SessionClocks({ nowMs }: { nowMs: number }) {
  const d = new Date(nowMs);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const utc = d.toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl" aria-label="Market sessions">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-300">Market sessions</h3>
        <span className="font-mono text-xs font-bold text-yellow-200">{utc} UTC</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
        {SESSIONS.map((s) => {
          const open = sessionOpen(s.start, s.end, hour);
          return (
            <div key={s.name} className={`rounded-2xl border px-1 py-2.5 ${open ? "border-emerald-300/35 bg-emerald-400/10" : "border-white/5 bg-black/30 opacity-60"}`}>
              <span className={`mx-auto block h-1.5 w-1.5 rounded-full ${open ? "bg-emerald-400" : "bg-slate-600"}`} aria-hidden />
              <p className="mt-1.5 text-[11px] font-black text-white">{s.name}</p>
              <p className={`text-[10px] font-black uppercase tracking-widest ${open ? "text-emerald-300" : "text-slate-500"}`}>{open ? "Open" : "Closed"}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function GoldPanel({ price, ticks, detail, tick, live, reduced, nowMs }: { price: string | number | null | undefined; ticks: { t: number; v: number }[]; detail: ScanDetail | null; tick?: { price: number; bid?: number; ask?: number; dir: number; ts: number; source?: string }; live?: boolean; reduced?: boolean; nowMs?: number }) {
  const v = num(price);
  const animated = useAnimatedPrice(v ?? undefined, !!reduced);
  const ageSec = tick && nowMs ? Math.max(0, (nowMs - tick.ts) / 1000) : null;
  const first = ticks[0]?.v;
  const changePct = v !== null && first ? ((v - first) / first) * 100 : null;
  const momentum = changePct === null ? null : Math.max(-100, Math.min(100, changePct * 40));
  const points = useMemo(() => {
    if (ticks.length < 2) return "";
    const vals = ticks.map((x) => x.v);
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    return ticks.map((x, i) => `${(i / (ticks.length - 1)) * 100},${34 - ((x.v - min) / span) * 30}`).join(" ");
  }, [ticks]);
  return (
    <section className="relative overflow-hidden rounded-3xl border border-yellow-300/30 bg-gradient-to-br from-yellow-400/[0.14] via-black/40 to-emerald-400/[0.07] p-4" aria-label="Gold focus">
      <div className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-yellow-200/[0.07] to-transparent ep-scan-sweep" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[11px] font-black uppercase tracking-[0.22em] text-yellow-300">Gold focus · XAU/USD</h3>
          <p className={`mt-1 text-3xl font-black tracking-tight tabular-nums ${tick?.dir === 1 ? "text-emerald-300" : tick?.dir === -1 ? "text-rose-300" : "text-white"}`}>{v !== null ? `$${fmt(animated ?? v)}` : "Unavailable"}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-black text-slate-400">
            <span className={`h-2 w-2 rounded-full ${live && ageSec !== null && ageSec < 5 ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`} aria-hidden />
            {tick ? `LIVE spot${tick.bid && tick.ask ? ` · bid ${fmt(tick.bid)} / ask ${fmt(tick.ask)}` : ""} · tick ${ageSec !== null ? ageSec.toFixed(1) : "—"}s ago` : "Connecting to live tick stream…"}
          </p>
          <p className="mt-0.5 text-xs font-bold text-slate-400">
            {v === null ? "Live gold feed not responding — no price is invented." : detail?.trend ? `Scanner trend: ${detail.trend}${detail.rsi != null ? ` · RSI ${detail.rsi}` : ""}` : "Live spot price from the EasyPips API."}
          </p>
        </div>
        {changePct !== null && (
          <span className={`rounded-full border px-2.5 py-1 text-xs font-black ${changePct >= 0 ? "border-emerald-300/40 bg-emerald-400/10 text-emerald-200" : "border-rose-300/40 bg-rose-500/10 text-rose-200"}`}>
            {changePct >= 0 ? "▲" : "▼"} {Math.abs(changePct).toFixed(3)}%
          </span>
        )}
      </div>
      {points ? (
        <svg viewBox="0 0 100 38" className="relative mt-3 h-14 w-full" role="img" aria-label="Gold price ticks collected on this page">
          <polyline points={points} fill="none" stroke="#facc15" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      ) : (
        <p className="relative mt-3 text-xs font-bold text-slate-500">Collecting live ticks… chart draws from real prices polled on this page.</p>
      )}
      <div className="relative mt-2">
        <div className="flex justify-between text-[10px] font-black uppercase tracking-widest text-slate-400">
          <span>Session tick momentum</span>
          <span>{momentum === null ? "—" : momentum >= 0 ? "Bullish ticks" : "Bearish ticks"}</span>
        </div>
        <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="absolute inset-y-0 left-1/2 w-px bg-white/40" aria-hidden />
          {momentum !== null && (
            <div
              className={`absolute inset-y-0 rounded-full transition-all duration-700 ${momentum >= 0 ? "left-1/2 bg-gradient-to-r from-yellow-300 to-emerald-300" : "bg-gradient-to-l from-yellow-300 to-rose-400"}`}
              style={momentum >= 0 ? { width: `${momentum / 2}%` } : { right: "50%", width: `${Math.abs(momentum) / 2}%` }}
            />
          )}
        </div>
        <p className="mt-1 text-[10px] font-bold text-slate-500">Computed only from live gold ticks seen on this page — not crowd sentiment.</p>
      </div>
    </section>
  );
}

function BreadthPanel({ breadth, dbDown }: { breadth: { buys: number; sells: number; total: number; fromSignals: boolean }; dbDown: boolean }) {
  const buyPct = breadth.total ? Math.round((breadth.buys / breadth.total) * 100) : null;
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl" aria-label="Scanner breadth">
      <h3 className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-300">Scanner breadth</h3>
      {buyPct === null ? (
        <p className="mt-2 text-sm font-bold text-slate-400">No passing setups on the last scan — no breadth to show.</p>
      ) : (
        <>
          <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${breadth.buys} buy setups, ${breadth.sells} sell setups`}>
            <div className="bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-700" style={{ width: `${buyPct}%` }} />
            <div className="bg-gradient-to-r from-rose-400 to-rose-600 transition-all duration-700" style={{ width: `${100 - buyPct}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-xs font-black">
            <span className="text-emerald-300">BUY setups · {breadth.buys}</span>
            <span className="text-rose-300">{breadth.sells} · SELL setups</span>
          </div>
          <p className="mt-1 text-[10px] font-bold text-slate-500">
            {breadth.fromSignals ? "From live published signals." : dbDown ? "From setups that passed the last scan but could not be saved — unpublished." : "From the last scan."} Real counts, not sentiment polling.
          </p>
        </>
      )}
    </section>
  );
}

function AiChecklist({ detail, dbDown, wouldCount, hasSignal, engineStatus, lastScan }: {
  detail: ScanDetail | null; dbDown: boolean; wouldCount: number; hasSignal: boolean; engineStatus?: string; lastScan?: string | null;
}) {
  const steps: { label: string; detail: string; state: "ok" | "warn" | "wait" }[] = [
    { label: "Live data feed", detail: detail ? `Gold candles read · ${detail.outcome.replace(/_/g, " ")}` : "Waiting for scan detail", state: detail ? "ok" : "wait" },
    { label: "Trend check", detail: detail?.trend ? `Gold trend is ${detail.trend}` : "No trend read yet", state: detail?.trend ? "ok" : "wait" },
    { label: "Momentum (RSI)", detail: detail?.rsi != null ? `RSI ${detail.rsi}` : "RSI unavailable", state: detail?.rsi != null ? "ok" : "wait" },
    { label: "Structure & quality gate", detail: wouldCount ? `${wouldCount} setup${wouldCount === 1 ? "" : "s"} passed every check` : "No setup passed the gate", state: wouldCount || hasSignal ? "ok" : "warn" },
    { label: "Risk plan", detail: "Entry, stop and targets set before any publish", state: "ok" },
    { label: "Publish verdict", detail: hasSignal ? "Signal live below" : dbDown ? "Blocked — database unreachable, nothing published" : "WAIT — quality over quantity", state: hasSignal ? "ok" : "warn" },
  ];
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-xl lg:col-span-5" aria-label="AI checks">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-300">AI checks · gold</h3>
        <span className="text-[11px] font-bold text-slate-500">Engine {engineStatus || "—"} · scanned {timeAgo(lastScan)}</span>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.label} style={{ animationDelay: `${i * 140}ms` }} className="ep-check-in flex items-start gap-3 rounded-2xl border border-white/5 bg-black/30 px-3.5 py-2.5">
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${step.state === "ok" ? "bg-emerald-400/20 text-emerald-200" : step.state === "warn" ? "bg-yellow-400/20 text-yellow-200" : "bg-white/10 text-slate-400"}`}>
              {step.state === "ok" ? "✓" : step.state === "warn" ? "!" : "…"}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-black text-white">{step.label}</span>
              <span className="block text-xs font-bold leading-5 text-slate-400">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] font-bold leading-5 text-slate-500">One verdict, no contradictions: if a check blocks publishing, the verdict says WAIT and says why.</p>
    </section>
  );
}

function VerdictCard({ top, locked, dbDown, wouldCount, goldWould, lastScan, countdown, onView }: {
  top: LiveSignal | null; locked: boolean; dbDown: boolean; wouldCount: number;
  goldWould: { symbol: string; direction: string } | null; lastScan?: string | null; countdown: string; onView?: () => void;
}) {
  const buy = top ? String(top.direction || "").toUpperCase().includes("BUY") : false;
  const verdict = top ? (buy ? "BUY" : "SELL") : "WAIT";
  const conf = top ? num(top.confidenceScore ?? top.confidence ?? top.score) : null;
  return (
    <section className="ep-verdict-glow relative overflow-hidden rounded-3xl border border-yellow-300/35 bg-gradient-to-br from-yellow-400/[0.16] via-[#0a0f16] to-emerald-400/[0.08] p-5 sm:p-6 lg:col-span-3" aria-label="Top signal verdict">
      <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-yellow-400/15 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.24em] text-yellow-300">EasyPips verdict terminal</p>
          <p className="mt-1 text-xs font-bold text-slate-400">Last scan {timeAgo(lastScan)} · next scan <span className="font-mono font-black text-yellow-200">{countdown}</span></p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-widest ${top ? "border-emerald-300/40 bg-emerald-400/10 text-emerald-200" : "border-yellow-300/40 bg-yellow-400/10 text-yellow-200"}`}>
          {top ? "Live signal" : dbDown ? "Publishing blocked" : "Scanning"}
        </span>
      </div>

      <div className="relative mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
        <p className={`text-6xl font-black tracking-tight sm:text-7xl ${top ? (buy ? "text-emerald-300" : "text-rose-300") : "bg-gradient-to-r from-yellow-200 to-amber-400 bg-clip-text text-transparent"}`}>
          {verdict}
        </p>
        <div className="pb-2">
          <p className="text-xl font-black text-white">{top ? top.symbol || top.pair_name : "No published signal"}</p>
          <p className="text-sm font-bold text-slate-400">
            {top
              ? `${top.strategyName || top.strategy || "AI Engine"} · Grade ${gradeOf(top)}${conf !== null ? ` · ${conf}% confidence` : ""}`
              : dbDown
                ? `${wouldCount} setup${wouldCount === 1 ? "" : "s"} passed the last scan${goldWould ? `, including gold ${goldWould.direction}` : ""} — unpublished while the database is unreachable.`
                : "No setup passed every quality check on the last scan. Waiting is a position."}
          </p>
        </div>
      </div>

      {top && !locked && (
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Entry", top.entry], ["Stop loss", top.sl], ["TP1", top.tp1], ["TP2", top.tp2], ["TP3", top.tp3],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-2xl border border-white/10 bg-black/40 px-3 py-2.5 text-center">
              <p className={`text-[10px] font-black uppercase tracking-widest ${label === "Stop loss" ? "text-rose-300" : "text-slate-400"}`}>{label}</p>
              <p className="mt-0.5 font-black text-white">{fmt(value)}</p>
            </div>
          ))}
        </div>
      )}
      {top && locked && (
        <p className="relative mt-5 rounded-2xl border border-yellow-300/30 bg-black/40 px-4 py-3 text-sm font-bold text-slate-300">
          🔒 Entry, stop and targets are coin-locked on this signal — unlock it in the card below.
        </p>
      )}
      {top && (top.reason || top.note) && !locked && (
        <p className="relative mt-4 text-sm leading-6 text-slate-300">{top.reason || top.note}</p>
      )}
      <div className="relative mt-5 flex flex-wrap gap-2">
        {top && onView && (
          <button type="button" onClick={onView} className="rounded-xl bg-gradient-to-r from-yellow-300 to-amber-500 px-5 py-2.5 text-sm font-black text-black shadow-lg shadow-yellow-500/25 transition hover:scale-[1.03]">
            View full signal ↓
          </button>
        )}
        <Link href={FREE_MODE ? "/live-stream" : "/pricing"} className="rounded-xl border border-yellow-300/40 bg-yellow-400/10 px-5 py-2.5 text-sm font-black text-yellow-200 transition hover:bg-yellow-400/20">
          {FREE_MODE ? "Free signals · watch live" : "$1.50 a signal · no subscription"}
        </Link>
        <Link href="/" className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-black text-slate-200 transition hover:bg-white/10">
          ← Home
        </Link>
      </div>
      <p className="relative mt-4 text-[11px] font-bold leading-5 text-slate-500">
        Signals are educational market analysis, not financial advice. Every signal carries a stop loss — never trade money you cannot afford to lose.
      </p>
    </section>
  );
}
