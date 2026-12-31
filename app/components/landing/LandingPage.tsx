"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useLivePrices } from "../../../lib/useLivePrices";
import { FREE_MODE } from "../../../lib/freeMode";
import RoundedSquareSignalCard, { type CircleSignal } from "../signals/CircleSignalCard";
import ActiveSignalsRollingBar, { rollingSignalKey } from "../signals/ActiveSignalsRollingBar";
import RecentOutcomesBar from "../live-signals/RecentOutcomesBar";

/* ------------------------------------------------------------------ */
/* Data — pricing is the real FXDADY pricing. No performance stats. */
/* ------------------------------------------------------------------ */

const PACKS = [
  { name: "Starter", coins: 5, price: 7.5, priceLabel: "$7.50", tag: "Launch Offer", subtitle: "Perfect for testing FXDADY" },
  { name: "Trader", coins: 10, price: 15, priceLabel: "$15", tag: "Popular", subtitle: "Best for active traders" },
  { name: "Pro", coins: 25, price: 35, priceLabel: "$35", tag: "Best Value", subtitle: "Lower effective coin cost" },
  { name: "Elite", coins: 60, price: 75, priceLabel: "$75", tag: "Professional", subtitle: "Maximum launch discount" },
] as const;

const DEMO_PAIRS = [
  { symbol: "XAU/USD", name: "Gold", direction: "BUY", entry: "3,650.35", sl: "3,642.10", tp: "3,668.90", slDistance: 8.25, rr: 2.25, premium: true },
  { symbol: "EUR/USD", name: "Euro / Dollar", direction: "SELL", entry: "1.0842", sl: "1.0871", tp: "1.0784", slDistance: 29, rr: 2.0, premium: false },
  { symbol: "GBP/USD", name: "Pound / Dollar", direction: "BUY", entry: "1.2718", sl: "1.2683", tp: "1.2788", slDistance: 35, rr: 2.0, premium: true },
  { symbol: "BTC/USD", name: "Bitcoin", direction: "WAIT", entry: "—", sl: "—", tp: "—", slDistance: 0, rr: 0, premium: false },
] as const;

const SCAN_CHECKS = ["Trend", "Momentum", "Levels", "Risk", "Verdict"];

const SCAN_STEPS = [
  {
    title: "Trend",
    heading: "Which way is the market actually moving?",
    text: "FXDADY checks the higher-timeframe direction first, so a signal never fights the main trend just because of a small pullback.",
  },
  {
    title: "Momentum",
    heading: "Is there energy behind the move?",
    text: "Momentum checks help separate a real push from a tired drift, so entries are timed when the move still has fuel.",
  },
  {
    title: "Levels",
    heading: "Where are the key zones?",
    text: "Support, resistance and liquidity zones are mapped before any entry is considered. No clear level, no signal.",
  },
  {
    title: "Risk",
    heading: "Does the trade plan make sense?",
    text: "Entry, stop loss and take profit are planned together. If the reward does not justify the risk, the setup is skipped.",
  },
  {
    title: "Verdict",
    heading: "One clear answer: BUY, SELL or WAIT",
    text: "Every check feeds one decision card with entry, stop loss, take profit and the reasoning — including when the answer is to wait.",
  },
];

const FAQS = FREE_MODE
  ? [
      {
        q: "Are FXDADY signals really free?",
        a: "Yes. Every published signal is free and fully unlocked — entry, stop loss and take profit included. No sign-up, no login, no card. FXDADY may introduce paid options in the future, and if that day comes we will say so clearly first.",
      },
      {
        q: "Do I need an account?",
        a: "No. There is no sign-up or login. Open the live signals desk or the live stream and everything is there.",
      },
      {
        q: "What is a high-conviction signal?",
        a: "Some setups pass the full set of checks with a stronger Setup Score (quality out of 100 — not a win probability; the letter grade is based on it). They are labelled high conviction — and in free mode they cost exactly the same as every other signal: nothing.",
      },
      {
        q: "Is this financial advice?",
        a: "No. FXDADY provides educational market analysis and signal ideas, not personalised financial advice. Trading forex and gold carries substantial risk and you can lose money. Past or simulated performance does not guarantee future results.",
      },
      {
        q: "Who places the trades?",
        a: "You do. FXDADY never trades on your account. You review each signal, decide whether it fits your plan and risk tolerance, and execute it yourself with your own broker.",
      },
    ]
  : [
  {
    q: "What is an FXDADY coin?",
    a: "Coins are how you unlock signals inside FXDADY. At launch pricing, 1 coin = $1.50. You buy a coin pack once and spend coins only on the signals you choose to unlock.",
  },
  {
    q: "What is the difference between a Standard and a Premium signal?",
    a: "A Standard signal costs 1 coin and a Premium signal costs 2 coins. Premium signals are the higher-conviction setups that pass the full set of checks. Both show entry, stop loss and take profit so you can judge the plan before you trade.",
  },
  {
    q: "How does USDT payment and coin crediting work?",
    a: "Payment is manual: pay with USDT (TRC20), then submit your transaction hash on the pricing page with your Telegram username or email. Your payment is verified manually and your coins are credited to your account. Keep your transaction hash until your coins arrive, and contact support via the Help Center if anything looks wrong.",
  },
  {
    q: "Is this financial advice?",
    a: "No. FXDADY provides educational market analysis and signal ideas, not personalised financial advice. Trading forex and gold carries substantial risk and you can lose money. Past or simulated performance does not guarantee future results.",
  },
  {
    q: "Who places the trades?",
    a: "You do. FXDADY never trades on your account. You review each signal, decide whether it fits your plan and risk tolerance, and execute it yourself with your own broker.",
  },
];

/* ------------------------------ hooks ------------------------------ */

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );
}

function useRevealOnScroll() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("ep-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("ep-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function useCountUp(target: number, reduced: boolean, duration = 650) {
  const [value, setValue] = useState(target);
  const prevRef = useRef(target);
  useEffect(() => {
    if (reduced) {
      prevRef.current = target;
      return;
    }
    const from = prevRef.current;
    if (from === target) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(from + (target - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else prevRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced, duration]);
  return reduced ? target : value;
}

/* --------------------- animated landing background --------------------- */
/**
 * Full-page hooked background: gold particle network + scrolling
 * candlesticks + a glowing chart line on canvas, layered over CSS
 * aurora gradients, an animated grid and parallax glow orbs.
 * Performance: ~30fps cap, DPR capped, particle count scales with
 * viewport (light on mobile), pauses when the tab is hidden, and
 * renders nothing animated under prefers-reduced-motion.
 */
export function LandingBackground({ reduced }: { reduced: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let raf = 0;
    let running = true;
    let lastFrame = 0;
    const FRAME_MS = 1000 / 30; // cap at ~30fps

    type Particle = { x: number; y: number; vx: number; vy: number; r: number; gold: boolean };
    type Candle = { open: number; close: number; high: number; low: number };
    let particles: Particle[] = [];
    let candles: Candle[] = [];
    let scroll = 0;

    // Deterministic pseudo-random so candles look like a real chart
    // walk instead of noise, and stay stable across resizes.
    let seed = 42;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const buildCandles = (count: number) => {
      seed = 42;
      let price = 0.55;
      candles = Array.from({ length: count }, () => {
        const open = price;
        const drift = (rand() - 0.46) * 0.09;
        const close = Math.min(0.92, Math.max(0.12, open + drift));
        const high = Math.max(open, close) + rand() * 0.035;
        const low = Math.min(open, close) - rand() * 0.035;
        price = close;
        return { open, close, high, low };
      });
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, width < 640 ? 1 : 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = width < 640 ? 26 : Math.min(64, Math.floor((width * height) / 26000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.7 + 0.6,
        gold: Math.random() > 0.45,
      }));
      buildCandles(Math.ceil(width / 46) + 4);
    };

    const draw = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(draw);
      if (document.hidden || now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      ctx.clearRect(0, 0, width, height);

      /* scrolling candlesticks along the lower third */
      scroll = (scroll + 0.35) % 46;
      const chartTop = height * 0.58;
      const chartH = height * 0.36;
      const yFor = (v: number) => chartTop + (1 - v) * chartH;
      candles.forEach((c, i) => {
        const x = i * 46 - scroll + 10;
        const up = c.close >= c.open;
        const colour = up ? "52,211,153" : "251,113,133";
        ctx.strokeStyle = `rgba(${colour},0.20)`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + 9, yFor(c.high));
        ctx.lineTo(x + 9, yFor(c.low));
        ctx.stroke();
        ctx.fillStyle = `rgba(${colour},0.13)`;
        const top = yFor(Math.max(c.open, c.close));
        const bottom = yFor(Math.min(c.open, c.close));
        ctx.fillRect(x, top, 18, Math.max(3, bottom - top));
      });

      /* glowing gold chart line through candle closes */
      ctx.beginPath();
      candles.forEach((c, i) => {
        const x = i * 46 - scroll + 19;
        const y = yFor(c.close);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "rgba(250,204,21,0.34)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "rgba(250,204,21,0.55)";
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      /* cosmic gold stars + violet constellation lines */
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height) p.vy *= -1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.gold ? "rgba(250,204,21,0.75)" : "rgba(255,255,255,0.7)";
        ctx.fill();
      }
      const linkDist = width < 640 ? 90 : 120;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i];
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < linkDist * linkDist) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(255,255,255,${0.16 * (1 - distSq / (linkDist * linkDist))})`;
            ctx.stroke();
          }
        }
      }
    };

    resize();
    raf = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [reduced]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* aurora gradients */}
      <div className="ep-aurora ep-aurora-gold" />
      <div className="ep-aurora ep-aurora-emerald" />
      <div className="ep-aurora ep-aurora-violet" />
      <div className="ep-stars" />
      {/* animated grid */}
      <div className="ep-bg-grid absolute inset-0" />
      {/* parallax glow orbs (driven by --ep-px / --ep-py from pointer) */}
      <div
        className="absolute -left-32 top-[8%] h-96 w-96 rounded-full bg-yellow-400/[0.13] blur-3xl"
        style={{ transform: "translate3d(calc(var(--ep-px, 0) * 26px), calc(var(--ep-py, 0) * 18px), 0)" }}
      />
      <div
        className="absolute -right-32 top-[42%] h-[28rem] w-[28rem] rounded-full bg-cyan-400/[0.12] blur-3xl"
        style={{ transform: "translate3d(calc(var(--ep-px, 0) * -34px), calc(var(--ep-py, 0) * -22px), 0)" }}
      />
      <div
        className="absolute bottom-[-10%] left-[32%] h-80 w-80 rounded-full bg-neutral-500/[0.20] blur-3xl"
        style={{ transform: "translate3d(calc(var(--ep-px, 0) * 18px), calc(var(--ep-py, 0) * -14px), 0)" }}
      />
      {/* canvas: particles + candles + chart line */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-70" />
      {/* vignette so content always wins */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(10,10,10,0.72)_100%)]" />
    </div>
  );
}

/* ----------------------------- demo signal ----------------------------- */

function DemoCandles({ run, direction }: { run: number; direction: string }) {
  const candles = [
    { x: 18, y: 62, h: 34, up: true },
    { x: 58, y: 54, h: 42, up: true },
    { x: 98, y: 66, h: 30, up: false },
    { x: 138, y: 44, h: 48, up: true },
    { x: 178, y: 52, h: 36, up: false },
    { x: 218, y: 34, h: 52, up: true },
    { x: 258, y: 40, h: 40, up: true },
    { x: 298, y: 26, h: 46, up: direction !== "SELL" },
    { x: 338, y: 34, h: 34, up: false },
    { x: 378, y: 20, h: 44, up: direction !== "SELL" },
  ];
  return (
    <svg
      key={run}
      viewBox="0 0 420 120"
      className="mb-5 w-full"
      role="img"
      aria-label="Illustrative demo candles"
    >
      {[24, 54, 84, 112].map((y) => (
        <line key={y} x1="0" y1={y} x2="420" y2={y} stroke="rgba(255,255,255,0.06)" />
      ))}
      {candles.map((c, i) => (
        <g
          key={c.x}
          className="ep-candle"
          style={{ animationDelay: `${i * 90}ms` }}
        >
          <line
            x1={c.x + 9}
            y1={c.y - 10}
            x2={c.x + 9}
            y2={c.y + c.h + 10}
            stroke={c.up ? "#34d399" : "#fb7185"}
            strokeWidth="2"
          />
          <rect
            x={c.x}
            y={c.y}
            width="18"
            height={c.h}
            rx="3"
            fill={c.up ? "rgba(52,211,153,0.85)" : "rgba(251,113,133,0.85)"}
          />
        </g>
      ))}
    </svg>
  );
}

export function DemoSignalCard({ reduced }: { reduced: boolean }) {
  // phase: 0 scanning, 1 found, 2 revealed
  const [phase, setPhase] = useState(reduced ? 2 : 0);
  const [checksDone, setChecksDone] = useState(reduced ? SCAN_CHECKS.length : 0);
  const [run, setRun] = useState(0);
  const [pairIdx, setPairIdx] = useState(0);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const pair = DEMO_PAIRS[pairIdx];
  const effectivePhase = reduced ? 2 : phase;
  const effectiveChecks = reduced ? SCAN_CHECKS.length : checksDone;

  useEffect(() => {
    if (reduced) return;
    const reset = setTimeout(() => {
      setPhase(0);
      setChecksDone(0);
    }, 0);
    const timers = SCAN_CHECKS.map((_, i) =>
      setTimeout(() => setChecksDone(i + 1), 350 + i * 330)
    );
    const t1 = setTimeout(() => setPhase(1), 2050);
    const t2 = setTimeout(() => setPhase(2), 2700);
    return () => {
      clearTimeout(reset);
      timers.forEach(clearTimeout);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [run, pairIdx, reduced]);

  const bar = (pct: number, color: string) => (
    <div className="ep-meter">
      <div
        className={`h-full rounded-full ${color}`}
        style={{
          width: effectivePhase === 2 ? `${pct}%` : "0%",
          transition: reduced ? "none" : "width 900ms cubic-bezier(0.22,1,0.36,1) 150ms",
        }}
      />
    </div>
  );

  const onTilt = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: py * -6, y: px * 8 });
  };

  const dirColor =
    pair.direction === "BUY"
      ? "text-emerald-300"
      : pair.direction === "SELL"
        ? "text-rose-300"
        : "text-amber-300";

  return (
    <div
      onMouseMove={onTilt}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      style={{
        transform: `perspective(900px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        transition: reduced ? "none" : "transform 180ms ease-out",
      }}
      className="ep-glow-pulse relative rounded-[1.75rem] border border-yellow-300/25 bg-white/[0.045] p-6 backdrop-blur"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="ep-live-dot h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
          <p className="text-xs font-black uppercase tracking-widest text-slate-300">
            {pair.symbol} · {pair.name}
          </p>
        </div>
        <span className="rounded-full border border-yellow-400/30 bg-yellow-400/10 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-yellow-300">
          Demo signal — illustrative only
        </span>
      </div>

      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Choose a demo pair">
        {DEMO_PAIRS.map((p, i) => (
          <button
            key={p.symbol}
            type="button"
            onClick={() => setPairIdx(i)}
            aria-pressed={pairIdx === i}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${
              pairIdx === i
                ? "border-yellow-300 bg-yellow-400 text-black"
                : "border-white/15 text-slate-300 hover:border-yellow-300/50 hover:text-yellow-300"
            }`}
          >
            {p.symbol}
          </button>
        ))}
      </div>

      <DemoCandles run={run * 10 + pairIdx} direction={pair.direction} />

      <div aria-live="polite">
        {effectivePhase < 2 ? (
          <div>
            <p className="text-2xl font-black text-slate-100">
              {effectivePhase === 0 ? "Running AI scan…" : "Signal found — building the plan…"}
            </p>
            <ul className="mt-4 space-y-2">
              {SCAN_CHECKS.map((check, i) => {
                const done = effectiveChecks > i;
                return (
                  <li
                    key={check}
                    className={`flex items-center gap-2.5 text-sm font-bold transition-all duration-300 ${
                      done ? "text-emerald-300" : "text-slate-500"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] transition-all duration-300 ${
                        done
                          ? "scale-110 border-emerald-400 bg-emerald-400/20"
                          : "border-white/20"
                      }`}
                    >
                      {done ? "Done" : ""}
                    </span>
                    {check} check{done ? " — passed" : ""}
                  </li>
                );
              })}
            </ul>
            <div className="ep-meter relative mt-5">
              <div className="ep-scan-bar absolute inset-y-0 w-1/4 rounded-full bg-gradient-to-r from-yellow-300 to-emerald-400" />
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <p className={`text-4xl font-black ${dirColor}`}>{pair.direction}</p>
              <p className="rounded-full bg-yellow-400/15 px-3 py-1 text-xs font-black text-yellow-300">
                {pair.direction === "WAIT"
                  ? "No trade — checks not met"
                  : FREE_MODE
                    ? pair.premium ? "High conviction · Free" : "Free signal"
                    : pair.premium ? "Premium · 2 coins" : "Standard · 1 coin"}
              </p>
            </div>

            {pair.direction === "WAIT" ? (
              <p className="mt-4 leading-7 text-slate-300">
                The honest answer is sometimes to wait. FXDADY shows WAIT
                instead of forcing a trade when the checks do not line up.
              </p>
            ) : (
              <>
                <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: "Entry", value: pair.entry, cls: "text-white" },
                    { label: "Stop Loss", value: pair.sl, cls: "text-rose-300" },
                    { label: "Take Profit", value: pair.tp, cls: "text-emerald-300" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-black/30 px-2 py-3">
                      <dt className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                        {item.label}
                      </dt>
                      <dd className={`mt-1 text-base font-black tabular-nums sm:text-lg ${item.cls}`}>
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-5 space-y-3 text-xs font-bold text-slate-300">
                  <div>
                    <div className="mb-1 flex justify-between">
                      <span>Checks passed</span>
                      <span className="text-yellow-300">5 / 5 illustrative</span>
                    </div>
                    {bar(100, "bg-gradient-to-r from-yellow-300 to-emerald-400")}
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between">
                      <span>Reward vs risk</span>
                      <span className="text-emerald-300">{pair.rr.toFixed(2)} : 1 planned</span>
                    </div>
                    {bar(Math.min(100, pair.rr * 36), "bg-emerald-400")}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Example layout only — not a real signal or a recommendation.
        </p>
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="shrink-0 rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
        >
          Run AI scan
        </button>
      </div>
    </div>
  );
}

/* ------------------------- real API: live ticker ------------------------- */

const API =
  process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

async function fetchJson(path: string, timeoutMs = 20000): Promise<unknown> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API}${path}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(id);
  }
}

type PriceItem = { symbol: string; price: number; dir: -1 | 0 | 1 };

export function Ticker({ reduced }: { reduced: boolean }) {
  const { ticks, live } = useLivePrices();
  const items: PriceItem[] = ["XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD"]
    .filter((sym) => ticks[sym])
    .map((sym) => ({ symbol: sym, price: ticks[sym].price, dir: ticks[sym].dir }));
  const state = items.length ? "live" : "loading";
  const goldTick = ticks["XAU/USD"];
  const updatedAt = goldTick ? new Date(goldTick.ts) : null;

  const rowItems = items.length ? [...items, ...items, ...items, ...items] : [];
  const row = (ariaHidden: boolean) => (
    <div aria-hidden={ariaHidden || undefined} className="flex shrink-0 items-center">
      {rowItems.map((item, i) => (
        <span
          key={`${item.symbol}-${i}-${ariaHidden ? "b" : "a"}`}
          className="flex items-center gap-2 px-5 text-sm font-bold whitespace-nowrap"
        >
          <span className="text-slate-300">{item.symbol}</span>
          {/* No key on the price: remounting it every tick restarted the
              flash animation and flickered. Colour now transitions gently
              only when direction changes, width is reserved so the moving
              ticker track never jumps. */}
          <span
            className={`inline-block min-w-[8ch] rounded px-1 text-right tabular-nums transition-colors duration-500 ${
              item.dir > 0
                ? "text-emerald-300"
                : item.dir < 0
                  ? "text-rose-300"
                  : "text-white"
            }`}
          >
            {item.price.toFixed(item.price >= 100 ? 2 : item.price >= 10 ? 3 : 5)}
          </span>
          <span
            aria-hidden="true"
            className={`inline-block w-3 text-center transition-colors duration-500 ${
              item.dir < 0 ? "text-rose-400" : item.dir > 0 ? "text-emerald-400" : "text-slate-600"
            }`}
          >
            {item.dir < 0 ? "▾" : item.dir > 0 ? "▴" : "·"}
          </span>
        </span>
      ))}
    </div>
  );

  return (
    <section aria-label="Live prices from the FXDADY API" className="border-y border-neutral-300/15 bg-[#000000]/80 backdrop-blur">
      <div className="ep-ticker ep-fade-x relative flex h-12 items-center overflow-hidden">
        {state === "live" ? (
          <div className={`flex w-max ${reduced ? "" : "ep-ticker-track"}`}>
            {row(false)}
            {row(true)}
          </div>
        ) : state === "loading" ? (
          <div className="flex items-center justify-center gap-3 px-5" aria-live="polite">
            {[0, 1, 2].map((i) => (
              <span key={i} className="ep-skeleton h-8 w-36 rounded-full" />
            ))}
            <span className="sr-only">Loading live prices…</span>
          </div>
        ) : (
          <p className="px-5 text-center text-sm font-bold text-amber-300" aria-live="polite">
            Live feed unavailable — retrying…
          </p>
        )}
      </div>
      <p className="sr-only">
        {state === "live" && updatedAt
          ? `${live ? "● LIVE" : "○"} spot ticks · Updated ${updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
          : "Live pairs from the FXDADY API"}
      </p>
    </section>
  );
}

function ScanStory() {
  const [active, setActive] = useState(0);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.step ?? 0);
            setActive(idx);
          }
        });
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    stepRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const progress = ((active + 1) / SCAN_STEPS.length) * 100;

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <div className="rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-xs font-black uppercase tracking-widest text-yellow-300">
              AI market scan
            </p>
            <p className="text-xs font-bold text-slate-400">
              Step {active + 1} / {SCAN_STEPS.length} · {SCAN_STEPS[active].title}
            </p>
          </div>

          <svg viewBox="0 0 520 260" className="w-full" role="img" aria-label="Illustrative chart showing the scan steps">
            {[40, 90, 140, 190, 240].map((y) => (
              <line key={y} x1="0" y1={y} x2="520" y2={y} stroke="rgba(255,255,255,0.06)" />
            ))}
            {/* resistance / support zones appear at Levels step */}
            <rect x="0" y="28" width="520" height="34" fill="rgba(251,113,133,0.14)" opacity={active >= 2 ? 1 : 0} style={{ transition: "opacity 600ms ease" }} />
            <rect x="0" y="198" width="520" height="34" fill="rgba(52,211,153,0.14)" opacity={active >= 2 ? 1 : 0} style={{ transition: "opacity 600ms ease" }} />
            <text x="10" y="50" fill="#fda4af" fontSize="12" fontWeight="700" opacity={active >= 2 ? 1 : 0} style={{ transition: "opacity 600ms ease" }}>
              Resistance
            </text>
            <text x="10" y="220" fill="#6ee7b7" fontSize="12" fontWeight="700" opacity={active >= 2 ? 1 : 0} style={{ transition: "opacity 600ms ease" }}>
              Support
            </text>
            {/* trend line */}
            <line x1="20" y1="215" x2="500" y2="70" stroke="rgba(250,204,21,0.65)" strokeWidth="2" strokeDasharray="7 7" opacity={active >= 0 ? 1 : 0} style={{ transition: "opacity 600ms ease" }} />
            {/* price path draws with progress */}
            <polyline
              points="20,215 90,190 150,205 215,150 280,168 345,112 410,128 500,66"
              fill="none"
              stroke="#34d399"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={100}
              strokeDasharray={100}
              strokeDashoffset={100 - progress}
              style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)" }}
            />
            {/* entry / SL / TP markers at Risk + Verdict */}
            <g opacity={active >= 3 ? 1 : 0} style={{ transition: "opacity 600ms ease" }}>
              <line x1="345" y1="112" x2="500" y2="112" stroke="#facc15" strokeDasharray="4 5" />
              <text x="420" y="104" fill="#fde047" fontSize="12" fontWeight="700">Entry</text>
              <line x1="345" y1="168" x2="500" y2="168" stroke="#fb7185" strokeDasharray="4 5" />
              <text x="408" y="160" fill="#fda4af" fontSize="12" fontWeight="700">Stop loss</text>
              <line x1="345" y1="48" x2="500" y2="48" stroke="#34d399" strokeDasharray="4 5" />
              <text x="398" y="40" fill="#6ee7b7" fontSize="12" fontWeight="700">Take profit</text>
            </g>
            {active === SCAN_STEPS.length - 1 && (
              <g>
                <rect x="372" y="196" width="128" height="44" rx="14" fill="rgba(255,255,255,0.28)" stroke="rgba(52,211,153,0.6)" />
                <text x="436" y="224" textAnchor="middle" fill="#6ee7b7" fontSize="19" fontWeight="900">
                  VERDICT
                </text>
              </g>
            )}
          </svg>

          <div className="ep-meter mt-4" aria-hidden="true">
            <div
              className="h-full rounded-full bg-gradient-to-r from-yellow-300 to-emerald-400"
              style={{ width: `${progress}%`, transition: "width 600ms cubic-bezier(0.22,1,0.36,1)" }}
            />
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Illustrative chart for explaining the process — not market data.
          </p>
        </div>
      </div>

      <div className="space-y-5">
        {SCAN_STEPS.map((step, i) => (
          <div
            key={step.title}
            data-step={i}
            ref={(el) => {
              stepRefs.current[i] = el;
            }}
            className={`rounded-[1.5rem] border p-6 transition-all duration-500 ${
              active === i
                ? "border-yellow-300/50 bg-yellow-400/[0.07] shadow-[0_18px_50px_-24px_rgba(250,204,21,0.45)]"
                : "border-white/10 bg-white/[0.03] opacity-70"
            }`}
          >
            <p className="text-xs font-black uppercase tracking-widest text-yellow-300">
              {String(i + 1).padStart(2, "0")} · {step.title}
            </p>
            <h3 className="mt-2 text-2xl font-black">{step.heading}</h3>
            <p className="mt-2 leading-7 text-slate-300">{step.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------- coin calculator --------------------------- */

function CoinCalculator({ reduced }: { reduced: boolean }) {
  const [packIdx, setPackIdx] = useState(1);
  const pack = PACKS[packIdx];
  const standard = useCountUp(pack.coins, reduced);
  const premium = useCountUp(Math.floor(pack.coins / 2), reduced);
  const costPerCoin = useCountUp(pack.price / pack.coins, reduced);

  return (
    <div className="rounded-[1.75rem] border border-yellow-300/25 bg-white/[0.04] p-6 sm:p-8">
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h3 className="text-2xl font-black">What does a pack actually unlock?</h3>
          <p className="mt-2 text-slate-300">
            Standard signal = 1 coin. Premium signal = 2 coins. Pick a pack and
            see exactly what you get — no surprises.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3" role="group" aria-label="Choose a coin pack">
            {PACKS.map((p, i) => (
              <button
                key={p.name}
                type="button"
                onClick={() => setPackIdx(i)}
                aria-pressed={packIdx === i}
                className={`rounded-2xl border px-4 py-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${
                  packIdx === i
                    ? "border-yellow-300 bg-yellow-400/15 shadow-[0_14px_40px_-18px_rgba(250,204,21,0.6)]"
                    : "border-white/10 bg-black/30 hover:border-yellow-300/40"
                }`}
              >
                <span className="block text-sm font-black">{p.name}</span>
                <span className="mt-1 block text-xs font-bold text-slate-400">
                  {p.coins} coins · {p.priceLabel}
                </span>
              </button>
            ))}
          </div>
        </div>

        <dl className="grid content-center gap-3 text-center">
          <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-4">
            <dt className="text-xs font-black uppercase tracking-wider text-slate-400">
              Standard signals unlocked
            </dt>
            <dd className="mt-1 text-4xl font-black text-yellow-300 tabular-nums">
              {Math.round(standard)}
            </dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-4">
            <dt className="text-xs font-black uppercase tracking-wider text-slate-400">
              Or Premium signals unlocked
            </dt>
            <dd className="mt-1 text-4xl font-black text-emerald-300 tabular-nums">
              {Math.round(premium)}
            </dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-4">
            <dt className="text-xs font-black uppercase tracking-wider text-slate-400">
              Effective cost per coin
            </dt>
            <dd className="mt-1 text-4xl font-black tabular-nums">
              ${costPerCoin.toFixed(2)}
            </dd>
          </div>
          <p className="text-xs text-slate-500">
            {pack.name} pack: {pack.coins} coins for {pack.priceLabel}. Mix
            Standard and Premium unlocks however you like.
          </p>
        </dl>
      </div>
    </div>
  );
}

/* --------------------------------- FAQ --------------------------------- */

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="space-y-3">
      {FAQS.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035]">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-black transition hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-300"
            >
              <span>{item.q}</span>
              <span
                aria-hidden="true"
                className="text-2xl leading-none text-yellow-300 transition-transform duration-300"
                style={{ transform: isOpen ? "rotate(45deg)" : "rotate(0deg)" }}
              >
                +
              </span>
            </button>
            <div className={`ep-faq-panel ${isOpen ? "ep-open" : ""}`}>
              <div>
                <p className="px-5 pb-5 leading-7 text-slate-300">{item.a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------- scroll progress ------------------------- */

function ScrollProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-gradient-to-r from-yellow-300 via-neutral-400 to-cyan-300"
      style={{ transform: `scaleX(${progress})` }}
    />
  );
}

/* --------------------------- magnetic CTA --------------------------- */

function MagneticLink({
  href,
  children,
  className,
  reduced,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  reduced: boolean;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  return (
    <Link
      ref={ref}
      href={href}
      onMouseMove={(e) => {
        if (reduced || !ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        setOffset({
          x: (e.clientX - rect.left - rect.width / 2) * 0.18,
          y: (e.clientY - rect.top - rect.height / 2) * 0.28,
        });
      }}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      style={{
        transform: `translate(${offset.x}px, ${offset.y}px)`,
        transition: reduced ? "none" : "transform 160ms ease-out",
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

/* ---------------------------- word reveal ---------------------------- */

function WordReveal({ text }: { text: string }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={`${word}-${i}`}>
          <span
            className="ep-word"
            style={{ "--ep-delay": `${i * 70}ms` } as CSSProperties}
          >
            {word}
          </span>{" "}
        </span>
      ))}
    </>
  );
}

/* --------------------------- session clock --------------------------- */

const SESSIONS = [
  { name: "Sydney", openUtc: 21, closeUtc: 6 },
  { name: "Tokyo", openUtc: 0, closeUtc: 9 },
  { name: "London", openUtc: 8, closeUtc: 17 },
  { name: "New York", openUtc: 13, closeUtc: 22 },
];

function sessionOpen(openUtc: number, closeUtc: number, hourUtc: number) {
  return openUtc < closeUtc
    ? hourUtc >= openUtc && hourUtc < closeUtc
    : hourUtc >= openUtc || hourUtc < closeUtc;
}

export function SessionClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  if (!now) return null;
  const hourUtc = now.getUTCHours() + now.getUTCMinutes() / 60;
  return (
    <div
      data-reveal
      className="ep-reveal rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-2xl font-black">Which sessions are open right now?</h3>
        <p className="rounded-full border border-white/10 bg-black/30 px-4 py-1.5 text-sm font-black tabular-nums">
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}{" "}
          your time
        </p>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SESSIONS.map((s) => {
          const open = sessionOpen(s.openUtc, s.closeUtc, hourUtc);
          return (
            <div
              key={s.name}
              className={`rounded-2xl border px-4 py-4 text-center transition ${
                open
                  ? "border-emerald-400/50 bg-emerald-400/[0.08]"
                  : "border-white/10 bg-black/30 opacity-70"
              }`}
            >
              <p className="flex items-center justify-center gap-2 font-black">
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 rounded-full ${open ? "ep-live-dot bg-emerald-400" : "bg-slate-600"}`}
                />
                {s.name}
              </p>
              <p className={`mt-1 text-sm font-black ${open ? "text-emerald-300" : "text-slate-400"}`}>
                {open ? "Open" : "Closed"}
              </p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                {String(s.openUtc).padStart(2, "0")}:00–{String(s.closeUtc).padStart(2, "0")}:00 UTC
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-5 text-slate-500">
        Approximate standard session hours in UTC — exact open/close times shift
        with daylight saving. Gold is typically most active when London and New
        York overlap.
      </p>
    </div>
  );
}

/* ----------------------------- risk slider ----------------------------- */

export function RiskSlider() {
  const [balance, setBalance] = useState(1000);
  const [riskPct, setRiskPct] = useState(1);
  const riskAmount = (balance * riskPct) / 100;
  // Illustrative gold maths: $1 move on 0.01 lot ≈ $1. Demo SL distance $8.25.
  const slDistance = 8.25;
  const lots = Math.max(0.01, riskAmount / (slDistance * 100));
  const reward = riskAmount * 2.25;

  return (
    <div
      data-reveal
      className="ep-reveal rounded-[1.75rem] border border-yellow-300/25 bg-white/[0.04] p-6 sm:p-8"
    >
      <h3 className="text-2xl font-black">Feel the risk before you take it</h3>
      <p className="mt-2 max-w-2xl leading-7 text-slate-300">
        Drag the sliders. This uses the demo gold signal above (stop loss
        $8.25 away, reward 2.25× risk) to show how position size follows from
        the risk you choose — the maths every signal plan should make clear.
      </p>
      <div className="mt-7 grid gap-8 lg:grid-cols-2">
        <div className="space-y-6">
          <div>
            <label htmlFor="ep-balance" className="flex justify-between text-sm font-black">
              <span>Account balance</span>
              <span className="text-yellow-300 tabular-nums">${balance.toLocaleString()}</span>
            </label>
            <input
              id="ep-balance"
              type="range"
              min={100}
              max={10000}
              step={100}
              value={balance}
              onChange={(e) => setBalance(Number(e.target.value))}
              className="ep-range mt-3 w-full"
            />
          </div>
          <div>
            <label htmlFor="ep-risk" className="flex justify-between text-sm font-black">
              <span>Risk per trade</span>
              <span className="text-yellow-300 tabular-nums">{riskPct.toFixed(1)}%</span>
            </label>
            <input
              id="ep-risk"
              type="range"
              min={0.5}
              max={5}
              step={0.5}
              value={riskPct}
              onChange={(e) => setRiskPct(Number(e.target.value))}
              className="ep-range mt-3 w-full"
            />
            <p className="mt-2 text-xs text-slate-500">
              Many traders risk 0.5–2% per trade. Higher is not better — it just
              ends accounts faster.
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-3 content-center gap-3 text-center">
          <div className="rounded-2xl border border-rose-400/30 bg-rose-400/[0.07] px-2 py-4">
            <dt className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              You risk
            </dt>
            <dd className="mt-1 text-xl font-black text-rose-300 tabular-nums sm:text-2xl">
              ${riskAmount.toFixed(0)}
            </dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/30 px-2 py-4">
            <dt className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Lot size
            </dt>
            <dd className="mt-1 text-xl font-black tabular-nums sm:text-2xl">
              {lots.toFixed(2)}
            </dd>
          </div>
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.07] px-2 py-4">
            <dt className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Target gain
            </dt>
            <dd className="mt-1 text-xl font-black text-emerald-300 tabular-nums sm:text-2xl">
              ${reward.toFixed(0)}
            </dd>
          </div>
          <p className="col-span-3 text-xs text-slate-500">
            Illustrative calculation only, based on the demo signal. Broker
            contract sizes vary — always confirm with your broker.
          </p>
        </dl>
      </div>
    </div>
  );
}

function spotlightProps() {
  return {
    onMouseMove: (e: ReactMouseEvent<HTMLElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
    },
  };
}

/* --------------------------- logo mark (SVG) --------------------------- */

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <Image
      src="/fxdady-logo.svg"
      unoptimized
      alt="FXDADY gold FX bull-and-bear logo"
      width={Math.round(size*1.38)}
      height={size}
      sizes={`${size}px`}
      className="shrink-0 object-contain drop-shadow-[0_0_14px_rgba(250,204,21,0.45)]"
    />
  );
}

/* ------------------------ real API: system status ------------------------ */

type SystemStatus = {
  status?: string;
  database?: string;
  totalSignals?: number;
  activeSignals?: number;
  engineHealth?: { status?: string; pairs_configured?: number };
};

export function SystemStatusPill({ unified = false }: { unified?: boolean } = {}) {
  const chip = unified ? "ep-hero-gold" : "";
  const [data, setData] = useState<SystemStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const json = (await fetchJson("/system-status")) as SystemStatus;
        if (!cancelled) {
          setData(json);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    load();
    const poll = setInterval(load, 60000);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, []);

  if (failed && !data) {
    return (
      <p className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-black ${unified ? chip : "border-amber-400/30 bg-amber-400/10 text-amber-300"}`}>
        <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
        API status unavailable — retrying
      </p>
    );
  }
  if (!data) {
    return (
      <p className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-black ${unified ? chip : "border-white/10 bg-white/[0.04] text-slate-400"}`}>
        <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400" aria-hidden="true" />
        Checking live system status…
      </p>
    );
  }

  const engineOk = data.engineHealth?.status === "running" || data.engineHealth?.status === "ok";
  const pairs = data.engineHealth?.pairs_configured;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-black">
      <span className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 ${unified ? chip : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"}`}>
        <span className="ep-live-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
        API connected
      </span>
      {typeof pairs === "number" && (
        <span className={`rounded-full border px-3.5 py-1.5 ${unified ? chip : "border-white/10 bg-white/[0.04] text-slate-300"}`}>
          {pairs} pairs configured
        </span>
      )}
      <span className={`rounded-full border px-3.5 py-1.5 ${unified ? chip : "border-white/10 bg-white/[0.04] text-slate-300"}`}>
        Active signals: {data.activeSignals ?? 0}
      </span>
      {String(data.database || "").includes("local-sqlite") && (
        <span className={`rounded-full border px-3.5 py-1.5 ${unified ? chip : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"}`}>
          Signals saving in FXDADY own setup 
        </span>
      )}
      <span
        className={`rounded-full border px-3.5 py-1.5 ${
          unified
            ? chip
            : engineOk
              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              : "border-amber-400/30 bg-amber-400/10 text-amber-300"
        }`}
      >
        Scanner: {engineOk ? "running" : "warming up"}
      </span>
    </div>
  );
}

/* ------------------------ real API: live signals ------------------------ */

type LiveSignal = CircleSignal;

export function LiveSignalsSection() {
  const [signals, setSignals] = useState<LiveSignal[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [highlight, setHighlight] = useState<string>("");
  const { ticks } = useLivePrices();

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const json = (await fetchJson("/all-paid-signals")) as Record<string, unknown>;
        const merged = [
          ...((json.strategyASignals as LiveSignal[]) || []),
          ...((json.strategyCSignals as LiveSignal[]) || []),
          ...((json.goldScalpSignals as LiveSignal[]) || []),
          ...((json.desk1Signals as LiveSignal[]) || []),
          ...((json.desk2Signals as LiveSignal[]) || []),
          ...((json.aiSignals as LiveSignal[]) || []),
        ].filter(
          (s, i, arr) =>
            arr.findIndex((x) => String(x.id || `${x.symbol}-${x.direction}-${x.entry}`) === String(s.id || `${s.symbol}-${s.direction}-${s.entry}`)) === i
        );
        const active = merged.filter((s) =>
          ["ACTIVE", "LIVE", ""].includes(String(s.status || "").toUpperCase())
        );
        if (active.length) {
          if (!cancelled) {
            setSignals(active.slice(0, 6));
            setUnavailable(false);
          }
          return;
        }
        const up = (await fetchJson("/upcoming-signals")) as { upcoming?: LiveSignal[] };
        if (!cancelled) {
          setSignals((up.upcoming || []).slice(0, 6));
          setUnavailable(false);
        }
      } catch {
        if (!cancelled) {
          setSignals([]);
          setUnavailable(true);
        }
      }
    };
    load();
    const poll = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, []);

  return (
    <section id="live-signals" className="scroll-mt-24 px-5 pb-20 sm:px-8" aria-label="Live signals">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Live from the FXDADY API"
          title={
            <>
              Signals published{" "}
              <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">
                right now
              </span>
            </>
          }
        >
          This section reads the real FXDADY signal feed. If nothing is
          published, it says so — no filler, no fake signals.
        </SectionHeading>

        {signals === null ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {[0, 1, 2].map((i) => (
              <div key={i} className="mx-auto aspect-square w-[min(92vw,360px)] animate-pulse rounded-full border border-white/10 bg-white/[0.04]" />
            ))}
            <span className="sr-only">Loading live signals…</span>
          </div>
        ) : signals.length === 0 ? (
          <div
            data-reveal
            className="ep-reveal mx-auto max-w-2xl rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-8 text-center"
          >
            <p className="text-2xl font-black">No live signals published right now</p>
            <p className="mt-3 leading-7 text-slate-300">
              {unavailable
                ? FREE_MODE ? "The signal feed is not responding at the moment. The scanner only publishes when a setup passes every check — check the live desk for the next free signal." : "The signal feed is not responding at the moment. The scanner only publishes when a setup passes every check — check the live desk, or unlock the next Premium signal when it lands."
                : FREE_MODE ? "The scanner only publishes when a setup passes every check. Check the live desk for the next free signal." : "The scanner only publishes when a setup passes every check. Check the live desk, or unlock the next Premium signal when it lands."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/live-signals"
                className="rounded-2xl bg-yellow-400 px-6 py-3.5 font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                Open live signals desk
              </Link>
              <Link
                href={FREE_MODE ? "/live-stream" : "/pricing"}
                className="rounded-2xl border border-white/15 px-6 py-3.5 font-black transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                {FREE_MODE ? "Watch live stream" : "Get coins ready"}
              </Link>
            </div>
          </div>
        ) : (
          <>
          <ActiveSignalsRollingBar
            className="mb-8"
            signals={signals}
            prices={Object.fromEntries(Object.values(ticks).map((tick) => [tick.symbol, tick.price]))}
            onSelect={(s) => {
              const key = rollingSignalKey(s);
              setHighlight(key);
              document.getElementById(`home-signal-${CSS.escape(key)}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              window.setTimeout(() => setHighlight(""), 4000);
            }}
          />
          <div className="grid gap-5 xl:grid-cols-2">
            {signals.map((s, i) => {
              const upcoming = String(s.status || "").toUpperCase() === "UPCOMING";
              const symbol = String(s.symbol || s.pair || s.pair_name || "");
              return (
                <RoundedSquareSignalCard
                  key={String(s.id ?? `${symbol}-${i}`)}
                  id={`home-signal-${rollingSignalKey(s)}`}
                  highlighted={highlight === rollingSignalKey(s)}
                  s={s}
                  index={i}
                  variant={upcoming ? "upcoming" : "active"}
                  livePrice={ticks[symbol]?.price ?? null}
                  countdownLabel={
                    upcoming && s.scheduled_publish_time
                      ? `Publishes ${new Date(s.scheduled_publish_time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}`
                      : undefined
                  }
                  footer={
                    <Link
                      href="/live-signals"
                      className="block rounded-full bg-yellow-400 px-4 py-2 text-center text-sm font-black text-black transition hover:bg-yellow-300"
                    >
                      {FREE_MODE ? "Open in the live desk — free" : "Open in the live desk"}
                    </Link>
                  }
                />
              );
            })}
          </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ------------------------- real API: news strip ------------------------- */

type NewsEvent = { time?: string; currency?: string; event?: string; impact?: string };

export function NewsStrip() {
  const [events, setEvents] = useState<NewsEvent[] | null>(null);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchJson("/news-calendar")
      .then((json) => {
        const payload = json as { events?: NewsEvent[]; isLive?: boolean };
        if (!cancelled) {
          setEvents((payload.events ?? []).slice(0, 5));
          setIsLive(Boolean(payload.isLive));
        }
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);


  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="News calendar">
      <div className="mx-auto max-w-7xl">
        <div
          data-reveal
          className="ep-reveal rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-2xl font-black">
              News that can move gold{" "}
              <span className={`align-middle text-xs font-black uppercase tracking-widest ${isLive ? "text-emerald-300" : "text-yellow-300"}`}>
                {isLive ? "· Live" : "· Connecting"}
              </span>
            </h3>
            <Link href="/news-calendar" className="text-sm font-black text-yellow-300 hover:text-yellow-200">
              Full calendar →
            </Link>
          </div>
          {events === null ? (
            <div className="mt-6 space-y-3" aria-live="polite">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-white/[0.06]" />
              ))}
              <span className="sr-only">Loading news calendar…</span>
            </div>
          ) : events.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-yellow-300/25 bg-black/40 px-4 py-5 text-center">
              <p className="font-black text-yellow-200">Live news calendar connecting</p>
              <p className="mt-1 text-sm text-slate-400">
                No events shown rather than fake ones — check{" "}
                <a href="https://www.forexfactory.com/calendar" target="_blank" rel="noreferrer" className="font-black text-yellow-300 hover:text-yellow-200">
                  ForexFactory
                </a>{" "}
                for release times.
              </p>
            </div>
          ) : (
            <ul className="mt-6 divide-y divide-white/[0.07]">
              {events.map((e, i) => (
                <li key={`${e.event}-${i}`} className="flex flex-wrap items-center gap-3 py-3.5">
                  <span className="w-14 font-black tabular-nums text-slate-300">{e.time ?? "—"}</span>
                  <span className="rounded-md bg-white/[0.07] px-2 py-0.5 text-xs font-black">
                    {e.currency ?? ""}
                  </span>
                  <span className="flex-1 font-bold text-slate-200">{e.event ?? ""}</span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-black ${
                      (e.impact ?? "").toLowerCase() === "high"
                        ? "bg-rose-400/15 text-rose-300"
                        : "bg-amber-400/15 text-amber-300"
                    }`}
                  >
                    {e.impact ?? ""} impact
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-500">
            {isLive
              ? "Live economic calendar via ForexFactory, times in UTC. Confirm release times against your broker clock before trading news."
              : "Live feed reconnecting — no sample events are shown. Check ForexFactory before trading news."}
          </p>
        </div>
      </div>
    </section>
  );
}


/* ------------- competitor-beating sections (honest by design) ------------- */

const VIP_BENCHMARKS = [
  { label: "Typical gold VIP", price: 59.99 },
  { label: "Typical forex + gold VIP", price: 74.99 },
  { label: "Premium gold VIP", price: 199.99 },
] as const;

export function ComparisonSection() {
  const rows = FREE_MODE
    ? [
        ["How you pay", "You don't — signals are free", "Monthly subscription, used or not"],
        ["Starting cost", "$0, no sign-up", "$59.99–$199.99 for the first month*"],
        ["Cost per signal", "Free, fully unlocked", "Bundled — you pay for signals you skip too"],
        ["Quiet month", "Nothing to cancel", "Subscription still renews"],
        ["Results proof", "Public ledger, losses included", "Often headline win rates, losses hard to find"],
        ["Losing signals", "Shown in the ledger, labelled stopped", "Rarely shown in free channels"],
        ["Your broker account", "You trade it yourself — we never ask for your password", "Some services ask for account access"],
      ]
    : [
    ["How you pay", "Coins, per signal you unlock", "Monthly subscription, used or not"],
    ["Starting cost", "$7.50 starter pack (5 coins)", "$59.99–$199.99 for the first month*"],
    ["Cost per signal", "$1.50 Standard · $3.00 Premium", "Bundled — you pay for signals you skip too"],
    ["Quiet month", "Coins wait until you use them", "Subscription still renews"],
    ["Results proof", "Public ledger, losses included", "Often headline win rates, losses hard to find"],
    ["Losing signals", "Shown in the ledger, labelled stopped", "Rarely shown in free channels"],
    ["Your broker account", "You trade it yourself — we never ask for your password", "Some services ask for account access"],
  ];
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="FXDADY compared with typical VIP subscriptions">
      <div className="mx-auto max-w-5xl">
        <SectionHeading
          eyebrow="No subscription trap"
          title={FREE_MODE ? <>Free signals. <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">No sign-up.</span></> : <>$1.50 a signal. <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">No subscription.</span></>}
        >
          {FREE_MODE
            ? "Most signal providers sell a monthly VIP whether you trade or not. FXDADY signals are free and fully unlocked while we grow — no account, no card."
            : "Most signal providers sell a monthly VIP whether you trade or not. FXDADY sells coins — you only spend on signals you actually unlock."}
        </SectionHeading>
        <div data-reveal className="ep-reveal overflow-x-auto rounded-[1.75rem] border border-white/10 bg-white/[0.04]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">{FREE_MODE ? "FXDADY free signals compared with typical VIP signal subscriptions" : "FXDADY coin pricing compared with typical VIP signal subscriptions"}</caption>
            <thead>
              <tr className="border-b border-white/10">
                <th scope="col" className="px-5 py-4 font-black text-slate-400">Compare</th>
                <th scope="col" className="px-5 py-4 font-black text-yellow-300">{FREE_MODE ? "FXDADY (free)" : "FXDADY coins"}</th>
                <th scope="col" className="px-5 py-4 font-black text-slate-300">Typical VIP subscription</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, us, them]) => (
                <tr key={label} className="border-b border-white/[0.06] last:border-0">
                  <th scope="row" className="px-5 py-4 font-black">{label}</th>
                  <td className="px-5 py-4 font-bold text-emerald-200">{us}</td>
                  <td className="px-5 py-4 text-slate-400">{them}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-5 text-slate-500">
          *Typical competitor VIP pricing observed across gold/forex signal
          providers in December 2026 (commonly $59.99–$199.99/month). Prices
          change; check any provider before paying.{FREE_MODE ? " FXDADY is free for now; paid options may come later and will be announced clearly." : " FXDADY launch pricing: 1 coin = $1.50."}
        </p>
      </div>
    </section>
  );
}

function BreakEvenCalculator() {
  const [perDay, setPerDay] = useState(1);
  const [premium, setPremium] = useState(false);
  const tradingDays = 20;
  const perSignal = premium ? 3 : 1.5;
  const monthly = perDay * tradingDays * perSignal;
  const max = 220;
  const barRow = (label: string, value: number, cls: string) => (
    <div key={label}>
      <div className="mb-1 flex justify-between text-sm font-bold">
        <span>{label}</span>
        <span className="tabular-nums">${value.toFixed(2)}/mo</span>
      </div>
      <div className="ep-meter ep-meter-lg">
        <div className={`h-full rounded-full ${cls}`} style={{ width: `${Math.min(100, (value / max) * 100)}%`, transition: "width 500ms cubic-bezier(0.22,1,0.36,1)" }} />
      </div>
    </div>
  );
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="Break-even calculator">
      <div className="mx-auto max-w-5xl">
        <div data-reveal className="ep-reveal rounded-[1.75rem] border border-yellow-300/25 bg-white/[0.04] p-6 sm:p-8">
          <h3 className="text-2xl font-black sm:text-3xl">Do the maths before you pay anyone</h3>
          <p className="mt-2 max-w-2xl leading-7 text-slate-300">
            Slide to how many signals you would actually unlock. We will show
            our cost next to typical VIP subscriptions — including when we are
            not the cheaper option.
          </p>
          <div className="mt-7 grid gap-8 lg:grid-cols-2">
            <div className="space-y-6">
              <div>
                <label htmlFor="ep-perday" className="flex justify-between text-sm font-black">
                  <span>Signals unlocked per trading day</span>
                  <span className="text-yellow-300 tabular-nums">{perDay}</span>
                </label>
                <input id="ep-perday" type="range" min={0.5} max={5} step={0.5} value={perDay}
                  onChange={(e) => setPerDay(Number(e.target.value))} className="ep-range mt-3 w-full" />
                <p className="mt-2 text-xs text-slate-500">Assumes {tradingDays} trading days a month.</p>
              </div>
              <div className="flex gap-2" role="group" aria-label="Signal type">
                {[{ label: "Standard · $1.50", value: false }, { label: "Premium · $3.00", value: true }].map((o) => (
                  <button key={o.label} type="button" aria-pressed={premium === o.value}
                    onClick={() => setPremium(o.value)}
                    className={`rounded-full border px-4 py-2 text-sm font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${premium === o.value ? "border-yellow-300 bg-yellow-400 text-black" : "border-white/15 text-slate-300 hover:border-yellow-300/50"}`}>
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="rounded-2xl border border-white/10 bg-black/30 p-4 text-sm leading-6 text-slate-300" aria-live="polite">
                {monthly <= 59.99
                  ? <>At this pace FXDADY costs <strong className="text-emerald-300">${monthly.toFixed(2)}/month</strong> — less than every typical VIP above, and unused coins are not wasted.</>
                  : <>Honest answer: at this pace FXDADY costs <strong className="text-amber-300">${monthly.toFixed(2)}/month</strong>, which can be more than a flat VIP subscription. Heavy unlockers should compare carefully — or unlock only the setups that fit their plan.</>}
              </p>
            </div>
            <div className="space-y-5 self-center">
              {barRow("FXDADY coins (you)", monthly, "bg-gradient-to-r from-yellow-300 to-emerald-400")}
              {VIP_BENCHMARKS.map((b) => barRow(b.label, b.price, "bg-slate-500"))}
              <p className="text-xs text-slate-500">Benchmarks: typical competitor VIP prices observed Dec 2026. FXDADY at launch coin pricing.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TierMatrix() {
  const tiers = [
    { name: "Free", price: "$0", accent: "border-white/10", items: ["Live price ticker from the real API", "Demo AI scan — see the format first", "Market session clock & news calendar", "Public results ledger, losses included", "Risk & coin calculators"] },
    { name: "Standard", price: "1 coin · $1.50", accent: "border-yellow-300/50", items: ["Unlock one Standard signal", "Entry, stop loss & take profit plan", "Direction and reasoning on the card", "Only pay for setups you choose"] },
    { name: "Premium", price: "2 coins · $3.00", accent: "border-emerald-400/50", items: ["Higher-conviction setups", "Passes the full set of checks", "Entry, stop loss & take profit plan", "For traders who want fewer, stronger setups"] },
  ];
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="Free, Standard and Premium compared">
      <div className="mx-auto max-w-7xl">
        <SectionHeading eyebrow="What each tier gets you" title="Free, Standard or Premium — defined">
          No mystery VIP tiers. Here is exactly what each level includes before
          you spend a cent.
        </SectionHeading>
        <div className="grid gap-6 md:grid-cols-3">
          {tiers.map((t, i) => (
            <article key={t.name} data-reveal style={revealDelay(i * 90)}
              className={`ep-reveal ep-card-lift rounded-[1.75rem] border bg-white/[0.04] p-6 ${t.accent}`}>
              <h3 className="text-2xl font-black">{t.name}</h3>
              <p className="mt-1 text-lg font-black text-yellow-300">{t.price}</p>
              <ul className="mt-5 space-y-2.5 text-sm leading-6 text-slate-300">
                {t.items.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"><path d="m4 12.5 5 5L20 6.5" /></svg>{item}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SampleCards() {
  const cards = [
    { symbol: "XAU/USD", dir: "BUY", outcome: "Take profit hit", cls: "text-emerald-300 border-emerald-400/40", entry: "3,650.35", sl: "3,642.10", tp: "3,668.90", note: "Sample of a winning plan reaching target." },
    { symbol: "EUR/USD", dir: "SELL", outcome: "Stopped out", cls: "text-rose-300 border-rose-400/40", entry: "1.0842", sl: "1.0871", tp: "1.0784", note: "Sample of a losing plan. Losses happen — the stop loss caps the damage, and the ledger shows it." },
    { symbol: "BTC/USD", dir: "WAIT", outcome: "No trade taken", cls: "text-amber-300 border-amber-400/40", entry: "—", sl: "—", tp: "—", note: "Checks did not line up, so no signal was forced. Waiting is a position too." },
  ];
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="Sample signal cards">
      <div className="mx-auto max-w-7xl">
        <SectionHeading eyebrow="Sample cards — illustrative only" title="Wins, losses and waits. All shown.">
          Providers who only post wins are selling a story. These samples show
          the three honest outcomes of a signal plan.
        </SectionHeading>
        <div className="grid gap-6 md:grid-cols-3">
          {cards.map((c, i) => (
            <article key={c.symbol} data-reveal style={revealDelay(i * 90)}
              className={`ep-reveal ep-card-lift rounded-[1.75rem] border bg-white/[0.04] p-6 ${c.cls.split(" ")[1]}`}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-black text-white">{c.symbol}</h3>
                <span className="rounded-full bg-black/40 px-3 py-1 text-xs font-black text-slate-300">Sample</span>
              </div>
              <p className={`mt-3 text-3xl font-black ${c.cls.split(" ")[0]}`}>{c.dir}</p>
              <p className="mt-1 text-sm font-black text-slate-200">{c.outcome}</p>
              <dl className="mt-4 space-y-1.5 text-sm font-bold text-slate-300">
                <div className="flex justify-between"><dt>Entry</dt><dd className="tabular-nums">{c.entry}</dd></div>
                <div className="flex justify-between"><dt>Stop loss</dt><dd className="tabular-nums text-rose-300">{c.sl}</dd></div>
                <div className="flex justify-between"><dt>Take profit</dt><dd className="tabular-nums text-emerald-300">{c.tp}</dd></div>
              </dl>
              <p className="mt-4 text-sm leading-6 text-slate-400">{c.note}</p>
            </article>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">Illustrative samples only — not real signals, results or recommendations.</p>
      </div>
    </section>
  );
}

export function MethodologySection() {
  const steps = [
    { title: "Scan 17 configured pairs", text: "The engine watches gold, major forex pairs and Bitcoin — 17 configured symbols in total — instead of chasing one chart." },
    { title: "Three strategies, checked separately", text: "Strategy A, Strategy C and Gold Scalping scan independently. Duplicate active signals for the same pair and strategy are blocked, so the desk is not flooded with repeats." },
    { title: "Plan before publish", text: "A setup is only published with an entry, stop loss and take profit planned together. If the reward does not justify the risk, it is skipped." },
    { title: "You execute, you control risk", text: "FXDADY never trades your account. You review the plan, size it to your own risk, and place it with your broker — or skip it." },
  ];
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="How FXDADY signals are generated">
      <div className="mx-auto max-w-7xl">
        <SectionHeading eyebrow="Methodology" title="How a signal earns its place">
          No black-box promises and no invented accuracy claims — this is what
          the engine actually does.
        </SectionHeading>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <article key={s.title} data-reveal style={revealDelay(i * 90)}
              className="ep-reveal ep-card-lift rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-yellow-400 font-black text-black">{i + 1}</span>
              <h3 className="mt-4 text-lg font-black">{s.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">{s.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

type LedgerSignal = LiveSignal & {
  result?: string; profit_loss?: string | number; closed_at?: string; created_at?: string;
  sl?: string | number; tp1?: string | number;
  outcome?: string | null; rMultiple?: number | null;
  isProtected?: boolean; protectedTarget?: string | null;
  securedR?: number | null; protectedLabel?: string | null;
};
type LedgerSummary = {
  closedCount?: number; wins?: number; losses?: number; breakeven?: number;
  winRate?: number | null; totalR?: number | null; averageR?: number | null; supersededCount?: number;
  openCount?: number; protectedCount?: number; securedR?: number | null;
};

export function ResultsLedger() {
  const [rows, setRows] = useState<LedgerSignal[] | null>(null);
  const [protectedRows, setProtectedRows] = useState<LedgerSignal[]>([]);
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const json = (await fetchJson("/closed-signals")) as
          | { closedSignals?: LedgerSignal[]; protectedSignals?: LedgerSignal[]; summary?: LedgerSummary }
          | LedgerSignal[];
        const list = Array.isArray(json) ? json : (json.closedSignals ?? []);
        if (!cancelled) {
          setRows(list.slice(0, 8));
          setProtectedRows(Array.isArray(json) ? [] : (json.protectedSignals ?? []));
          setSummary(Array.isArray(json) ? null : (json.summary ?? null));
          setUnavailable(false);
        }
      } catch {
        if (!cancelled) { setRows([]); setProtectedRows([]); setSummary(null); setUnavailable(true); }
      }
    };
    load();
    const poll = setInterval(load, 120000);
    return () => { cancelled = true; clearInterval(poll); };
  }, []);
  return (
    <section id="results-ledger" className="scroll-mt-24 px-5 pb-20 sm:px-8" aria-label="Public results ledger">
      <div className="mx-auto max-w-5xl">
        <SectionHeading eyebrow="Public results ledger" title="Every closed signal. Losses included.">
          This ledger reads closed signals straight from the FXDADY API —
          wins and stopped-out losses alike. Signals that hit TP1 and are
          still running are shown separately as protected, never counted as
          closed wins. Judge us on the full record, not a highlight reel.
        </SectionHeading>
        {summary && (
          <div className="mb-5" aria-live="polite">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Closed", value: String(summary.closedCount ?? 0), sub: `${summary.wins ?? 0}W · ${summary.losses ?? 0}L · ${summary.breakeven ?? 0} BE${summary.supersededCount ? ` · ${summary.supersededCount} superseded` : ""}`, tone: "text-white" },
                { label: "Win rate", value: summary.winRate != null ? `${summary.winRate}%` : "—", sub: summary.winRate != null ? "closed wins ÷ decided" : "no decided trades yet", tone: "text-emerald-300" },
                { label: "Total R", value: summary.totalR != null ? `${summary.totalR > 0 ? "+" : ""}${summary.totalR.toFixed(2)}R` : "—", sub: "closed signals only", tone: summary.totalR != null && summary.totalR < 0 ? "text-rose-300" : "text-emerald-300" },
                { label: "Average R", value: summary.averageR != null ? `${summary.averageR > 0 ? "+" : ""}${summary.averageR.toFixed(2)}R` : "—", sub: "per closed signal", tone: summary.averageR != null && summary.averageR < 0 ? "text-rose-300" : "text-emerald-300" },
                { label: "TP protected", value: String(summary.protectedCount ?? 0), sub: summary.securedR != null ? `+${summary.securedR.toFixed(2)}R secured` : "TP hit, still running", tone: "text-emerald-300" },
                { label: "Open now", value: String(summary.openCount ?? 0), sub: "running live, free", tone: "text-yellow-200" },
              ].map((card) => (
                <div key={card.label} className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3.5 backdrop-blur transition hover:border-yellow-300/35">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{card.label}</p>
                  <p className={`mt-1 text-2xl font-black tabular-nums ${card.tone}`}>{card.value}</p>
                  <p className="mt-0.5 text-[11px] font-bold text-slate-400">{card.sub}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-center text-sm font-bold text-slate-400">
              Full record — every signal, breakdowns and the R curve — in{" "}
              <a href="/live-signals#results-general" className="font-black text-yellow-300 underline decoration-yellow-300/40 underline-offset-4 transition hover:text-yellow-200">
                Results &amp; General on the Live Signals page →
              </a>
            </p>
          </div>
        )}
        {/* Recent outcomes: one-line bar (protected + closed) */}
        <div className="mb-5">
          <RecentOutcomesBar
            closed={rows ?? []}
            protectedSignals={protectedRows}
            summary={summary}
            loading={rows === null}
          />
        </div>
        {rows === null ? (
          <div className="space-y-3" aria-live="polite">
            {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />)}
            <span className="sr-only">Loading results ledger…</span>
          </div>
        ) : rows.length === 0 && protectedRows.length === 0 ? (
          <div data-reveal className="ep-reveal rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-8 text-center">
            <p className="text-2xl font-black">No closed signals in the ledger yet</p>
            <p className="mx-auto mt-3 max-w-xl leading-7 text-slate-300">
              {unavailable
                ? "The ledger feed is not responding right now, so we show nothing rather than inventing results. Closed signals will appear here automatically once the feed is back."
                : "When signals close — at take profit or stop loss — they will be listed here automatically, losses included. Until then, we would rather show an empty ledger than a fabricated one."}
            </p>
          </div>
        ) : rows.length === 0 ? null : (
          <div data-reveal className="ep-reveal overflow-x-auto rounded-[1.75rem] border border-white/10 bg-white/[0.04]">
            <table className="w-full min-w-[620px] text-left text-sm">
              <caption className="sr-only">Closed FXDADY signals from the live API</caption>
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th scope="col" className="px-5 py-4 font-black">Pair</th>
                  <th scope="col" className="px-5 py-4 font-black">Direction</th>
                  <th scope="col" className="px-5 py-4 font-black">Entry</th>
                  <th scope="col" className="px-5 py-4 font-black">Outcome</th>
                  <th scope="col" className="px-5 py-4 font-black">Closed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const result = String(r.outcome ?? r.result ?? r.status ?? "Closed");
                  const superseded = /supersed/i.test(result);
                  const stopped = !superseded && /sl|loss|stop/i.test(result);
                  return (
                    <tr key={String(r.id ?? i)} className="border-b border-white/[0.06] last:border-0">
                      <td className="px-5 py-4 font-black">{r.pair ?? r.symbol ?? "—"}</td>
                      <td className="px-5 py-4 font-bold">{String(r.direction ?? r.type ?? "—").toUpperCase()}</td>
                      <td className="px-5 py-4 tabular-nums">{String(r.entry ?? r.entry_price ?? "—")}</td>
                      <td className={`px-5 py-4 font-black ${superseded ? "text-slate-400" : stopped ? "text-rose-300" : "text-emerald-300"}`}>{superseded ? "↪ Superseded" : result}</td>
                      <td className="px-5 py-4 text-slate-400">{r.closed_at ? new Date(r.closed_at).toLocaleDateString() : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs leading-5 text-slate-500">
          Ledger data comes from the live FXDADY API. Past results — good or
          bad — do not guarantee future performance.
        </p>
      </div>
    </section>
  );
}

export function TrustPanel() {
  const items = [
    { title: "We never DM you first", text: "FXDADY will never message you first on Telegram or WhatsApp offering VIP deals, recovery services or guaranteed profits. Anyone who does is impersonating us." },
    { title: FREE_MODE ? "We never ask for your broker password" : "We never ask for your broker login", text: "No passwords, no account management, no trading on your behalf. You keep full control of your money and your account, always." },
    { title: "Official channels only", text: FREE_MODE ? "FXDADY signals are free on this website — anyone asking you to pay for access or VIP upgrades right now is not us. Get support through the Help Center." : "Buy coins only through this website's pricing page and get support through the Help Center. Payments sent anywhere else are not payments to FXDADY." },
    { title: "Losses stay on the record", text: "Closed signals — including stopped-out losses — belong in the public ledger. If a provider hides losses, ask why before you pay them." },
  ];
  return (
    <section className="px-5 pb-20 sm:px-8" aria-label="Trust and anti-scam commitments">
      <div className="mx-auto max-w-7xl">
        <div data-reveal className="ep-reveal rounded-[1.75rem] border border-emerald-400/30 bg-emerald-400/[0.05] p-6 sm:p-8">
          <h3 className="text-2xl font-black sm:text-3xl">Stay safe: our anti-scam commitments</h3>
          <p className="mt-2 max-w-2xl leading-7 text-slate-300">
            Signal scams cost traders real money. Here is how FXDADY operates —
            and the red flags to walk away from, whoever sends them.
          </p>
          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            {items.map((item) => (
              <article key={item.title} className="rounded-2xl border border-white/10 bg-black/30 p-5">
                <h4 className="font-black text-emerald-300">{item.title}</h4>
                <p className="mt-1.5 text-sm leading-6 text-slate-300">{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ sticky CTA ------------------------------ */

function StickyCta() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let pastHero = false;
    let nearEnd = false;
    const update = () => setShow(pastHero && !nearEnd);
    const onScroll = () => {
      pastHero = window.scrollY > 650;
      update();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const targets = ((FREE_MODE ? ["site-footer"] : ["pricing", "site-footer"]) as string[])
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    const io = new IntersectionObserver(
      (entries) => {
        nearEnd = entries.some((e) => e.isIntersecting);
        update();
      },
      { threshold: 0.08 }
    );
    targets.forEach((t) => io.observe(t));
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  return (
    <div
      aria-hidden={!show}
      className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition-all duration-500"
      style={{
        transform: show ? "translateY(0)" : "translateY(120%)",
        opacity: show ? 1 : 0,
        pointerEvents: show ? "auto" : "none",
      }}
    >
      <div className="ep-bar-shell mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 py-2.5 sm:justify-between sm:rounded-full">
        <p className="text-sm font-black">
          See today&apos;s signals{" "}
          <span className="font-bold text-slate-400">{FREE_MODE ? "· free, no sign-up" : "· from 1 coin ($1.50)"}</span>
        </p>
        <div className="flex gap-2">
          <Link
            href="/live-signals"
            tabIndex={show ? 0 : -1}
            className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
          >
            See live signals
          </Link>
          <Link
            href={FREE_MODE ? "/live-stream" : "/pricing"}
            tabIndex={show ? 0 : -1}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-black transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
          >
            {FREE_MODE ? "Watch Live" : "Pricing"}
          </Link>
        </div>
      </div>
    </div>
  );
}


/* ----------------------- real API: daily brief ----------------------- */

type DailyBriefData = {
  generatedAt?: string;
  prices?: Record<string, string | null>;
  gold?: { price?: number | null; source?: string | null; updatedAt?: string | null };
  sessions?: Array<{ name: string; open: boolean; windowUTC?: string }>;
  openSessions?: string[];
  engine?: { status?: string | null; pairsConfigured?: number | null; strategiesScanned?: string[] | null };
  database?: string;
  signals?: { active?: number; upcoming?: number; closed?: number };
  newsBlackout?: { active?: boolean; isLive?: boolean; warning?: string };
};

export function DailyBrief() {
  const [data, setData] = useState<DailyBriefData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const json = (await fetchJson("/daily-brief")) as DailyBriefData;
        if (!cancelled) { setData(json); setFailed(false); }
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    load();
    const poll = setInterval(load, 120000);
    return () => { cancelled = true; clearInterval(poll); };
  }, []);

  const gold = data?.gold?.price ?? (data?.prices?.["XAU/USD"] ? Number(data.prices["XAU/USD"]) : null);
  const priceEntries = Object.entries(data?.prices ?? {}).filter(([, v]) => v !== null && v !== undefined);

  return (
    <section id="daily-brief" className="scroll-mt-24 px-5 pt-20 pb-4 sm:px-8" aria-label="FXDADY daily brief">
      <div className="mx-auto max-w-7xl">
        <SectionHeading
          eyebrow="Daily brief · live from the API"
          title={<>Today on the desk, <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">before you trade</span></>}
        >
          The same morning brief the big VIP channels charge for — sessions,
          live prices, scanner status and signal counts, straight from the
          FXDADY engine. Real data only; anything unavailable says so.
        </SectionHeading>

        <div data-reveal className="ep-reveal relative overflow-hidden rounded-[1.75rem] border border-yellow-400/25 bg-gradient-to-br from-yellow-400/[0.08] via-white/[0.04] to-emerald-400/[0.07] p-6 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -top-24 right-0 h-64 w-64 rounded-full bg-yellow-400/20 blur-3xl" />
          {data === null && !failed ? (
            <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/[0.06]" />
              ))}
              <span className="sr-only">Loading today&apos;s brief…</span>
            </div>
          ) : failed && data === null ? (
            <p className="relative text-center font-bold text-amber-300" aria-live="polite">
              Daily brief unavailable right now — the API is warming up. Live
              prices and signals below retry automatically.
            </p>
          ) : (
            <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <article className="ep-card-lift rounded-2xl border border-white/10 bg-black/35 p-5">
                <p className="text-xs font-black uppercase tracking-widest text-yellow-300">Gold · XAU/USD</p>
                <p className="mt-2 text-3xl font-black tabular-nums">
                  {gold ? gold.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}
                </p>
                <p className="mt-1 text-xs font-bold text-slate-400">
                  {gold ? `Live${data?.gold?.source ? ` · ${data.gold.source}` : ""}` : "Price feed unavailable — no fake number shown"}
                </p>
                {priceEntries.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm font-bold text-slate-300">
                    {priceEntries.filter(([k]) => k !== "XAU/USD").map(([k, v]) => (
                      <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums text-white">{v}</span></li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="ep-card-lift rounded-2xl border border-white/10 bg-black/35 p-5">
                <p className="text-xs font-black uppercase tracking-widest text-yellow-300">Market sessions</p>
                <ul className="mt-3 space-y-2">
                  {(data?.sessions ?? []).map((sess) => (
                    <li key={sess.name} className="flex items-center justify-between text-sm font-bold">
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${sess.open ? "ep-live-dot bg-emerald-400" : "bg-slate-600"}`} />
                        {sess.name}
                      </span>
                      <span className={sess.open ? "text-emerald-300" : "text-slate-500"}>
                        {sess.open ? "Open" : "Closed"}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs font-bold text-slate-400">
                  {data?.openSessions?.length ? `Trading now: ${data.openSessions.join(" + ")}` : "Between sessions — spreads can widen"}
                </p>
              </article>

              <article className="ep-card-lift rounded-2xl border border-white/10 bg-black/35 p-5">
                <p className="text-xs font-black uppercase tracking-widest text-yellow-300">AI scanner</p>
                <p className="mt-2 flex items-center gap-2 text-xl font-black">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${data?.engine?.status === "running" ? "ep-live-dot bg-emerald-400" : "bg-amber-400"}`} />
                  {data?.engine?.status === "running" ? "Scanning live" : "Warming up"}
                </p>
                <ul className="mt-3 space-y-1 text-sm font-bold text-slate-300">
                  {typeof data?.engine?.pairsConfigured === "number" && (
                    <li className="flex justify-between"><span>Pairs watched</span><span className="text-white">{data.engine.pairsConfigured}</span></li>
                  )}
                  <li className="flex justify-between"><span>Active signals</span><span className="text-white">{data?.signals?.active ?? 0}</span></li>
                  <li className="flex justify-between"><span>Upcoming</span><span className="text-white">{data?.signals?.upcoming ?? 0}</span></li>
                  <li className="flex justify-between"><span>Closed on record</span><span className="text-white">{data?.signals?.closed ?? 0}</span></li>
                </ul>
              </article>

              <article className="ep-card-lift rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-5">
                <p className="text-xs font-black uppercase tracking-widest text-amber-300">News warning</p>
                <p className="mt-2 text-sm leading-6 font-bold text-slate-200">
                  {data?.newsBlackout?.active
                    ? FREE_MODE ? "High-impact news window — blackout in force. The scanner sits out rather than gamble." : "High-impact news window — blackout in force. The scanner sits out rather than gamble your coins."
                    : "No news blackout in force."}
                </p>
                <p className="mt-2 text-xs leading-5 text-slate-400">
                  {data?.newsBlackout?.warning ??
                    "Check a real economic calendar before trading high-impact releases."}
                </p>
                <Link href="/live-signals" className="mt-4 inline-block rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300">
                  See today&apos;s signals
                </Link>
              </article>
            </div>
          )}
          {data?.generatedAt && (
            <p className="relative mt-4 text-right text-[11px] font-bold text-slate-500">
              Brief generated {new Date(data.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · refreshes automatically
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ site nav ------------------------------ */

const ALL_NAV_LINKS = [
  { href: "#home", label: "Home", id: "home" },
  { href: "#daily-brief", label: "Daily brief", id: "daily-brief" },
  { href: "#live-signals", label: "Live", id: "live-signals" },
  { href: "#results-ledger", label: "Results", id: "results-ledger" },
  { href: "#how-it-works", label: "How it works", id: "how-it-works" },
  { href: "#pricing", label: "Pricing", id: "pricing" },
  { href: "#faq", label: "FAQ", id: "faq" },
] as const;

const NAV_LINKS = FREE_MODE
  ? ALL_NAV_LINKS.filter((l) => l.id !== "pricing")
  : ALL_NAV_LINKS;

function SiteNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const sections = NAV_LINKS
      .map((l) => document.getElementById(l.id))
      .filter((el): el is HTMLElement => Boolean(el));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); });
      },
      { rootMargin: "-30% 0px -60% 0px" }
    );
    sections.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const linkCls = (id: string) =>
    `relative rounded-lg px-2 py-1.5 transition hover:text-yellow-300 focus-visible:outline-2 focus-visible:outline-yellow-300 ${
      active === id ? "text-yellow-300" : "text-slate-300"
    } after:absolute after:inset-x-2 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-gradient-to-r after:from-yellow-300 after:to-emerald-400 after:transition-transform after:duration-300 ${
      active === id ? "after:scale-x-100" : "after:scale-x-0 hover:after:scale-x-100"
    }`;

  return (
    <header
      className={`sticky top-0 z-50 border-b backdrop-blur-xl transition-all duration-300 ${
        scrolled
          ? "border-yellow-400/20 bg-[#0a0a0a]/92 shadow-[0_18px_45px_-20px_rgba(0,0,0,0.9)]"
          : "border-white/10 bg-[#0a0a0a]/85"
      }`}
    >
      <nav
        aria-label="Main"
        className={`mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 transition-all duration-300 sm:px-8 ${
          scrolled ? "py-2" : "py-3.5"
        }`}
      >
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-xl font-black tracking-tight" aria-label="FXDADY home">
          <LogoMark />
          <span>
            FX<span className="text-yellow-300">DADY</span>
          </span>
        </Link>
        <div className="hidden items-center gap-4 text-sm font-bold lg:flex">
          {NAV_LINKS.map((l) => (
            <a key={l.id} href={l.href} aria-current={active === l.id ? "true" : undefined} className={linkCls(l.id)}>
              {l.label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/live-stream"
            className="hidden items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-sm font-black text-rose-200 transition hover:bg-rose-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 sm:flex"
          >
            <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
            Watch Live
          </Link>
          <Link
            href="/?tab=results"
            className="hidden rounded-xl border border-white/15 px-4 py-2.5 text-sm font-black transition hover:border-yellow-300/50 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 sm:block"
          >
            Results
          </Link>
          <Link
            href={FREE_MODE ? "/live-signals" : "/onboarding"}
            className="ep-cta-shine rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
          >
            {FREE_MODE ? "Free signals" : "Start free"}
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-yellow-300 lg:hidden"
          >
            <span aria-hidden="true" className="relative block h-3.5 w-5">
              <span className={`absolute left-0 h-0.5 w-full rounded bg-white transition-all duration-300 ${open ? "top-1.5 rotate-45" : "top-0"}`} />
              <span className={`absolute top-1.5 left-0 h-0.5 w-full rounded bg-white transition-opacity duration-200 ${open ? "opacity-0" : "opacity-100"}`} />
              <span className={`absolute left-0 h-0.5 w-full rounded bg-white transition-all duration-300 ${open ? "top-1.5 -rotate-45" : "top-3"}`} />
            </span>
          </button>
        </div>
      </nav>
      <div
        className={`overflow-hidden transition-[max-height,opacity] duration-300 lg:hidden ${
          open ? "max-h-[32rem] opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <div className="grid gap-1 border-t border-white/10 px-5 py-3 text-base font-bold">
          {NAV_LINKS.map((l) => (
            <a
              key={l.id}
              href={l.href}
              onClick={() => setOpen(false)}
              aria-current={active === l.id ? "true" : undefined}
              className={`rounded-xl px-3 py-2.5 transition hover:bg-white/[0.06] hover:text-yellow-300 ${
                active === l.id ? "bg-yellow-400/10 text-yellow-300" : "text-slate-200"
              }`}
            >
              {l.label}
            </a>
          ))}
          <Link href="/?tab=results" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-slate-200 transition hover:bg-white/[0.06] hover:text-yellow-300">
            Results
          </Link>
          <Link href="/live-signals" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-slate-200 transition hover:bg-white/[0.06] hover:text-yellow-300">
            Live signals desk
          </Link>
          <Link href="/live-stream" onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-slate-200 transition hover:bg-white/[0.06] hover:text-yellow-300">
            Watch Live
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------- sections ------------------------------- */

function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div data-reveal className="ep-reveal mx-auto mb-12 max-w-3xl text-center">
      <p className="mb-4 inline-flex rounded-full border border-yellow-400/25 bg-yellow-400/10 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-yellow-300">
        {eyebrow}
      </p>
      <h2 className="text-4xl font-black tracking-tight sm:text-5xl">{title}</h2>
      {children ? <p className="mt-4 leading-7 text-slate-300">{children}</p> : null}
    </div>
  );
}

const revealDelay = (ms: number): CSSProperties =>
  ({ "--ep-delay": `${ms}ms` }) as CSSProperties;

export default function LandingPage() {
  const reduced = usePrefersReducedMotion();
  const [signalType, setSignalType] = useState<"standard" | "premium">("premium");
  const mainRef = useRef<HTMLElement>(null);
  useRevealOnScroll();

  /* Pointer parallax for background orbs: writes CSS vars directly,
     no re-render, fine-pointer only, off under reduced motion. */
  const onPointerMove = (e: ReactMouseEvent) => {
    if (reduced || !mainRef.current) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const x = e.clientX / window.innerWidth - 0.5;
    const y = e.clientY / window.innerHeight - 0.5;
    mainRef.current.style.setProperty("--ep-px", x.toFixed(3));
    mainRef.current.style.setProperty("--ep-py", y.toFixed(3));
  };

  return (
    <main
      ref={mainRef}
      onMouseMove={onPointerMove}
      className="relative isolate min-h-screen overflow-x-clip bg-[#0a0a0a] text-white"
    >
      <LandingBackground reduced={reduced} />
      <ScrollProgress />
      <SiteNav />

      {/* Hero */}
      <section id="home" className="relative scroll-mt-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(250,204,21,0.14),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(52,211,153,0.10),transparent_50%)]"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pt-16 pb-16 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-24 lg:pb-20">
          <div>
            <p
              className="ep-hero-in mb-5 inline-flex items-center gap-2 rounded-full border border-yellow-400/25 bg-yellow-400/10 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-yellow-300"
              style={{ animationDelay: "0ms" }}
            >
              <span className="ep-live-dot h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
              AI gold &amp; forex signals
            </p>
            <h1
              className="ep-hero-in text-5xl leading-[1.02] font-black tracking-tight sm:text-6xl lg:text-7xl"
              style={{ animationDelay: "110ms" }}
            >
              <WordReveal text="Trade gold with a" />{" "}
              <span className="ep-animated-gradient bg-gradient-to-r from-yellow-300 via-neutral-300 to-cyan-300 bg-clip-text text-transparent">
                clear plan,
              </span>{" "}
              <WordReveal text="not a guess." />
            </h1>
            <p
              className="ep-hero-in mt-6 max-w-xl text-lg leading-8 text-slate-300"
              style={{ animationDelay: "220ms" }}
            >
              FXDADY scans trend, momentum, levels and risk, then gives you one
              decision card: entry, stop loss and take profit.{" "}
              {FREE_MODE ? (
                <>
                  <strong className="text-yellow-300">Free gold &amp; forex signals. No sign-up.</strong>{" "}
                  Every signal fully unlocked — just open the desk and trade your plan.
                </>
              ) : (
                <>
                  <strong className="text-yellow-300">$1.50 a signal. No subscription.</strong>{" "}
                  Start with the $7.50 starter pack and only spend coins on setups
                  you choose.
                </>
              )}
            </p>
            <div
              className="ep-hero-in mt-8 flex flex-wrap gap-3"
              style={{ animationDelay: "330ms" }}
            >
              <MagneticLink
                href={FREE_MODE ? "/live-signals" : "/pricing"}
                reduced={reduced}
                className="ep-cta-shine inline-block rounded-2xl bg-yellow-400 px-7 py-4 font-black text-black shadow-[0_18px_45px_-15px_rgba(250,204,21,0.65)] hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                {FREE_MODE ? "See free live signals" : "Start for $7.50 — 5 coins"}
              </MagneticLink>
              <MagneticLink
                href={FREE_MODE ? "/live-stream" : "/live-signals"}
                reduced={reduced}
                className="inline-block rounded-2xl border border-white/15 bg-white/[0.03] px-7 py-4 font-black backdrop-blur transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                {FREE_MODE ? "Watch live stream" : "See live signals"}
              </MagneticLink>
            </div>
            <div className="ep-hero-in mt-7" style={{ animationDelay: "390ms" }}>
              <SystemStatusPill />
            </div>
            <dl
              className="ep-hero-in mt-8 grid max-w-xl grid-cols-3 gap-3 text-center"
              style={{ animationDelay: "440ms" }}
            >
              {(FREE_MODE
                ? [
                    { k: "Free", v: "every signal unlocked" },
                    { k: "No sign-up", v: "no login, no card" },
                    { k: "Entry · SL · TP", v: "on every signal" },
                  ]
                : [
                    { k: "1 coin", v: "$1.50 launch price" },
                    { k: "1–2 coins", v: "per signal unlock" },
                    { k: "Entry · SL · TP", v: "on every signal" },
                  ]
              ).map((s) => (
                <div key={s.k} className="rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3">
                  <dt className="sr-only">{s.v}</dt>
                  <dd className="text-sm font-black text-yellow-300 sm:text-base">{s.k}</dd>
                  <dd className="mt-0.5 text-[11px] font-bold text-slate-400">{s.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="ep-hero-in" style={{ animationDelay: "260ms" }}>
            <div className="relative mx-auto -mb-10 w-52 sm:w-64">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(250,204,21,0.45),rgba(255,255,255,0.28)_55%,transparent_72%)] blur-2xl"
              />
              <Image
                src="/fxdady-logo.svg"
      unoptimized
                alt="FXDADY gold FX bull-and-bear logo"
                width={512}
                height={512}
                priority
                sizes="(max-width: 640px) 208px, 256px"
                className="ep-float relative object-contain drop-shadow-[0_25px_45px_rgba(250,204,21,0.45)] transition-transform duration-500 hover:scale-[1.03] hover:-rotate-1"
              />
            </div>
            <DemoSignalCard reduced={reduced} />
          </div>
        </div>
      </section>

      <Ticker reduced={reduced} />

      <DailyBrief />

      <div className="pt-20">
        <LiveSignalsSection />
      </div>

      <ResultsLedger />
      <SampleCards />
      <MethodologySection />

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-24 px-5 py-20 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="How it works"
            title={
              <>
                Five checks.{" "}
                <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">
                  One verdict.
                </span>
              </>
            }
          >
            Scroll through the same checks behind every FXDADY signal. If a
            check fails, the honest answer is WAIT — not a forced trade.
          </SectionHeading>
          <ScanStory />
        </div>
      </section>

      {/* Calculator */}
      {!FREE_MODE && (
      <section className="px-5 pb-20 sm:px-8" aria-label="Coin calculator">
        <div className="mx-auto max-w-7xl">
          <div data-reveal className="ep-reveal">
            <CoinCalculator reduced={reduced} />
          </div>
        </div>
      </section>
      )}

      <section className="px-5 pb-20 sm:px-8" aria-label="Market sessions and risk">
        <div className="mx-auto grid max-w-7xl gap-6">
          <SessionClock />
          <RiskSlider />
        </div>
      </section>

      <NewsStrip />

      <ComparisonSection />
      {!FREE_MODE && <BreakEvenCalculator />}
      {!FREE_MODE && <TierMatrix />}
      <TrustPanel />

      {/* Pricing */}
      {!FREE_MODE && (
      <section id="pricing" className="scroll-mt-24 px-5 pb-20 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <SectionHeading
            eyebrow="FXDADY coins"
            title={
              <>
                Buy coins.{" "}
                <span className="bg-gradient-to-r from-yellow-300 to-emerald-400 bg-clip-text text-transparent">
                  Unlock premium signals.
                </span>
              </>
            }
          >
            Launch pricing: 1 coin = $1.50 · Standard signal = 1 coin · Premium
            signal = 2 coins.
          </SectionHeading>

          <div className="mb-10 flex justify-center">
            <div
              className="relative grid grid-cols-2 rounded-full border border-white/15 bg-black/40 p-1.5"
              role="group"
              aria-label="Compare Standard and Premium signal costs"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-1.5 w-[calc(50%-6px)] rounded-full bg-yellow-400 transition-all duration-300"
                style={{ left: signalType === "standard" ? "6px" : "calc(50% + 0px)" }}
              />
              {(["standard", "premium"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSignalType(t)}
                  aria-pressed={signalType === t}
                  className={`relative z-10 rounded-full px-5 py-2.5 text-sm font-black capitalize transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${
                    signalType === t ? "text-black" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {t} · {t === "standard" ? "1 coin" : "2 coins"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PACKS.map((pack, i) => {
              const popular = pack.name === "Trader";
              return (
                <article
                  key={pack.name}
                  data-reveal
                  {...spotlightProps()}
                  style={revealDelay(i * 90)}
                  className={`ep-reveal ep-card-lift ep-spotlight relative rounded-[1.75rem] border p-6 ${
                    popular
                      ? "border-yellow-300/70 bg-yellow-400/[0.08] shadow-[0_24px_60px_-24px_rgba(250,204,21,0.55)] lg:-translate-y-2"
                      : "border-white/10 bg-white/[0.04]"
                  }`}
                >
                  <p className="mb-4 inline-block rounded-full bg-yellow-400 px-3 py-1 text-xs font-black text-black">
                    {pack.tag}
                  </p>
                  <h3 className="text-2xl font-black">{pack.name}</h3>
                  <p className="mt-4 text-5xl font-black text-yellow-300">
                    {pack.coins}
                    <span className="ml-2 text-lg text-slate-300">coins</span>
                  </p>
                  <p className="mt-2 text-4xl font-black">{pack.priceLabel}</p>
                  <p className="mt-3 text-sm text-slate-300">{pack.subtitle}</p>
                  <p className="mt-4 text-sm font-bold text-slate-400" aria-live="polite">
                    Unlocks{" "}
                    <span className="text-yellow-300">
                      {signalType === "standard"
                        ? `${pack.coins} Standard`
                        : `${Math.floor(pack.coins / 2)} Premium`}
                    </span>{" "}
                    signals · $
                    {(pack.price / (signalType === "standard" ? pack.coins : Math.floor(pack.coins / 2))).toFixed(2)}{" "}
                    per signal
                  </p>
                  <Link
                    href="/pricing"
                    className={`mt-7 block rounded-2xl px-5 py-4 text-center font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${
                      popular
                        ? "ep-cta-shine bg-yellow-400 text-black hover:bg-yellow-300"
                        : "border border-yellow-400/40 text-yellow-300 hover:bg-yellow-400/10"
                    }`}
                  >
                    Buy {pack.coins} coins
                  </Link>
                </article>
              );
            })}
          </div>

          <div
            data-reveal
            className="ep-reveal mt-10 rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-6 sm:p-8"
          >
            <h3 className="text-center text-2xl font-black">Paying with USDT (TRC20)</h3>
            <p className="mx-auto mt-2 max-w-2xl text-center text-sm leading-6 text-slate-300">
              Coin packs are paid manually with USDT on the TRC20 network. Here
              is exactly how it works before you spend anything:
            </p>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                {
                  step: "1",
                  title: "Pay USDT",
                  text: "Choose your pack on the pricing page and send the USDT (TRC20) amount shown there.",
                },
                {
                  step: "2",
                  title: "Submit transaction hash",
                  text: "Paste your transaction hash with your Telegram username or email so your payment can be matched to you.",
                },
                {
                  step: "3",
                  title: "Coins credited",
                  text: "Your payment is verified manually and your coins are credited to your account, ready to unlock signals.",
                },
              ].map((s) => (
                <li key={s.step} className="rounded-2xl border border-white/10 bg-black/30 p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-yellow-400 font-black text-black">
                    {s.step}
                  </span>
                  <h4 className="mt-3 font-black">{s.title}</h4>
                  <p className="mt-1 text-sm leading-6 text-slate-300">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-8 text-center">
              <Link
                href="/pricing"
                className="inline-block rounded-2xl bg-yellow-400 px-7 py-4 font-black text-black transition hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                Go to pricing &amp; payment
              </Link>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 px-5 pb-24 sm:px-8">
        <div className="mx-auto max-w-4xl">
          <SectionHeading eyebrow="FAQ" title="Questions, answered straight">
            {FREE_MODE ? "Free access, risk and who actually places the trade." : "Coins, payment, risk and who actually places the trade."}
          </SectionHeading>
          <div data-reveal className="ep-reveal">
            <Faq />
          </div>

          <div
            data-reveal
            className="ep-reveal mt-14 rounded-[1.75rem] border border-yellow-300/30 bg-gradient-to-br from-yellow-400/[0.12] to-emerald-400/[0.08] p-8 text-center"
          >
            <h2 className="text-3xl font-black sm:text-4xl">
              <WordReveal text="See the signals for yourself" />
            </h2>
            <p className="mx-auto mt-3 max-w-xl leading-7 text-slate-200">
              {FREE_MODE
                ? "Open the live signals desk — every signal is free and fully unlocked, no account needed."
                : "Set up your preferences, open the live signals desk, and unlock only the setups that fit your plan."}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link
                href={FREE_MODE ? "/live-signals" : "/onboarding"}
                className="ep-cta-shine rounded-2xl bg-yellow-400 px-7 py-4 font-black text-black transition hover:-translate-y-0.5 hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                {FREE_MODE ? "See free signals" : "Start free"}
              </Link>
              <Link
                href="/?tab=results"
                className="rounded-2xl border border-white/20 px-7 py-4 font-black transition hover:-translate-y-0.5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"
              >
                See results
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="site-footer" className="border-t border-white/10 bg-black/40 px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-start justify-between gap-8">
            <div>
              <p className="flex items-center gap-2.5 text-xl font-black">
                <LogoMark size={30} />
                <span>
                  FX<span className="text-yellow-300">DADY</span>
                </span>
              </p>
              <p className="mt-2 max-w-sm text-sm leading-6 text-slate-400">
                AI-assisted gold and forex signal ideas with a clear entry, stop
                loss and take profit plan on every signal.
              </p>
            </div>
            <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-3 text-sm font-bold text-slate-300">
              <Link href="/live-signals" className="transition hover:text-yellow-300">Live signals</Link>
              <Link href="/live-stream" className="transition hover:text-yellow-300">Live stream</Link>
              {!FREE_MODE && <Link href="/pricing" className="transition hover:text-yellow-300">Pricing</Link>}
              <Link href="/?tab=results" className="transition hover:text-yellow-300">Results</Link>
              <Link href="/help-center" className="transition hover:text-yellow-300">Help Center</Link>
              <Link href="/legal/disclaimer" className="transition hover:text-yellow-300">Risk disclaimer</Link>
              <Link href="/legal/terms" className="transition hover:text-yellow-300">Terms</Link>
              <Link href="/legal/privacy" className="transition hover:text-yellow-300">Privacy</Link>
              {!FREE_MODE && <Link href="/legal/refund-policy" className="transition hover:text-yellow-300">Refund policy</Link>}
            </nav>
          </div>
          <p className="mt-10 border-t border-white/10 pt-6 text-xs leading-6 text-slate-500">
            Risk warning: Trading gold, forex and other leveraged instruments
            carries a high level of risk and may not be suitable for all
            investors. You could lose some or all of your capital. FXDADY
            provides educational analysis and signal ideas only — it is not
            financial advice, and no signal guarantees a profit. Demo content on
            this page is illustrative only and is not a live signal or a
            recommendation. Always do your own research and only trade money
            you can afford to lose.
          </p>
        </div>
      </footer>

      <StickyCta />
    </main>
  );
}
