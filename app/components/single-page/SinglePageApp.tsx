"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLivePrices } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";
import {
  Faq,
  LandingBackground,
  LogoMark,
  ResultsLedger,
  usePrefersReducedMotion,
} from "../landing/LandingPage";
import HomeDashboard from "./HomeDashboard";
import LiveSignalsExperience from "../live-signals/LiveSignalsExperience";
import ResultsGeneral, { type ResultSignal } from "../live-signals/ResultsGeneral";
import ActiveSignalsRollingBar from "../signals/ActiveSignalsRollingBar";
import LiveStreamHub from "../live-stream/LiveStreamHub";
import EasyPipsShell from "../EasyPipsShell";
import ClientBrokersPage from "../brokers/BrokersPanel";
import PremiumChart from "../chart/PremiumChart";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

const TABS = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "signals", label: "Live Signals", icon: "⚡" },
  { id: "chart", label: "Chart", icon: "📊" },
  { id: "results", label: "Results", icon: "🏆" },
  { id: "stream", label: "Live Stream", icon: "📺" },
  { id: "dashboard", label: "Dashboard", icon: "▦" },
  { id: "performance", label: "Performance", icon: "📈" },
  { id: "brokers", label: "Brokers", icon: "🤝" },
  { id: "help", label: "Help", icon: "?" },
] as const;
type TabId = (typeof TABS)[number]["id"];
const TAB_IDS = TABS.map((t) => t.id) as readonly string[];

/* Old routes / in-page links open the matching tab instead of leaving
   the single page. Legal pages stay real routes. */
const ROUTE_TO_TAB: Record<string, TabId> = {
  "/": "home",
  "/live-signals": "signals",
  "/chart": "chart",
  "/live-stream": "stream",
  "/dashboard": "dashboard",
  "/performance": "performance",
  "/help-center": "help",
  "/client/brokers": "brokers",
  "/onboarding": "home",
};
const HASH_TO_TAB: Record<string, TabId> = {
  home: "home",
  "daily-brief": "home",
  "live-signals": "signals",
  signals: "signals",
  chart: "chart",
  "results-ledger": "results",
  results: "results",
  stream: "stream",
  dashboard: "dashboard",
  performance: "performance",
  brokers: "brokers",
  faq: "help",
  help: "help",
};

function tabFromLocation(): TabId {
  if (typeof window === "undefined") return "home";
  const q = new URLSearchParams(window.location.search).get("tab");
  if (q && TAB_IDS.includes(q)) return q as TabId;
  const h = window.location.hash.replace("#", "");
  if (h && HASH_TO_TAB[h]) return HASH_TO_TAB[h];
  return "home";
}

function sessionLabel(now: Date): string {
  const h = now.getUTCHours();
  if (h >= 13 && h < 21) return "New York session";
  if (h >= 8 && h < 13) return "London session";
  if (h >= 0 && h < 8) return "Asia session";
  return "Between sessions";
}

function ResultsPanel() {
  const [active, setActive] = useState<ResultSignal[]>([]);
  const [upcoming, setUpcoming] = useState<ResultSignal[]>([]);
  const [closed, setClosed] = useState<ResultSignal[]>([]);
  const [protectedSignals, setProtectedSignals] = useState<ResultSignal[]>([]);
  const [loading, setLoading] = useState(true);
  const { ticks } = useLivePrices();
  const prices = useMemo(
    () => Object.fromEntries(Object.values(ticks).map((t) => [t.symbol, t.price])),
    [ticks]
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [a, u, c] = await Promise.allSettled([
          fetch(`${API}/all-paid-signals`, { cache: "no-store" }).then((r) => r.json()),
          fetch(`${API}/upcoming-signals`, { cache: "no-store" }).then((r) => r.json()),
          fetch(`${API}/closed-signals`, { cache: "no-store" }).then((r) => r.json()),
        ]);
        if (cancelled) return;
        if (a.status === "fulfilled") {
          const j = a.value as Record<string, unknown>;
          setActive([
            ...((j.aiSignals as ResultSignal[]) || []),
            ...((j.strategyASignals as ResultSignal[]) || []),
            ...((j.strategyCSignals as ResultSignal[]) || []),
            ...((j.signals as ResultSignal[]) || []),
          ]);
        }
        if (u.status === "fulfilled") {
          const j = u.value as Record<string, unknown>;
          setUpcoming((j.upcoming as ResultSignal[]) || []);
        }
        if (c.status === "fulfilled") {
          const j = c.value as Record<string, unknown>;
          setClosed((j.closedSignals as ResultSignal[]) || (j.signals as ResultSignal[]) || []);
          setProtectedSignals((j.protectedSignals as ResultSignal[]) || []);
        }
      } catch {
        /* honest empty states in ResultsGeneral */
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    const t = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
      <ActiveSignalsRollingBar
        className="mb-4"
        signals={[...active, ...protectedSignals]}
        prices={prices}
        loading={loading}
        onSelect={() =>
          document.getElementById("results-general")?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      />
      <ResultsGeneral
        active={active}
        upcoming={upcoming}
        closed={closed}
        protectedSignals={protectedSignals}
        prices={prices}
        loading={loading}
      />
      <ResultsLedger />
    </div>
  );
}

export default function SinglePageApp({ initialTab = "home" }: { initialTab?: string } = {}) {
  const reduced = usePrefersReducedMotion();
  const [tab, setTab] = useState<TabId>(TAB_IDS.includes(initialTab) ? (initialTab as TabId) : "home");
  const [visited, setVisited] = useState<Set<TabId>>(() => new Set<TabId>(["home", "signals", ...(TAB_IDS.includes(initialTab) ? [initialTab as TabId] : [])]));
  const [now, setNow] = useState(() => new Date());
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const { ticks, live } = useLivePrices();
  const gold = ticks["XAU/USD"];

  const openTab = useCallback((next: TabId, push = true) => {
    setTab(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    if (push && typeof window !== "undefined") {
      const url = next === "home" ? "/" : `/?tab=${next}`;
      if (window.location.pathname + window.location.search !== url) {
        window.history.pushState({ tab: next }, "", url);
      }
    }
  }, []);

  /* Initial tab from ?tab= / #hash, and browser Back/Forward. */
  useEffect(() => {
    const onPop = () => {
      const t = tabFromLocation();
      setTab(t);
      setVisited((prev) => new Set(prev).add(t));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  /* Intercept internal links to old routes: open the tab, no page leave. */
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement).closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || anchor.target === "_blank") return;
      let url: URL;
      try {
        url = new URL(href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      const hashTab = url.hash ? HASH_TO_TAB[url.hash.replace("#", "")] : undefined;
      const target = hashTab || ROUTE_TO_TAB[url.pathname];
      if (!target) return; // legal / pricing etc. stay real routes
      e.preventDefault();
      openTab(target);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [openTab]);

  const onTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    openTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  const shellPage =
    tab === "performance" ? "performance" : tab === "help" ? "help-center" : "dashboard";

  const panel = (id: TabId, children: React.ReactNode) => (
    <section
      key={id}
      role="tabpanel"
      id={`ep-panel-${id}`}
      aria-labelledby={`ep-tab-${id}`}
      hidden={tab !== id}
      className={`ep-panel ep-panel-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain ${tab === id ? "flex flex-col" : "hidden"}`}
    >
      {children}
    </section>
  );

  return (
    <div className="ep-site ep-app relative isolate flex h-screen flex-col overflow-hidden bg-[#0a0a0a] text-white supports-[height:100dvh]:h-dvh">
      <LandingBackground reduced={reduced} />

      {/* Fixed header */}
      <header className="ep-site-header relative z-20 shrink-0 border-b border-neutral-300/15 bg-[#0a0a0a]/92 shadow-[0_16px_40px_-24px_rgba(0,0,0,0.9)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => openTab("home")}
            className="ep-logo flex h-11 shrink-0 items-center gap-2.5 rounded-xl pr-1 text-lg font-black tracking-tight focus-visible:outline-2 focus-visible:outline-yellow-300"
            aria-label="EasyPips AI home"
          >
            <LogoMark size={38} />
            <span>
              Easy<span className="text-yellow-300">Pips</span>{" "}
              <span className="text-neutral-300">AI</span>
            </span>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className="ep-chip border border-yellow-400/30 bg-yellow-400/[0.08]"
              aria-live="off"
              title="Live gold spot price"
            >
              <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`} />
              <span className="hidden text-[11px] font-black uppercase tracking-widest text-slate-400 sm:inline">Gold</span>
              <span
                className={`min-w-[8ch] text-right font-black tabular-nums transition-colors duration-500 ${
                  gold?.dir === 1 ? "text-emerald-300" : gold?.dir === -1 ? "text-rose-300" : "text-yellow-300"
                }`}
              >
                {gold ? `$${gold.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
              </span>
            </div>
            <span className="ep-chip hidden border border-neutral-300/20 bg-neutral-400/[0.08] text-xs text-neutral-200 md:inline-flex">
              {sessionLabel(now)}
            </span>
            {FREE_MODE && (
              <span className="ep-chip hidden border border-emerald-300/30 bg-emerald-400/10 text-xs text-emerald-300 lg:inline-flex">
                Free · no sign-up
              </span>
            )}
            <button
              type="button"
              onClick={() => openTab("stream")}
              className="ep-chip min-h-11 border border-rose-400/40 bg-rose-500/10 text-sm text-rose-200 transition hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
              <span className="hidden min-[420px]:inline">Watch Live</span><span className="min-[420px]:hidden">Live</span>
            </button>
          </div>
        </div>

        {/* Desktop / tablet tab bar */}
        <nav aria-label="EasyPips sections" className="mx-auto hidden max-w-7xl px-4 pb-2.5 sm:px-6 md:block">
          <div role="tablist" aria-label="Open a section" className="ep-tabbar">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`ep-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`ep-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => openTab(t.id)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
                className="ep-tab focus-visible:outline-2 focus-visible:outline-yellow-300"
              >
                <span aria-hidden className="hidden text-[15px] leading-none lg:inline">{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      </header>

      {/* Panels: only the open tab shows; each scrolls internally. */}
      <main className="ep-site-main relative z-10 flex min-h-0 flex-1 flex-col">
        {panel(
          "home",
          <HomeDashboard onOpenTab={openTab} reduced={reduced} />
        )}

        {/* Always mounted so new-signal / TP / SL popups fire on every tab. */}
        {panel(
          "signals",
          <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
            <LiveSignalsExperience
              isPremium={FREE_MODE}
              unlockedSignals={[]}
              onUnlocked={() => {}}
              showResults={false}
            />
          </div>
        )}

        {visited.has("chart") && panel("chart", <PremiumChart />)}

        {visited.has("results") &&
          panel("results", <ResultsPanel />)}

        {visited.has("stream") &&
          panel(
            "stream",
            <div className="mx-auto max-w-7xl px-3 py-2 sm:px-6">
              <LiveStreamHub embedded />
            </div>
          )}

        {/* One shell instance serves Dashboard / Performance / Help. */}
        {(tab === "dashboard" || tab === "performance" || tab === "help") &&
          panel(
            tab,
            <div className="mx-auto max-w-7xl px-3 py-3 sm:px-6">
              <EasyPipsShell page={shellPage} embedded />
              {tab === "help" && (
                <div className="mx-auto mt-8 max-w-4xl pb-10">
                  <h2 className="mb-4 text-center text-3xl font-black">Questions, answered straight</h2>
                  <Faq />
                  <nav aria-label="Legal" className="mt-8 flex flex-wrap justify-center gap-4 text-sm font-bold text-slate-300">
                    <Link href="/legal/disclaimer" className="transition hover:text-yellow-300">Risk disclaimer</Link>
                    <Link href="/legal/terms" className="transition hover:text-yellow-300">Terms</Link>
                    <Link href="/legal/privacy" className="transition hover:text-yellow-300">Privacy</Link>
                  </nav>
                </div>
              )}
            </div>
          )}
        {visited.has("brokers") &&
          panel(
            "brokers",
            <div className="mx-auto max-w-7xl px-3 py-3 sm:px-6">
              <ClientBrokersPage embedded />
            </div>
          )}
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="EasyPips sections"
        className="ep-bottom-nav relative z-20 shrink-0 border-t border-neutral-300/15 bg-[#0a0a0a]/96 pb-[env(safe-area-inset-bottom)] shadow-[0_-16px_40px_-24px_rgba(0,0,0,0.95)] backdrop-blur-xl md:hidden"
      >
        <div role="tablist" aria-label="Open a section" className="ep-no-scrollbar ep-fade-x flex snap-x snap-mandatory overflow-x-auto px-2 py-2">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`ep-tab-mobile-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`ep-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => openTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className="ep-bottom-tab focus-visible:outline-2 focus-visible:outline-yellow-300"
            >
              <span aria-hidden className="text-base leading-none">{t.icon}</span>
              {t.label.replace("Live ", "")}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
