"use client";

/**
 * FXDADY OBS / YouTube live overlay.
 * Add as a Browser Source in OBS: https://www.fxdady.com/live-overlay
 * Canvas 1920x1080. Optional ?symbol=XAU/USD to spotlight one pair.
 * Real API signals + real tick prices only; honest empty state.
 */
import { useEffect, useMemo, useState } from "react";
import { useLivePrices } from "../../lib/useLivePrices";
import { YOUTUBE_HANDLE } from "../../lib/seo";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

type Signal = {
  id?: string; symbol?: string; pair_name?: string; direction?: string;
  entry?: number; sl?: number; tp1?: number; tp2?: number; tp3?: number;
  grade?: string; setupScore?: number | null; confidence?: number;
  status?: string; result?: string; isProtected?: boolean; protectedLabel?: string;
  strategyName?: string; strategy?: string;
};

function fmt(v?: number, sym = "") {
  if (v == null || !Number.isFinite(v)) return "—";
  const d = sym.includes("JPY") ? 3 : sym.startsWith("XAU") || sym.startsWith("BTC") ? 2 : 5;
  return v.toFixed(d);
}
function pl(s: Signal, price?: number) {
  if (price == null || s.entry == null || s.sl == null || s.entry === s.sl) return null;
  const dir = s.direction === "BUY" ? 1 : -1;
  const r = ((price - s.entry) * dir) / Math.abs(s.entry - s.sl);
  const pct = ((price - s.entry) * dir / s.entry) * 100;
  return { r, pct };
}

export default function LiveOverlay() {
  const { ticks, live } = useLivePrices();
  const [signals, setSignals] = useState<Signal[]>([]);
  const [err, setErr] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const focus = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("symbol") : null;

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let dead = false;
    async function load() {
      try {
        const j = await fetch(`${API}/all-paid-signals`, { cache: "no-store" }).then((r) => r.json());
        if (dead) return;
        const all: Signal[] = [
          ...(j.aiSignals || []), ...(j.strategyASignals || []), ...(j.strategyCSignals || []),
        ];
        const seen = new Set<string>(); const uniq: Signal[] = [];
        for (const s of all) {
          const k = s.id || `${s.symbol}-${s.direction}-${s.entry}`;
          if (!seen.has(k)) { seen.add(k); uniq.push(s); }
        }
        uniq.sort((a, b) =>
          (a.symbol === "XAU/USD" ? -1 : 0) - (b.symbol === "XAU/USD" ? -1 : 0));
        setSignals(focus ? uniq.filter((s) => s.symbol === focus) : uniq.slice(0, 8));
        setErr(false);
      } catch { if (!dead) setErr(true); }
    }
    load(); const t = setInterval(load, 15000);
    return () => { dead = true; clearInterval(t); };
  }, [focus]);

  const gold = ticks["XAU/USD"];
  const ticker = useMemo(() => Object.values(ticks).slice(0, 12), [ticks]);

  return (
    <main style={{ position: "fixed", inset: 0, zIndex: 9999, overflow: "hidden",
      background: "#faf9f6", color: "#1a1710", fontFamily: "system-ui, sans-serif",
      padding: "28px 36px", boxSizing: "border-box" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/fxdady-logo.svg" alt="FXDADY" style={{ height: 84, objectFit: "contain" }} />
          <div>
            <div style={{ fontSize: 52, fontWeight: 900, lineHeight: 1 }}>
              FX<span style={{ color: "#92600a" }}>DADY</span>
              <span style={{ marginLeft: 16, background: "#c62828", color: "#fff",
                fontSize: 24, padding: "6px 16px", borderRadius: 999, verticalAlign: "middle" }}>LIVE</span>
            </div>
            <div style={{ fontSize: 24, color: "#6e6455", fontWeight: 700 }}>
              Free Gold &amp; Forex Signals — Entry · Stop Loss · Take Profit · YouTube {YOUTUBE_HANDLE}
            </div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#6e6455" }}>
            XAU/USD {live ? "· LIVE" : "· connecting"}
          </div>
          <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 1,
            color: gold?.dir === 1 ? "#0e7a46" : gold?.dir === -1 ? "#c62828" : "#92600a" }}>
            {gold ? gold.price.toFixed(2) : "—"}
          </div>
          <div style={{ fontSize: 20, color: "#6e6455", fontWeight: 700 }}>
            {now.toLocaleTimeString()} · www.fxdady.com
          </div>
        </div>
      </header>

      {err && <p style={{ fontSize: 28, fontWeight: 800, color: "#c62828" }}>
        Signal feed unavailable right now — retrying.</p>}
      {!err && signals.length === 0 && (
        <p style={{ fontSize: 34, fontWeight: 800, marginTop: 80, textAlign: "center" }}>
          Scanner watching — no active signal right now.<br />
          <span style={{ fontSize: 24, color: "#6e6455" }}>
            New setups appear here automatically. No fake calls.</span>
        </p>)}

      <section style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
        gap: 18, marginTop: 26 }}>
        {signals.map((s, i) => {
          const sym = s.symbol || s.pair_name || "Signal";
          const tick = ticks[sym]; const p = pl(s, tick?.price);
          const buy = s.direction === "BUY";
          return (
            <article key={s.id || i} style={{ background: "#fff", borderRadius: 20,
              border: "2px solid #e7d9b8", boxShadow: "0 10px 30px rgba(146,96,10,.12)",
              padding: "18px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 34 }}>{sym}</strong>
                <span style={{ background: buy ? "#0e7a46" : "#c62828", color: "#fff",
                  fontWeight: 900, fontSize: 24, padding: "4px 16px", borderRadius: 999 }}>
                  {s.direction || "—"}</span>
              </div>
              <div style={{ fontSize: 19, color: "#6e6455", fontWeight: 700 }}>
                {s.strategyName || s.strategy || "FXDADY"} · Grade {s.grade || "—"} ·
                Setup Score {s.setupScore ?? s.confidence ?? "—"}/100
                {s.isProtected ? ` · ${s.protectedLabel || "Protected"}` : ""}
              </div>
              <div style={{ fontSize: 30, fontWeight: 900, margin: "8px 0",
                color: p ? (p.r >= 0 ? "#0e7a46" : "#c62828") : "#6e6455" }}>
                {tick ? fmt(tick.price, sym) : "connecting…"}
                {p && <span style={{ fontSize: 24 }}>  {p.r >= 0 ? "+" : ""}{p.r.toFixed(2)}R
                  ({p.pct >= 0 ? "+" : ""}{p.pct.toFixed(2)}%)</span>}
              </div>
              {([["ENTRY", s.entry, "#1a1710"], ["STOP LOSS", s.sl, "#c62828"],
                 ["TP1", s.tp1, "#0e7a46"], ["TP2", s.tp2, "#0e7a46"],
                 ["TP3", s.tp3, "#0e7a46"]] as const).map(([label, v, c]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between",
                  fontSize: 25, fontWeight: 800, padding: "5px 0",
                  borderTop: "1px solid #f0e8d5" }}>
                  <span style={{ color: "#6e6455" }}>{label}</span>
                  <span style={{ color: c }}>{fmt(v, sym)}</span>
                </div>))}
            </article>);
        })}
      </section>

      <footer style={{ position: "absolute", left: 36, right: 36, bottom: 22 }}>
        <div style={{ display: "flex", gap: 26, fontSize: 22, fontWeight: 800,
          whiteSpace: "nowrap", overflow: "hidden" }}>
          {ticker.map((t) => (
            <span key={t.symbol}>{t.symbol}{" "}
              <span style={{ color: t.dir === 1 ? "#0e7a46" : t.dir === -1 ? "#c62828" : "#92600a" }}>
                {fmt(t.price, t.symbol)}</span></span>))}
        </div>
        <p style={{ fontSize: 18, color: "#6e6455", margin: "8px 0 0", fontWeight: 600 }}>
          Educational analysis only, not financial advice. Trading gold/forex is high risk —
          you could lose capital. Past results do not guarantee future profit. Free at www.fxdady.com · YouTube {YOUTUBE_HANDLE}
        </p>
      </footer>
    </main>
  );
}
