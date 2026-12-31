"use client";

import Link from "next/link";
import { FREE_MODE } from "../../../lib/freeMode";
import { YOUTUBE_HANDLE, YOUTUBE_URL } from "../../../lib/seo";
import { useEffect, useMemo, useState } from "react";
import PageTopNav from "../PageTopNav";
import IntroVideo from "../IntroVideo";
import { useLivePrices } from "../../../lib/useLivePrices";

const API =
  process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

type PlatformKey = "youtube" | "facebook" | "tiktok" | "instagram" | "snapchat";

type Platform = {
  key: PlatformKey;
  name: string;
  handle: string;
  url?: string;
  color: string;
  blurb: string;
  goLive: string[];
};

const PLATFORMS: Platform[] = [
  {
    key: "youtube",
    name: "YouTube",
    handle: YOUTUBE_HANDLE,
    url: process.env.NEXT_PUBLIC_YOUTUBE_URL || YOUTUBE_URL,
    color: "#ff0033",
    blurb: "Main live desk — gold chart, signal walkthroughs and session recaps.",
    goLive: [
      "YouTube Studio → Go Live → Streaming software.",
      "Copy the stream key into OBS (Settings → Stream → YouTube).",
      "Set title, thumbnail and visibility before starting the encoder.",
    ],
  },
  {
    key: "facebook",
    name: "Facebook",
    handle: "FXDADY",
    url: process.env.NEXT_PUBLIC_FACEBOOK_URL,
    color: "#1877f2",
    blurb: "Live sessions and community updates on the FXDADY page.",
    goLive: [
      "Meta Business Suite / Page → Live video → Use stream key.",
      "Paste the Facebook stream key into OBS as a custom RTMP target or via multistream.",
      "Add title and description, then go live from Facebook once OBS is sending.",
    ],
  },
  {
    key: "tiktok",
    name: "TikTok",
    handle: "@fxdady",
    url: process.env.NEXT_PUBLIC_TIKTOK_URL,
    color: "#25f4ee",
    blurb: "Short live hits — gold levels, quick signal explainers, Q&A.",
    goLive: [
      "TikTok app → + → LIVE (live access depends on account eligibility/region).",
      "For OBS, use TikTok LIVE Studio or the RTMP key if your account provides one.",
      "Vertical 9:16 scenes work best for TikTok.",
    ],
  },
  {
    key: "instagram",
    name: "Instagram",
    handle: "@fxdady",
    url: process.env.NEXT_PUBLIC_INSTAGRAM_URL,
    color: "#e1306c",
    blurb: "Reels, stories and live Q&A with the trading desk.",
    goLive: [
      "Instagram app → + → Live, or use a professional account's live producer tools if available.",
      "Share the live to story so followers get notified.",
      "Save the replay to your profile grid afterwards.",
    ],
  },
  {
    key: "snapchat",
    name: "Snapchat",
    handle: "@fxdady",
    url: process.env.NEXT_PUBLIC_SNAPCHAT_URL,
    color: "#facc15",
    blurb: "Quick market snaps and behind-the-desk moments.",
    goLive: [
      "Snapchat is story-first: post session snaps and spotlight clips around live sessions.",
      "Use Stories to announce when the main YouTube/Facebook stream starts.",
      "Link back to the FXDADY live-stream page in your profile where possible.",
    ],
  },
];

function PlatformIcon({ platform, size = 26 }: { platform: PlatformKey; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "currentColor",
    "aria-hidden": true,
  } as const;
  switch (platform) {
    case "youtube":
      return (
        <svg {...common}><path d="M23 12s0-3.85-.46-5.58a2.9 2.9 0 0 0-2-2C18.75 4 12 4 12 4s-6.75 0-8.54.42a2.9 2.9 0 0 0-2 2C1 8.15 1 12 1 12s0 3.85.46 5.58a2.9 2.9 0 0 0 2 2C5.25 20 12 20 12 20s6.75 0 8.54-.42a2.9 2.9 0 0 0 2-2C23 15.85 23 12 23 12ZM9.75 15.57V8.43L15.5 12l-5.75 3.57Z" /></svg>
      );
    case "facebook":
      return (
        <svg {...common}><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.51 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.45 2.89h-2.33v6.99A10 10 0 0 0 22 12Z" /></svg>
      );
    case "tiktok":
      return (
        <svg {...common}><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3-.05.6-.03.88.05V9.4a6.33 6.33 0 0 0-1-.05A6.34 6.34 0 1 0 15.82 15.7V8.75a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.18Z" /></svg>
      );
    case "instagram":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth="2"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5" /><circle cx="12" cy="12" r="4.25" /><circle cx="17.4" cy="6.6" r="1.15" fill="currentColor" stroke="none" /></svg>
      );
    case "snapchat":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3.5c2.9 0 5 2.2 5 5.2 0 .9.1 1.9.4 2.7l1.7 1.1c.5.3.4 1.1-.2 1.3l-1.5.5c.2.7.6 1.3 1.2 1.7.4.3.3 1-.2 1.2-1.1.5-2.4.5-3.5 0-.5-.2-1-.3-1.6-.1l-1.3.4-1.3-.4c-.6-.2-1.1-.1-1.6.1-1.1.5-2.4.5-3.5 0-.5-.2-.6-.9-.2-1.2.6-.4 1-1 1.2-1.7l-1.5-.5c-.6-.2-.7-1-.2-1.3l1.7-1.1c.3-.8.4-1.8.4-2.7 0-3 2.1-5.2 5-5.2Z" /></svg>
      );
  }
}

type Signal = {
  id?: string;
  symbol?: string;
  pair_name?: string;
  direction?: string;
  entry?: number;
  status?: string;
  grade?: string;
  confidence?: number;
  setupScore?: number | null;
};

function nextSession(now: Date) {
  const sessions = [
    { name: "London", hourUTC: 8 },
    { name: "New York", hourUTC: 13 },
    { name: "Sydney", hourUTC: 21 },
    { name: "Tokyo", hourUTC: 0 },
  ];
  let best: { name: string; at: Date } | null = null;
  for (const s of sessions) {
    const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), s.hourUTC));
    if (at <= now) at.setUTCDate(at.getUTCDate() + 1);
    if (!best || at < best.at) best = { name: s.name, at };
  }
  return best!;
}

export default function LiveStreamHub({ embedded = false }: { embedded?: boolean } = {}) {
  const [tab, setTab] = useState<PlatformKey>("youtube");
  const [signals, setSignals] = useState<Signal[]>([]);
  const [brief, setBrief] = useState<string>("");
  const [now, setNow] = useState(() => new Date());
  const { ticks, live } = useLivePrices();
  const gold = ticks["XAU/USD"];

  const youtubeLiveId = process.env.NEXT_PUBLIC_YOUTUBE_LIVE_ID;
  const facebookLiveUrl = process.env.NEXT_PUBLIC_FACEBOOK_LIVE_URL;
  const hasEmbed = Boolean(youtubeLiveId || facebookLiveUrl);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [sigRes, briefRes] = await Promise.allSettled([
          fetch(`${API}/all-paid-signals`, { cache: "no-store" }).then((r) => r.json()),
          fetch(`${API}/daily-brief`, { cache: "no-store" }).then((r) => r.json()),
        ]);
        if (cancelled) return;
        if (sigRes.status === "fulfilled") {
          const j = sigRes.value as Record<string, unknown>;
          const all = [
            ...((j.aiSignals as Signal[]) || []),
            ...((j.strategyASignals as Signal[]) || []),
            ...((j.strategyCSignals as Signal[]) || []),
          ];
          setSignals(all.slice(0, 5));
        }
        if (briefRes.status === "fulfilled") {
          const b = briefRes.value as { headline?: string; summary?: string; sessions?: { name: string; open: boolean }[] };
          const open = (b.sessions || []).filter((s) => s.open).map((s) => s.name);
          setBrief(
            b.headline || b.summary ||
              (open.length ? `Sessions open now: ${open.join(", ")}.` : "Markets between sessions — scanner still watching.")
          );
        }
      } catch {
        /* honest empty states below */
      }
    }
    load();
    const t = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  const session = useMemo(() => nextSession(now), [now]);
  const diffMs = Math.max(0, session.at.getTime() - now.getTime());
  const countdown = `${String(Math.floor(diffMs / 3600000)).padStart(2, "0")}:${String(
    Math.floor((diffMs % 3600000) / 60000)
  ).padStart(2, "0")}:${String(Math.floor((diffMs % 60000) / 1000)).padStart(2, "0")}`;

  const active = PLATFORMS.find((p) => p.key === tab)!;

  return (
    <main className={embedded ? "px-1 py-2" : "ep-app min-h-screen px-5 py-8 sm:px-8"}>
      <div className="mx-auto max-w-7xl">
        {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTopNav />
          <nav aria-label="Live stream" className="flex flex-wrap gap-2 text-sm font-black">
            <Link href="/live-signals" className="ep-btn-ghost text-sm">Live Signals</Link>
            {FREE_MODE ? <Link href="/live-signals" className="ep-btn-ghost text-sm">Free Signals</Link> : <Link href="/pricing" className="ep-btn-ghost text-sm">Buy Coins</Link>}
            <Link href="/?tab=results" className="ep-btn-gold text-sm">Results</Link>
          </nav>
        </div>
        )}

        <header className="mt-10 flex flex-wrap items-end justify-between gap-6">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/fxdady-logo.svg" alt="FXDADY gold FX bull-and-bear logo" className="ep-bull h-20 w-20 object-contain" />
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-1 text-xs font-black uppercase tracking-widest text-rose-300">
                <span className={`h-2 w-2 rounded-full bg-rose-400 ${hasEmbed ? "animate-pulse" : ""}`} />
                {hasEmbed ? "Live hub" : "Stream hub"}
              </p>
              <h1 className="mt-2 text-4xl font-black sm:text-5xl">
                FXDADY <span className="text-yellow-300">Live Stream</span>
              </h1>
              <p className="mt-2 max-w-2xl text-slate-400">
                Watch the gold desk live across YouTube, Facebook, TikTok, Instagram and Snapchat —
                with live XAU/USD, the daily brief and latest signals right beside the stream.
              </p>
            </div>
          </div>
          <div className="ep-card px-5 py-4 text-right">
            <p className="text-xs font-black uppercase tracking-widest text-slate-400">
              XAU/USD {live ? <span className="text-emerald-300">· LIVE</span> : "· connecting"}
            </p>
            <p className={`text-3xl font-black ${gold?.dir === 1 ? "text-emerald-300" : gold?.dir === -1 ? "text-rose-300" : "text-yellow-300"}`}>
              {gold ? gold.price.toFixed(2) : "—"}
            </p>
            {gold?.bid && gold?.ask ? (
              <p className="text-xs font-bold text-slate-500">Bid {gold.bid.toFixed(2)} · Ask {gold.ask.toFixed(2)}</p>
            ) : null}
          </div>
        </header>

        {/* Platform switcher */}
        <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Stream platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.key}
              role="tab"
              aria-selected={tab === p.key}
              onClick={() => setTab(p.key)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-black transition focus-visible:outline-2 focus-visible:outline-yellow-300 ${
                tab === p.key
                  ? "border-yellow-300/60 bg-yellow-400/15 text-yellow-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:text-yellow-200"
              }`}
            >
              <span style={{ color: p.color }}><PlatformIcon platform={p.key} size={18} /></span>
              {p.name}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[2fr_1fr]">
          {/* Player */}
          <section className="ep-card overflow-hidden" aria-label={`${active.name} stream player`}>
            <div className="relative aspect-video w-full bg-black/60">
              {tab === "youtube" && youtubeLiveId ? (
                <iframe
                  title="FXDADY YouTube live stream"
                  src={`https://www.youtube.com/embed/${encodeURIComponent(youtubeLiveId)}?rel=0`}
                  className="absolute inset-0 h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : tab === "youtube" ? (
                /* No live broadcast configured: play the professional
                   introduction instead of an empty placeholder. A configured
                   live ID above always takes precedence. */
                <IntroVideo fill className="absolute inset-0" />
              ) : tab === "facebook" && facebookLiveUrl ? (
                <iframe
                  title="FXDADY Facebook live stream"
                  src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(facebookLiveUrl)}&show_text=false`}
                  className="absolute inset-0 h-full w-full"
                  allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                  <span style={{ color: active.color }}><PlatformIcon platform={active.key} size={54} /></span>
                  <p className="text-2xl font-black">
                    {active.url ? `Watch on ${active.name}` : `${active.name} coming live soon`}
                  </p>
                  <p className="max-w-md text-sm leading-6 text-slate-400">
                    {active.url
                      ? "The embedded player lights up here when a live broadcast is configured. Tap through to watch and follow on the platform."
                      : "This account is being connected. Follow the desk here the moment it goes live — no fake live badge until then."}
                  </p>
                  <p className="rounded-full border border-yellow-400/25 bg-yellow-400/10 px-4 py-1.5 text-sm font-black text-yellow-200">
                    Next session: {session.name} in {countdown}
                  </p>
                  {active.url ? (
                    <a href={active.url} target="_blank" rel="noopener noreferrer" className="ep-btn-gold text-sm">
                      Watch / Follow on {active.name} ↗
                    </a>
                  ) : (
                    <span className="ep-btn-ghost cursor-default text-sm opacity-80">Connect account</span>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <p className="font-black">{active.name} · {active.handle}</p>
                <p className="text-sm text-slate-400">{active.blurb}</p>
              </div>
              {active.url ? (
                <a href={active.url} target="_blank" rel="noopener noreferrer" className="ep-btn-gold text-sm">
                  Follow ↗
                </a>
              ) : (
                <span className="text-xs font-black uppercase tracking-widest text-slate-500">Not connected yet</span>
              )}
            </div>
          </section>

          {/* Terminal sidebar */}
          <aside className="grid content-start gap-5">
            <section className="ep-card p-5" aria-label="Daily brief">
              <h2 className="text-sm font-black uppercase tracking-widest text-yellow-300">Daily brief</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                {brief || "Loading today's brief from the live desk…"}
              </p>
              <p className="mt-3 text-xs font-bold text-slate-500">
                Next session {session.name} · {countdown} · your time{" "}
                {session.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </p>
            </section>

            <section className="ep-card p-5" aria-label="Latest signals">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-widest text-yellow-300">Latest signals</h2>
                <Link href="/live-signals" className="text-xs font-black text-emerald-300 hover:text-emerald-200">
                  Open desk →
                </Link>
              </div>
              {signals.length ? (
                <ul className="mt-3 grid gap-2">
                  {signals.map((s, i) => (
                    <li key={s.id || i} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm">
                      <span className="font-black">{s.symbol || s.pair_name || "Signal"}</span>
                      <span className={`font-black ${s.direction === "BUY" ? "text-emerald-300" : "text-rose-300"}`}>
                        {s.direction || ""}
                      </span>
                      <span className="text-slate-400">{s.entry ?? ""}</span>
                      <span className="text-xs font-bold text-slate-500">
                        {s.grade ? `Grade ${s.grade}${(s.setupScore ?? s.confidence) ? ` · Setup Score ${s.setupScore ?? s.confidence}/100` : ""}` : (s.setupScore ?? s.confidence) ? `Setup Score ${s.setupScore ?? s.confidence}/100` : s.status || ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm leading-6 text-slate-400">
                  No active signals published right now. The scanner runs every few minutes —
                  new setups pop up on the Live Signals desk automatically.
                </p>
              )}
            </section>
          </aside>
        </div>

        {/* Platform cards */}
        <section className="mt-10" aria-label="Follow FXDADY everywhere">
          <h2 className="text-2xl font-black">Follow the desk <span className="text-yellow-300">everywhere</span></h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {PLATFORMS.map((p) => (
              <article key={p.key} className="ep-card ep-card-lift p-5">
                <span style={{ color: p.color }}><PlatformIcon platform={p.key} size={34} /></span>
                <h3 className="mt-3 font-black">{p.name}</h3>
                <p className="text-xs font-bold text-slate-500">{p.handle}</p>
                <p className="mt-2 min-h-16 text-sm leading-6 text-slate-400">{p.blurb}</p>
                {p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="ep-btn-gold mt-3 w-full text-sm">
                    Watch / Follow ↗
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab(p.key)}
                    className="ep-btn-ghost mt-3 w-full text-sm"
                    aria-label={`${p.name} account not connected yet`}
                  >
                    Connect account
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>

        {/* Go live checklist */}
        <section className="ep-card mt-10 p-6" aria-label="Go live checklist">
          <h2 className="text-2xl font-black">Go Live <span className="text-emerald-300">checklist</span></h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
            One OBS scene, every platform: use a multistream service (Restream, StreamYard or OBS
            multi-output) to send the same desk to YouTube and Facebook together, then clip the best
            moments for TikTok, Instagram and Snapchat. <strong className="text-yellow-200">Never share or
            commit stream keys</strong> — they live only in OBS / your multistream dashboard, never in this website&apos;s code.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PLATFORMS.map((p) => (
              <div key={p.key} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="flex items-center gap-2 font-black">
                  <span style={{ color: p.color }}><PlatformIcon platform={p.key} size={20} /></span>
                  {p.name}
                </p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-400">
                  {p.goLive.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            ))}
            <div className="rounded-2xl border border-yellow-400/25 bg-yellow-400/[0.06] p-4">
              <p className="font-black text-yellow-200">OBS live overlay</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-300">
                <li>In OBS add a Browser Source, 1920 x 1080.</li>
                <li>URL: www.fxdady.com/live-overlay (add ?symbol=XAU/USD to spotlight gold).</li>
                <li>It shows live Entry, Stop Loss, TP1-TP3 and live profit/loss for every active signal.</li>
              </ol>
              <a href="/live-overlay" target="_blank" rel="noopener noreferrer" className="ep-btn-gold mt-3 inline-block text-sm">
                Open live overlay
              </a>
            </div>
            <div className="rounded-2xl border border-yellow-400/25 bg-yellow-400/[0.06] p-4">
              <p className="font-black text-yellow-200">Before every stream</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-300">
                <li>Open the Live Signals desk and check scanner status.</li>
                <li>Show the risk disclaimer on screen — educational only, not financial advice.</li>
                <li>Never show account logins, balances you don&apos;t want public, or stream keys.</li>
                <li>Pin the FXDADY live-stream page link in chat.</li>
              </ol>
            </div>
          </div>
        </section>

        <footer className="mt-10 border-t border-white/10 pt-6 text-xs leading-6 text-slate-500">
          Risk warning: trading gold and forex is high risk and you could lose some or all of your
          capital. FXDADY streams are educational analysis only, not financial advice, and no
          signal guarantees a profit.
        </footer>
      </div>
    </main>
  );
}
