"use client";
import { useEffect, useRef, useState } from "react";

export type LiveTick = {
  symbol: string;
  price: number;
  bid?: number;
  ask?: number;
  dir: -1 | 0 | 1;
  source?: string;
  /** epoch ms when the real tick was received by the API */
  ts: number;
  seq?: number;
};

const API =
  process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";

/**
 * Real tick stream: SSE from /live-prices-stream (sub-second spot ticks),
 * 1s polling fallback on /live-prices-detail then /live-prices.
 * Pauses when the tab is hidden; reconnects with backoff.
 * Only real ticks are reported — never interpolated.
 */
export function useLivePrices() {
  const [ticks, setTicks] = useState<Record<string, LiveTick>>({});
  const [live, setLive] = useState(false);
  const [goldHistory, setGoldHistory] = useState<{ t: number; v: number }[]>([]);
  const prevRef = useRef<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const apply = (
      entries: [string, { price: number; bid?: number; ask?: number; source?: string; ts?: number; seq?: number }][]
    ) => {
      if (cancelled || !entries.length) return;
      setTicks((old) => {
        const next = { ...old };
        for (const [symbol, t] of entries) {
          if (!Number.isFinite(t.price)) continue;
          const prev = prevRef.current[symbol];
          next[symbol] = {
            symbol,
            price: t.price,
            bid: t.bid,
            ask: t.ask,
            source: t.source,
            ts: t.ts ? t.ts * (t.ts < 1e12 ? 1000 : 1) : Date.now(),
            seq: t.seq,
            dir: prev === undefined || t.price === prev ? 0 : t.price > prev ? 1 : -1,
          };
          prevRef.current[symbol] = t.price;
        }
        return next;
      });
      const gold = entries.find(([sym]) => sym === "XAU/USD")?.[1];
      if (gold && Number.isFinite(gold.price)) {
        setGoldHistory((prev) =>
          prev.length && prev[prev.length - 1].v === gold.price
            ? prev
            : [...prev, { t: gold.ts ? gold.ts * (gold.ts < 1e12 ? 1000 : 1) : Date.now(), v: gold.price }].slice(-80)
        );
      }
      setLive(true);
      failures = 0;
    };

    const pollOnce = async () => {
      try {
        const r = await fetch(`${API}/live-prices-detail`, { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          apply(Object.entries(j.prices || {}));
          return;
        }
        throw new Error("detail unavailable");
      } catch {
        try {
          const r = await fetch(`${API}/live-prices`, { cache: "no-store" });
          const j = (await r.json()) as Record<string, string>;
          apply(
            Object.entries(j).map(([s, v]) => [s, { price: Number(v) }] as [string, { price: number }])
          );
        } catch {
          if (!cancelled) setLive(false);
        }
      }
    };

    const startPolling = () => {
      if (pollTimer) return;
      pollOnce();
      pollTimer = setInterval(pollOnce, 1000);
    };
    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = undefined;
    };

    const connect = () => {
      if (cancelled || document.hidden) return;
      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      es = new EventSource(`${API}/live-prices-stream`);
      es.addEventListener("tick", (ev) => {
        try {
          const j = JSON.parse((ev as MessageEvent).data);
          stopPolling();
          apply(Object.entries(j.prices || {}));
        } catch {
          /* ignore malformed tick */
        }
      });
      es.onerror = () => {
        es?.close();
        es = null;
        failures += 1;
        startPolling(); // 1s fallback while SSE reconnects
        reconnectTimer = setTimeout(connect, Math.min(15000, 1000 * 2 ** failures));
      };
    };

    const onVisibility = () => {
      if (document.hidden) {
        es?.close();
        es = null;
        stopPolling();
        if (reconnectTimer) clearTimeout(reconnectTimer);
      } else {
        connect();
      }
    };

    pollOnce();
    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      es?.close();
      stopPolling();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return { ticks, live, goldHistory };
}

/** Smoothly counts between real ticks; snaps instantly if reduced motion. */
export function useAnimatedPrice(value: number | undefined, reduced: boolean) {
  const [display, setDisplay] = useState<number | undefined>(value);
  const fromRef = useRef<number | undefined>(value);
  useEffect(() => {
    if (value === undefined) return;
    if (reduced || fromRef.current === undefined) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    const dur = 350;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const v = from + (value - from) * k;
      setDisplay(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return display;
}
