"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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

type LiveState = {
  ticks: Record<string, LiveTick>;
  live: boolean;
  goldHistory: { t: number; v: number }[];
};

/**
 * Real tick stream, shared by every subscriber: ONE SSE connection to
 * /live-prices-stream for the whole page (previously each component
 * opened its own stream + poller), 1s polling fallback on
 * /live-prices-detail then /live-prices. Pauses when the tab is hidden;
 * reconnects with backoff. Only real ticks — never interpolated.
 */
const EMPTY: LiveState = { ticks: {}, live: false, goldHistory: [] };
let state: LiveState = EMPTY;
const listeners = new Set<() => void>();
let started = false;

function emit(next: LiveState) {
  state = next;
  listeners.forEach((fn) => fn());
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;

  let es: EventSource | null = null;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const prevPrice: Record<string, number> = {};

  // Visual updates throttled to ~1/sec: SSE can fire several times a
  // second and re-rendering/flashing on every event reads as flicker.
  // The latest real tick per symbol is buffered and flushed on the
  // throttle boundary, so the price shown is always a real tick.
  const VISUAL_THROTTLE_MS = 450;
  type RawTick = { price: number; bid?: number; ask?: number; source?: string; ts?: number; seq?: number };
  const pending = new Map<string, RawTick>();
  let lastFlushAt = 0;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    flushTimer = undefined;
    if (!pending.size) return;
    const entries = [...pending.entries()];
    pending.clear();
    lastFlushAt = Date.now();
    let ticks = state.ticks;
    let changed = false;
    for (const [symbol, t] of entries) {
      if (!Number.isFinite(t.price)) continue;
      const prevTick = ticks[symbol];
      // Dedupe identical price/bid/ask: keeping the old object (and its
      // direction) stops colour toggling on repeated identical ticks.
      if (prevTick && prevTick.price === t.price && prevTick.bid === t.bid && prevTick.ask === t.ask) {
        continue;
      }
      const prev = prevPrice[symbol];
      if (!changed) {
        ticks = { ...ticks };
        changed = true;
      }
      ticks[symbol] = {
        symbol,
        price: t.price,
        bid: t.bid,
        ask: t.ask,
        source: t.source,
        ts: t.ts ? t.ts * (t.ts < 1e12 ? 1000 : 1) : Date.now(),
        seq: t.seq,
        // Direction sticky on unchanged price: only a real move flips it.
        dir:
          prev === undefined ? 0 : t.price > prev ? 1 : t.price < prev ? -1 : (prevTick?.dir ?? 0),
      };
      prevPrice[symbol] = t.price;
    }
    let goldHistory = state.goldHistory;
    const gold = entries.find(([sym]) => sym === "XAU/USD")?.[1];
    if (gold && Number.isFinite(gold.price)) {
      if (!goldHistory.length || goldHistory[goldHistory.length - 1].v !== gold.price) {
        goldHistory = [
          ...goldHistory,
          { t: gold.ts ? gold.ts * (gold.ts < 1e12 ? 1000 : 1) : Date.now(), v: gold.price },
        ].slice(-80);
      }
    }
    failures = 0;
    if (changed || goldHistory !== state.goldHistory || !state.live) {
      emit({ ticks, live: true, goldHistory });
    }
  };

  const apply = (entries: [string, RawTick][]) => {
    if (!entries.length) return;
    for (const [symbol, t] of entries) {
      if (Number.isFinite(t.price)) pending.set(symbol, t);
    }
    if (!pending.size) return;
    const wait = VISUAL_THROTTLE_MS - (Date.now() - lastFlushAt);
    if (wait <= 0) {
      if (flushTimer) clearTimeout(flushTimer);
      flush();
    } else if (!flushTimer) {
      flushTimer = setTimeout(flush, wait);
    }
  };

  const pollOnce = async () => {
    try {
      const r = await fetch(`${API}/live-prices-detail`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
      if (r.ok) {
        const j = await r.json();
        apply(Object.entries(j.prices || {}));
        return;
      }
      throw new Error("detail unavailable");
    } catch {
      try {
        const r = await fetch(`${API}/live-prices`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        const j = (await r.json()) as Record<string, string>;
        apply(
          Object.entries(j).map(([s, v]) => [s, { price: Number(v) }] as [string, { price: number }])
        );
      } catch {
        if (state.live) emit({ ...state, live: false });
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
    if (document.hidden || es) return;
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
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = undefined;
      pending.clear();
      lastFlushAt = 0; // first tick back is shown immediately
    } else {
      pollOnce();
      connect();
    }
  };

  pollOnce();
  connect();
  document.addEventListener("visibilitychange", onVisibility);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  start();
  return () => {
    listeners.delete(fn);
  };
}

export function useLivePrices(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY
  );
}

/**
 * Smoothly counts between real ticks; snaps instantly if reduced motion.
 * Always starts from the value currently on screen, so a new tick arriving
 * mid-animation never makes the number jump backwards (a flicker source).
 */
export function useAnimatedPrice(value: number | undefined, reduced: boolean) {
  const [display, setDisplay] = useState<number | undefined>(value);
  const displayRef = useRef<number | undefined>(value);
  useEffect(() => {
    if (value === undefined || value === displayRef.current) return;
    if (reduced || displayRef.current === undefined) {
      displayRef.current = value;
      setDisplay(value);
      return;
    }
    const from = displayRef.current;
    const start = performance.now();
    const dur = 600;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const eased = 1 - (1 - k) ** 3;
      const v = from + (value - from) * eased;
      displayRef.current = v;
      setDisplay(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else displayRef.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return display;
}
