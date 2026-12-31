"use client";

import Link from "next/link";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLivePrices } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";
import {
  LandingBackground,
  LogoMark,
  usePrefersReducedMotion,
} from "../landing/LandingPage";
import HomeDashboard from "./HomeDashboard";
import LiveSignalsExperience from "../live-signals/LiveSignalsExperience";
import type { ResultSignal } from "../live-signals/ResultsGeneral";
import ActiveSignalsRollingBar from "../signals/ActiveSignalsRollingBar";
import { InstallAppPanel } from "../pwa/InstallApp";
import IntroVideo from "../IntroVideo";
import { YOUTUBE_INTRO2_URL, YOUTUBE_INTRO2_VIDEO_ID } from "../../../lib/seo";

/* Heavy tabs load on first open via React.lazy (prefetched on tab
   hover/focus), not in
   the initial bundle: Chart pulls lightweight-charts + all indicators,
   Help pulls the 3k-line shell, Results/Stream/Brokers are sizable too.
   Home + Live Signals stay eager: landing view + signal popups. */
const PanelLoading = () => (
  <div className="mx-auto max-w-7xl px-3 py-10 sm:px-6" aria-busy="true">
    <div className="ep-card animate-pulse p-6 text-sm font-bold text-neutral-400">Loading…</div>
  </div>
);
const PremiumChart = lazy(() => import("../chart/PremiumChart"));
const LiveStreamHub = lazy(() => import("../live-stream/LiveStreamHub"));
const EasyPipsShell = lazy(() => import("../EasyPipsShell"));
const ClientBrokersPage = lazy(() => import("../brokers/BrokersPanel"));
const ResultsGeneral = lazy(() => import("../live-signals/ResultsGeneral"));
const ResultsLedger = lazy(() =>
  import("../landing/LandingPage").then((m) => ({ default: m.ResultsLedger }))
);
const Faq = lazy(() => import("../landing/LandingPage").then((m) => ({ default: m.Faq })));
const TAB_PREFETCH: Partial<Record<string, () => void>> = {
  chart: () => void import("../chart/PremiumChart"),
  stream: () => void import("../live-stream/LiveStreamHub"),
  help: () => void import("../EasyPipsShell"),
  brokers: () => void import("../brokers/BrokersPanel"),
  results: () => void import("../live-signals/ResultsGeneral"),
};

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

const TABS = [
  { id: "home", label: "Home" },
  { id: "signals", label: "Live Signals" },
  { id: "results", label: "Results" },
  { id: "chart", label: "Chart" },
  { id: "stream", label: "Live Stream" },
  { id: "brokers", label: "Brokers" },
  { id: "help", label: "Help" },
] as const;

const TAB_ICON_PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5",
  signals: "M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z",
  results: "M5 21V10M12 21V4M19 21v-8",
  chart: "M4 20V6M4 20h16M7 15l4-5 3 3 5-7",
  stream: "M4 5h16v12H4zM10 9l5 3-5 3V9Z",
  brokers: "M4 20V9l8-5 8 5v11M9 20v-6h6v6",
  help: "M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.8.3-.9 1-.9 1.7M12 17.5h.01M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z",
};
function TabIcon({ id, className = "h-4 w-4" }: { id: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={TAB_ICON_PATHS[id] || TAB_ICON_PATHS.home} />
    </svg>
  );
}
type TabId = (typeof TABS)[number]["id"];
const TAB_IDS = TABS.map((t) => t.id) as readonly string[];

/* Old routes / in-page links open the matching tab instead of leaving
   the single page. Legal pages stay real routes. */
const ROUTE_TO_TAB: Record<string, TabId> = {
  "/": "home",
  "/live-signals": "signals",
  "/chart": "chart",
  "/live-stream": "stream",
  "/dashboard": "home",
  "/performance": "results",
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
  dashboard: "home",
  performance: "results",
  brokers: "brokers",
  faq: "help",
  help: "help",
};

/* Removed duplicate tabs: old ?tab= links land on their replacement. */
const LEGACY_TAB_ALIAS: Record<string, TabId> = {
  dashboard: "home",
  performance: "results",
};
function normalizeTab(value?: string): TabId {
  if (value && LEGACY_TAB_ALIAS[value]) return LEGACY_TAB_ALIAS[value];
  return value && TAB_IDS.includes(value) ? (value as TabId) : "home";
}

function tabFromLocation(): TabId {
  if (typeof window === "undefined") return "home";
  const q = new URLSearchParams(window.location.search).get("tab");
  if (q) return normalizeTab(q);
  const h = window.location.hash.replace("#", "");
  if (h && HASH_TO_TAB[h]) return HASH_TO_TAB[h];
  return "home";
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
            ...((j.goldScalpSignals as ResultSignal[]) || []),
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
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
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
      <Suspense fallback={<PanelLoading />}>
      <ResultsGeneral
        active={active}
        upcoming={upcoming}
        closed={closed}
        protectedSignals={protectedSignals}
        prices={prices}
        loading={loading}
      />
      </Suspense>
      <Suspense fallback={<PanelLoading />}><ResultsLedger /></Suspense>
    </div>
  );
}

/* Grand Desk top bar: live session clocks (Sydney / London / New York),
   gold-desk open state from the real UTC clock, free-mode notice. */
function useSessionClocks() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20000);
    return () => clearInterval(t);
  }, []);
  const fmtTz = (tz: string) =>
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(now);
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  /* Spot gold trades Sun 22:00 UTC to Fri 22:00 UTC (with a daily break). */
  const goldOpen = (day === 0 && hour >= 22) || (day >= 1 && day <= 4) || (day === 5 && hour < 22);
  return { sydney: fmtTz("Australia/Sydney"), london: fmtTz("Europe/London"), newyork: fmtTz("America/New_York"), goldOpen };
}

function SessionTopbar() {
  const c = useSessionClocks();
  return (
    <div className="gd-topbar shrink-0" role="note" aria-label="Session clocks">
      <span>Sydney <b>{c.sydney}</b></span>
      <span className="hidden sm:inline">London <b>{c.london}</b></span>
      <span className="hidden md:inline">New York <b>{c.newyork}</b></span>
      <span>Gold Desk <b>{c.goldOpen ? "Open" : "Closed"}</b></span>
      {FREE_MODE && <span className="gd-top-right hidden lg:inline">All Signals <b>Free</b> — No Sign-Up</span>}
    </div>
  );
}

export default function SinglePageApp({ initialTab = "home" }: { initialTab?: string } = {}) {
  const reduced = usePrefersReducedMotion();
  const [tab, setTab] = useState<TabId>(() => normalizeTab(initialTab));
  const [visited, setVisited] = useState<Set<TabId>>(() => new Set<TabId>(["home", "signals", normalizeTab(initialTab)]));
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
    const initial = tabFromLocation();
    if (initial !== "home") {
      setTab(initial);
      setVisited((prev) => new Set(prev).add(initial));
    }
    const onPop = () => {
      const t = tabFromLocation();
      setTab(t);
      setVisited((prev) => new Set(prev).add(t));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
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
    <div className="ep-site ep-app relative isolate flex h-screen flex-col overflow-hidden bg-[#FFFDF6] text-[#211D12] supports-[height:100dvh]:h-dvh">
      <LandingBackground reduced={reduced} />
      <SessionTopbar />

      {/* Fixed header */}
      <header className="ep-site-header relative z-20 shrink-0 border-b border-[#EFE6CB] bg-[#FFFDF6]">
        <div className="mx-auto flex max-w-[1600px] flex-nowrap items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4 sm:py-4 lg:px-6">
          <button
            type="button"
            onClick={() => openTab("home")}
            className="ep-logo flex shrink-0 items-center gap-3 rounded-xl pr-1 text-left focus-visible:outline-2 focus-visible:outline-[#B8912A]"
            aria-label="FXDADY home"
          >
            <LogoMark size={58} />
            <span className="flex flex-col items-start whitespace-nowrap">
              <span className="gd-wordmark">FX<span>DADY</span></span>
              <span className="gd-tagline mt-1 hidden sm:block">Free Gold &amp; Forex Signals</span>
            </span>
          </button>
          {/* Desktop / tablet tab bar: same single line as logo + Home */}
          <nav aria-label="FXDADY sections" className="hidden min-w-0 flex-1 md:block">
            <div role="tablist" aria-label="Open a section" className="ep-tabbar ep-no-scrollbar flex-nowrap overflow-x-auto">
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
                onMouseEnter={() => TAB_PREFETCH[t.id]?.()}
                onFocus={() => TAB_PREFETCH[t.id]?.()}
                onKeyDown={(e) => onTabKeyDown(e, i)}
                className="ep-tab h-10 shrink-0 px-2.5 text-xs focus-visible:outline-2 focus-visible:outline-[#B8912A] xl:px-3.5 xl:text-[13px]"
              >
                <TabIcon id={t.id} className="hidden h-4 w-4 shrink-0 xl:block" />
                {t.label}
              </button>
            ))}
            </div>
          </nav>
          <button
            type="button"
            onClick={() => openTab("signals")}
            className="ep-btn-gold ml-1 hidden shrink-0 lg:inline-flex"
          >
            View Live Signals
          </button>
        </div>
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

        {visited.has("chart") && panel("chart", <Suspense fallback={<PanelLoading />}><PremiumChart /></Suspense>)}

        {visited.has("results") &&
          panel("results", <ResultsPanel />)}

        {visited.has("stream") &&
          panel(
            "stream",
            <div className="mx-auto max-w-7xl px-3 py-2 sm:px-6">
              <Suspense fallback={<PanelLoading />}><LiveStreamHub embedded /></Suspense>
            </div>
          )}

        {/* Shell serves Help only; Dashboard/Performance were duplicates
            of Home/Results and were removed. */}
        {tab === "help" &&
          panel(
            tab,
            <div className="mx-auto max-w-7xl px-3 py-3 sm:px-6">
              <InstallAppPanel />
              <section className="ep-glass-panel mx-auto mt-4 max-w-4xl overflow-hidden rounded-[1.75rem]" aria-label="How FXDADY works video">
                <div className="p-5 pb-4 sm:p-7 sm:pb-4">
                  <p className="text-[11px] leading-[1.4] font-black tracking-[0.14em] text-yellow-200 uppercase">Watch first</p>
                  <h2 className="mt-2 text-2xl leading-[1.2] font-black">How FXDADY works — totally free, premium indicators</h2>
                  <p className="mt-2 text-sm leading-[1.65] text-neutral-300">
                    Free signals, premium chart indicators and the honest results ledger explained.{" "}
                    <a href={YOUTUBE_INTRO2_URL} target="_blank" rel="noopener noreferrer" className="font-black text-yellow-300 underline">Watch on YouTube</a>
                  </p>
                </div>
                <IntroVideo videoId={YOUTUBE_INTRO2_VIDEO_ID} title="How FXDADY works — totally free, premium indicators" />
              </section>
              <Suspense fallback={<PanelLoading />}><EasyPipsShell page="help-center" embedded /></Suspense>
              {tab === "help" && (
                <div className="mx-auto mt-8 max-w-4xl pb-10">
                  <h2 className="mb-4 text-center text-3xl font-black">Questions, answered straight</h2>
                  <Suspense fallback={<PanelLoading />}><Faq /></Suspense>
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
              <Suspense fallback={<PanelLoading />}><ClientBrokersPage embedded /></Suspense>
            </div>
          )}
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="FXDADY sections"
        className="ep-bottom-nav relative z-20 shrink-0 border-t border-[#EFE6CB] bg-[#FFFDF6] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div role="tablist" aria-label="Open a section" className="flex px-1 py-2">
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
              onTouchStart={() => TAB_PREFETCH[t.id]?.()}
              onFocus={() => TAB_PREFETCH[t.id]?.()}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className="ep-bottom-tab focus-visible:outline-2 focus-visible:outline-[#B8912A]"
            >
              <TabIcon id={t.id} className="h-5 w-5" />
              {t.label.replace("Live ", "")}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
