"use client";

/* Premium indicator chart — real candles from /candles, every indicator
   computed client-side in lib/indicators.ts. No fake data: honest
   loading / error / empty states, source labelled (gold = GC=F futures). */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries, HistogramSeries, LineSeries, LineStyle, createChart, createSeriesMarkers,
  type IChartApi, type UTCTimestamp,
} from "lightweight-charts";
import { useLivePrices } from "../../../lib/useLivePrices";
import {
  adx, atr, bollinger, breakoutFakeout, buyerSellerSentiment, ema, fibonacci, ichimoku, lastValue,
  lazyTrader, liquidity, macd, moneyFlowIndex, orderFlow, parabolicSar, pivots,
  rsi, scanCandles, signalArrows, sma, smartMoney, sniperZones, stochastic,
  supertrend, volumeProfile, vwap, vwapBands, type ScanRow,
  type Candle, type Series,
} from "../../../lib/indicators";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
const SYMBOLS = ["XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD", "NZD/USD", "USD/JPY", "USD/CHF", "USD/CAD", "BTC/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY", "AUD/JPY", "CHF/JPY", "GBP/CHF", "EUR/CHF", "AUD/NZD"];
const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
const TF_MINUTES: Record<string, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440 };

/* FXDADY drawing tools (/drawing-tools.js): a TradingView-style toolbar
   module that reads chart globals (chart, chartEl, candleSeries, candles,
   tf) set by the chart effect below. It boots once per mounted toolbar —
   if the tab remounts and renders a fresh #dt-bar, it boots again against
   the new elements. Drawings persist per symbol in localStorage. */
let dtBootedBar: Element | null = null;
function ensureDrawingTools(symbol: string) {
  if (typeof window === "undefined") return;
  const bar = document.getElementById("dt-bar");
  if (!bar) return;
  const w = window as unknown as Record<string, unknown>;
  const handle = w.__fxDrawTools as { setSymbol?: (s: string) => void } | undefined;
  if (handle && dtBootedBar === bar) { handle.setSymbol?.(symbol); return; }
  dtBootedBar = bar;
  const s = document.createElement("script");
  s.src = `/drawing-tools.js?boot=${Date.now()}`;
  s.async = true;
  s.onload = () => {
    (w.__fxDrawTools as { setSymbol?: (s: string) => void } | undefined)?.setSymbol?.(symbol);
  };
  document.head.appendChild(s);
}

type ToggleKey =
  | "ema" | "sma" | "bollinger" | "vwap" | "ichimoku" | "supertrend" | "sar"
  | "fibonacci" | "pivots" | "volume" | "rsi" | "macd" | "stochastic" | "atr" | "adx" | "signals"
  | "volProfile" | "vwapBands" | "mfi" | "orderFlow" | "liquidity" | "smc" | "scanner"
  | "sniper" | "signalV1" | "signalV2" | "volumeSignal" | "lazy" | "breakout" | "sentiment";

const GROUPS: { title: string; items: { key: ToggleKey; label: string }[] }[] = [
  { title: "Trend overlays", items: [
    { key: "ema", label: "EMA 9/21/50/200" }, { key: "sma", label: "SMA 20/50" },
    { key: "bollinger", label: "Bollinger Bands" }, { key: "vwap", label: "VWAP" },
    { key: "ichimoku", label: "Ichimoku Cloud" }, { key: "supertrend", label: "Supertrend" },
    { key: "sar", label: "Parabolic SAR" },
  ]},
  { title: "Levels", items: [
    { key: "fibonacci", label: "Fibonacci" }, { key: "pivots", label: "Pivots S/R" },
    { key: "signals", label: "Signal Entry/SL/TP" },
  ]},
  { title: "Volume & Flow", items: [
    { key: "volProfile", label: "Volume Profile POC/VAH/VAL" },
    { key: "vwapBands", label: "VWAP Bands" },
    { key: "mfi", label: "Money Flow Index" },
    { key: "orderFlow", label: "Order Flow Delta*" },
    { key: "sentiment", label: "Buyers vs Sellers Sitting" },
    { key: "volumeSignal", label: "Volume Signal" },
  ]},
  { title: "Smart Money & Liquidity", items: [
    { key: "liquidity", label: "Liquidity Levels/Profile" },
    { key: "smc", label: "Smart Money Concepts" },
    { key: "sniper", label: "FXD Sniper Zones" },
    { key: "breakout", label: "Breakout / Fakeout" },
  ]},
  { title: "Signal Indicators", items: [
    { key: "signalV1", label: "Signal Indicators" },
    { key: "signalV2", label: "Signals Indicator 2.0" },
    { key: "lazy", label: "Lazy Trader (Simple)" },
    { key: "scanner", label: "Built-in Scanner" },
  ]},
  { title: "Oscillators", items: [
    { key: "volume", label: "Volume" }, { key: "rsi", label: "RSI 14" },
    { key: "macd", label: "MACD" }, { key: "stochastic", label: "Stochastic" },
    { key: "atr", label: "ATR 14" }, { key: "adx", label: "ADX / DI" },
  ]},
];

const ALL_OFF: Record<ToggleKey, boolean> = {
  ema: false, sma: false, bollinger: false, vwap: false, ichimoku: false,
  supertrend: false, sar: false, fibonacci: false, pivots: false,
  volume: false, rsi: false, macd: false, stochastic: false, atr: false,
  adx: false, signals: true,
  volProfile: false, vwapBands: false, mfi: false, orderFlow: false,
  liquidity: false, smc: false, scanner: false, sniper: false,
  signalV1: false, signalV2: false, volumeSignal: false, lazy: false, breakout: false,
  sentiment: true,
};
const PRESETS: Record<string, Partial<Record<ToggleKey, boolean>>> = {
  Clean: {},
  Trend: { ema: true, bollinger: true, supertrend: true, adx: true, volume: true },
  Momentum: { ema: true, rsi: true, macd: true, stochastic: true, volume: true },
  "Smart Money": { vwap: true, vwapBands: true, liquidity: true, smc: true, sniper: true, volProfile: true, fibonacci: true, atr: true },
  "Order Flow": { volProfile: true, vwap: true, vwapBands: true, mfi: true, orderFlow: true, sentiment: true, volume: true, volumeSignal: true },
  "Lazy Simple": { lazy: true, signalV2: true, scanner: true },
  "All Premium": { ema: true, sma: true, bollinger: true, vwap: true, vwapBands: true, ichimoku: true, supertrend: true, sar: true, fibonacci: true, pivots: true, volume: true, rsi: true, macd: true, stochastic: true, atr: true, adx: true, volProfile: true, mfi: true, orderFlow: true, liquidity: true, smc: true, scanner: true, sniper: true, signalV1: true, signalV2: true, volumeSignal: true, lazy: true, breakout: true, sentiment: true },
};

type SignalRow = { symbol?: string; direction?: string; status?: string; entry?: number; sl?: number; tp1?: number; tp2?: number; tp3?: number };

const fmt = (v: number | null | undefined, symbol: string) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString(undefined, { minimumFractionDigits: symbol.includes("JPY") ? 3 : symbol === "XAU/USD" || symbol === "BTC/USD" ? 2 : 5, maximumFractionDigits: symbol.includes("JPY") ? 3 : symbol === "XAU/USD" || symbol === "BTC/USD" ? 2 : 5 });

export default function PremiumChart() {
  const [symbol, setSymbol] = useState("XAU/USD");
  const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>("15m");
  const [preset, setPreset] = useState("Trend");
  const [toggles, setToggles] = useState<Record<ToggleKey, boolean>>({ ...ALL_OFF, ...PRESETS.Trend });
  const [panelOpen, setPanelOpen] = useState(false);
  const [indicatorSearch, setIndicatorSearch] = useState("");
  const [candles, setCandles] = useState<Candle[]>([]);
  const [source, setSource] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const loading = loadedKey !== `${symbol}:${timeframe}`;
  const [error, setError] = useState("");
  const [retryTick, setRetryTick] = useState(0);
  const [signals, setSignals] = useState<SignalRow[]>([]);
  const [hover, setHover] = useState<Candle | null>(null);
  const [scanRows, setScanRows] = useState<ScanRow[]>([]);
  const [scanKey, setScanKey] = useState("");
  const scanning = toggles.scanner && scanKey !== timeframe;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const indicatorMenuRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<{ key: string; from: number; to: number } | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { ticks } = useLivePrices();
  const liveTick = ticks[symbol];

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/candles?symbol=${encodeURIComponent(symbol)}&interval=${timeframe}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        const seen = new Set<number>();
        const rows = ((j.candles || []) as Candle[])
          .filter((c) => [c.time, c.open, c.high, c.low, c.close].every(Number.isFinite) && !seen.has(c.time) && seen.add(c.time))
          .sort((a, b) => a.time - b.time);
        setCandles(rows); setSource(j.source || ""); if (rows.length) setError("");
        if (!rows.length) setError(j.error || "Candle feed returned no data.");
      })
      .catch(() => { if (!cancelled) setError("Could not reach the candle feed."); })
      .finally(() => { if (!cancelled) setLoadedKey(`${symbol}:${timeframe}`); });
    const t = setInterval(() => {
      fetch(`${API}/candles?symbol=${encodeURIComponent(symbol)}&interval=${timeframe}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => { if (!cancelled && (j.candles || []).length) setCandles([...j.candles].sort((a: Candle, b: Candle) => a.time - b.time)); })
        .catch(() => {});
    }, 30000);
    return () => { cancelled = true; clearInterval(t); };
  }, [symbol, timeframe, retryTick]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/all-paid-signals`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        const all = Object.values(j).filter(Array.isArray).flat() as SignalRow[];
        setSignals(all.filter((x) => !x.status || ["ACTIVE", "PROTECTED", "OPEN"].includes(String(x.status).toUpperCase())));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!toggles.scanner) return;
    let cancelled = false;
    Promise.all(SYMBOLS.slice(0, 10).map((sym) =>
      fetch(`${API}/candles?symbol=${encodeURIComponent(sym)}&interval=${timeframe}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => scanCandles(sym, (j.candles || []) as Candle[]))
        .catch(() => null),
    )).then((rows) => {
      if (!cancelled) { setScanRows(rows.filter(Boolean) as ScanRow[]); setScanKey(timeframe); }
    });
    return () => { cancelled = true; };
  }, [toggles.scanner, timeframe]);

  const computed = useMemo(() => {
    if (candles.length < 30) return null;
    const closes = candles.map((c) => c.close);
    return {
      ema9: ema(closes, 9), ema21: ema(closes, 21), ema50: ema(closes, 50), ema200: ema(closes, 200),
      sma20: sma(closes, 20), sma50: sma(closes, 50),
      bb: bollinger(candles), vw: vwap(candles), ichi: ichimoku(candles),
      st: supertrend(candles), sar: parabolicSar(candles),
      rsi: rsi(candles), macd: macd(candles), stoch: stochastic(candles),
      atr: atr(candles), adx: adx(candles),
      fib: fibonacci(candles), piv: pivots(candles),
      vwb: vwapBands(candles), vp: volumeProfile(candles),
      mfi: moneyFlowIndex(candles), flow: orderFlow(candles),
      liq: liquidity(candles), smc: smartMoney(candles),
      sniper: sniperZones(candles), breakouts: breakoutFakeout(candles),
      arrows: signalArrows(candles), lazy: lazyTrader(candles),
    };
  }, [candles]);

  const sentiment = useMemo(
    () => buyerSellerSentiment(candles, liveTick ? { bid: liveTick.bid, ask: liveTick.ask, price: liveTick.price } : undefined),
    [candles, liveTick],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !candles.length || !computed) return;
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#3f3a30", fontSize: 11 },
      grid: { vertLines: { color: "rgba(146,96,10,0.12)" }, horzLines: { color: "rgba(146,96,10,0.12)" } },
      rightPriceScale: { borderColor: "rgba(146,96,10,0.35)" },
      timeScale: { borderColor: "rgba(146,96,10,0.35)", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "rgba(184,134,11,0.55)" }, horzLine: { color: "rgba(184,134,11,0.55)" } },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    });
    chartRef.current = chart;
    const toData = (s: Series) =>
      candles.flatMap((c, i) => (s[i] === null ? [] : [{ time: c.time as UTCTimestamp, value: s[i] as number }]));
    const line = (s: Series, color: string, width: 1 | 2 = 1, pane = 0, style = LineStyle.Solid) => {
      const series = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      series.setData(toData(s));
      return series;
    };

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#059669", downColor: "#e11d48", borderUpColor: "#059669", borderDownColor: "#e11d48",
      wickUpColor: "#10b981", wickDownColor: "#f43f5e",
    });
    candleSeries.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));

    /* Publish the globals the drawing-tools module reads, then boot it
       (or switch its per-symbol storage when only the symbol changed). */
    const dtw = window as unknown as Record<string, unknown>;
    dtw.chart = chart;
    dtw.chartEl = el;
    dtw.candleSeries = candleSeries;
    dtw.candles = candles.map((c) => ({ t: c.time, o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume }));
    dtw.tf = TF_MINUTES[timeframe] ?? 15;
    ensureDrawingTools(symbol);

    if (toggles.ema) {
      line(computed.ema9, "#facc15", 2); line(computed.ema21, "#22d3ee", 2);
      line(computed.ema50, "#a3a3a3", 1); line(computed.ema200, "#f472b6", 2);
    }
    if (toggles.sma) { line(computed.sma20, "#64748b"); line(computed.sma50, "#94a3b8", 1, 0, LineStyle.Dashed); }
    if (toggles.bollinger) {
      line(computed.bb.upper, "rgba(146,96,10,0.75)"); line(computed.bb.mid, "rgba(146,96,10,0.45)", 1, 0, LineStyle.Dotted);
      line(computed.bb.lower, "rgba(146,96,10,0.75)");
    }
    if (toggles.vwap) line(computed.vw.series, "#f59e0b", 2);
    if (toggles.ichimoku) {
      line(computed.ichi.tenkan, "#38bdf8"); line(computed.ichi.kijun, "#fb7185");
      line(computed.ichi.senkouA, "rgba(52,211,153,0.7)"); line(computed.ichi.senkouB, "rgba(244,114,182,0.7)");
    }
    if (toggles.supertrend) {
      const up: Series = computed.st.line.map((v, i) => (computed.st.direction[i] === 1 ? v : null));
      const down: Series = computed.st.line.map((v, i) => (computed.st.direction[i] === -1 ? v : null));
      line(up, "#34d399", 2); line(down, "#fb7185", 2);
    }
    if (toggles.sar) {
      const sarSeries = chart.addSeries(LineSeries, { color: "#fde68a", lineWidth: 1, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2, priceLineVisible: false, lastValueVisible: false }, 0);
      sarSeries.setData(toData(computed.sar));
    }
    const priceLine = (price: number, color: string, title: string, style = LineStyle.Dashed) =>
      candleSeries.createPriceLine({ price, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true, title });
    if (toggles.fibonacci && computed.fib) computed.fib.levels.forEach((l) => priceLine(l.price, "rgba(250,204,21,0.55)", `Fib ${l.label}`, LineStyle.Dotted));
    if (toggles.pivots && computed.piv) computed.piv.levels.forEach((l) =>
      priceLine(l.price, l.label === "Pivot" ? "#facc15" : l.label.startsWith("R") ? "rgba(251,113,133,0.7)" : "rgba(52,211,153,0.7)", l.label));
    if (toggles.signals) {
      signals.filter((s) => s.symbol === symbol).slice(0, 3).forEach((s) => {
        if (s.entry) priceLine(Number(s.entry), "#facc15", `${s.direction || ""} Entry`, LineStyle.Solid);
        if (s.sl) priceLine(Number(s.sl), "#fb7185", "SL");
        if (s.tp1) priceLine(Number(s.tp1), "#34d399", "TP1");
        if (s.tp2) priceLine(Number(s.tp2), "#34d399", "TP2");
        if (s.tp3) priceLine(Number(s.tp3), "#34d399", "TP3");
      });
    }

    if (toggles.vwapBands) {
      line(computed.vwb.upper1, "rgba(245,158,11,0.55)", 1, 0, LineStyle.Dashed);
      line(computed.vwb.lower1, "rgba(245,158,11,0.55)", 1, 0, LineStyle.Dashed);
      line(computed.vwb.upper2, "rgba(245,158,11,0.3)", 1, 0, LineStyle.Dotted);
      line(computed.vwb.lower2, "rgba(245,158,11,0.3)", 1, 0, LineStyle.Dotted);
    }
    if (toggles.volProfile && computed.vp) {
      priceLine(computed.vp.poc, "#facc15", "POC", LineStyle.Solid);
      priceLine(computed.vp.vah, "rgba(100,116,139,0.9)", "VAH");
      priceLine(computed.vp.val, "rgba(100,116,139,0.9)", "VAL");
    }
    if (toggles.liquidity) computed.liq.levels.forEach((l) =>
      priceLine(l.price, l.kind === "pool" ? "rgba(34,211,238,0.8)" : "rgba(250,204,21,0.65)", l.label, LineStyle.Dotted));
    if (toggles.smc) {
      computed.smc.levels.forEach((l) =>
        priceLine(l.price, l.kind === "ob" ? "rgba(52,211,153,0.75)" : "rgba(192,132,252,0.75)", l.label, LineStyle.Dotted));
      priceLine(computed.smc.equilibrium, "rgba(100,116,139,0.7)", "Premium/Discount EQ");
    }
    if (toggles.sniper && computed.sniper) computed.sniper.levels.forEach((l) =>
      priceLine(l.price, "#f472b6", l.label, LineStyle.Solid));
    if (toggles.lazy) {
      line(computed.lazy.fast, "#34d399", 2);
      line(computed.lazy.slow, "#fb7185", 2);
    }
    /* Markers: signals, SMC, liquidity sweeps, breakout/fakeout, volume. */
    const markerList: { time: UTCTimestamp; position: "aboveBar" | "belowBar"; color: string; shape: "arrowUp" | "arrowDown" | "circle" | "square"; text: string }[] = [];
    const pushMarkers = (items: { index: number; kind: string; label: string }[], color: string) =>
      items.forEach((m) => {
        const c = candles[m.index]; if (!c) return;
        const buy = m.kind === "buy" || m.label.includes("↑");
        markerList.push({
          time: c.time as UTCTimestamp,
          position: buy ? "belowBar" : "aboveBar",
          color: m.kind === "fakeout" || m.kind === "sweep" ? "#facc15" : buy ? "#34d399" : "#fb7185",
          shape: m.kind === "buy" ? "arrowUp" : m.kind === "sell" ? "arrowDown" : m.kind === "breakout" ? (buy ? "arrowUp" : "arrowDown") : "circle",
          text: m.label,
        });
        void color;
      });
    if (toggles.signalV1) pushMarkers(computed.arrows.v1, "#34d399");
    if (toggles.signalV2) pushMarkers(computed.arrows.v2, "#facc15");
    if (toggles.volumeSignal) pushMarkers(computed.arrows.volumeSignals, "#22d3ee");
    if (toggles.smc) pushMarkers(computed.smc.markers, "#737373");
    if (toggles.liquidity) pushMarkers(computed.liq.markers, "#facc15");
    if (toggles.breakout) pushMarkers(computed.breakouts, "#facc15");
    if (markerList.length) {
      markerList.sort((a, b) => (a.time as number) - (b.time as number));
      createSeriesMarkers(candleSeries, markerList.slice(-60));
    }

    /* Oscillator panes, in fixed order so heights stay sensible. */
    let pane = 1;
    const paneHeights: number[] = [];
    if (toggles.volume) {
      const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, pane++);
      vol.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: c.close >= c.open ? "rgba(52,211,153,0.55)" : "rgba(251,113,133,0.55)" })));
      paneHeights.push(70);
    }
    if (toggles.rsi) {
      const s = line(computed.rsi, "#737373", 2, pane);
      s.createPriceLine({ price: 70, color: "rgba(251,113,133,0.6)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "70" });
      s.createPriceLine({ price: 30, color: "rgba(52,211,153,0.6)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "30" });
      pane++; paneHeights.push(90);
    }
    if (toggles.macd) {
      const hist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      hist.setData(candles.flatMap((c, i) => computed.macd.hist[i] === null ? [] : [{
        time: c.time as UTCTimestamp, value: computed.macd.hist[i] as number,
        color: (computed.macd.hist[i] as number) >= 0 ? "rgba(52,211,153,0.6)" : "rgba(251,113,133,0.6)",
      }]));
      line(computed.macd.line, "#22d3ee", 2, pane); line(computed.macd.signal, "#f472b6", 1, pane);
      pane++; paneHeights.push(90);
    }
    if (toggles.stochastic) {
      line(computed.stoch.k, "#facc15", 2, pane); line(computed.stoch.d, "#a3a3a3", 1, pane);
      pane++; paneHeights.push(80);
    }
    if (toggles.atr) { line(computed.atr, "#f59e0b", 2, pane); pane++; paneHeights.push(70); }
    if (toggles.adx) {
      line(computed.adx.adx, "#facc15", 2, pane);
      line(computed.adx.plusDI, "#34d399", 1, pane); line(computed.adx.minusDI, "#fb7185", 1, pane);
      pane++; paneHeights.push(80);
    }
    if (toggles.mfi) {
      const s2 = line(computed.mfi, "#22d3ee", 2, pane);
      s2.createPriceLine({ price: 80, color: "rgba(251,113,133,0.6)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "80" });
      s2.createPriceLine({ price: 20, color: "rgba(52,211,153,0.6)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "20" });
      pane++; paneHeights.push(80);
    }
    if (toggles.orderFlow) {
      const deltaHist = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
      deltaHist.setData(candles.flatMap((c, i) => computed.flow.delta[i] === null ? [] : [{
        time: c.time as UTCTimestamp, value: computed.flow.delta[i] as number,
        color: (computed.flow.delta[i] as number) >= 0 ? "rgba(52,211,153,0.65)" : "rgba(251,113,133,0.65)",
      }]));
      line(computed.flow.cumulative, "#facc15", 2, pane);
      pane++; paneHeights.push(90);
    }
    try {
      const panes = chart.panes();
      paneHeights.forEach((h, i) => panes[i + 1]?.setHeight(h));
    } catch { /* pane sizing is cosmetic */ }
    const viewKey = `${symbol}:${timeframe}`;
    if (viewRef.current?.key === viewKey) {
      chart.timeScale().setVisibleLogicalRange({ from: viewRef.current.from, to: viewRef.current.to });
    } else {
      chart.timeScale().setVisibleLogicalRange({ from: Math.max(candles.length - 140, 0), to: candles.length + 4 });
    }

    const byTime = new Map(candles.map((c) => [c.time, c]));
    const onCrosshair = (param: { time?: unknown }) => {
      const t = typeof param.time === "number" ? param.time : null;
      setHover(t !== null ? byTime.get(t) || null : null);
    };
    chart.subscribeCrosshairMove(onCrosshair as never);
    return () => {
      const range = chart.timeScale().getVisibleLogicalRange();
      if (range) viewRef.current = { key: `${symbol}:${timeframe}`, from: range.from, to: range.to };
      chart.unsubscribeCrosshairMove(onCrosshair as never);
      if (chartRef.current === chart) chartRef.current = null;
      chart.remove();
    };
  }, [candles, computed, toggles, signals, symbol, timeframe]);

  const last = candles[candles.length - 1];
  const shown = hover || last;
  const legend: { label: string; value: string; color: string }[] = computed && last ? [
    ...(toggles.ema ? [
      { label: "EMA9", value: fmt(lastValue(computed.ema9), symbol), color: "#facc15" },
      { label: "EMA21", value: fmt(lastValue(computed.ema21), symbol), color: "#22d3ee" },
      { label: "EMA50", value: fmt(lastValue(computed.ema50), symbol), color: "#a3a3a3" },
      { label: "EMA200", value: fmt(lastValue(computed.ema200), symbol), color: "#f472b6" },
    ] : []),
    ...(toggles.vwap ? [{ label: computed.vw.volumeWeighted ? "VWAP" : "VWAP*", value: fmt(lastValue(computed.vw.series), symbol), color: "#f59e0b" }] : []),
    ...(toggles.supertrend ? [{ label: "Supertrend", value: `${fmt(lastValue(computed.st.line), symbol)} ${computed.st.direction[computed.st.direction.length - 1] === 1 ? "▲" : "▼"}`, color: "#34d399" }] : []),
    ...(toggles.rsi ? [{ label: "RSI", value: lastValue(computed.rsi)?.toFixed(1) || "—", color: "#737373" }] : []),
    ...(toggles.macd ? [{ label: "MACD", value: lastValue(computed.macd.line)?.toFixed(4) || "—", color: "#22d3ee" }] : []),
    ...(toggles.stochastic ? [{ label: "Stoch %K", value: lastValue(computed.stoch.k)?.toFixed(1) || "—", color: "#facc15" }] : []),
    ...(toggles.atr ? [{ label: "ATR", value: fmt(lastValue(computed.atr), symbol), color: "#f59e0b" }] : []),
    ...(toggles.adx ? [{ label: "ADX", value: lastValue(computed.adx.adx)?.toFixed(1) || "—", color: "#facc15" }] : []),
    ...(toggles.mfi ? [{ label: "MFI", value: lastValue(computed.mfi)?.toFixed(1) || "—", color: "#22d3ee" }] : []),
    ...(toggles.volProfile && computed.vp ? [{ label: "POC", value: fmt(computed.vp.poc, symbol), color: "#facc15" }] : []),
    ...(toggles.orderFlow ? [{ label: "CumDelta*", value: lastValue(computed.flow.cumulative)?.toFixed(0) || "—", color: "#facc15" }, { label: "Buy%", value: `${lastValue(computed.flow.buyPct)?.toFixed(0) || "—"}%`, color: "#34d399" }] : []),
    ...(toggles.signalV2 ? [{ label: "Signal 2.0", value: `${computed.arrows.latestScore}/6`, color: "#facc15" }] : []),
    ...(toggles.lazy ? [{ label: "Lazy Trader", value: computed.lazy.verdict, color: computed.lazy.verdict === "BUY" ? "#34d399" : computed.lazy.verdict === "SELL" ? "#fb7185" : "#facc15" }] : []),
  ] : [];

  const applyPreset = (name: string) => {
    setPreset(name);
    setToggles({ ...ALL_OFF, signals: toggles.signals, ...PRESETS[name] });
  };
  const activeCount = Object.values(toggles).filter(Boolean).length;
  const zoomChart = (factor: number) => {
    const chart = chartRef.current;
    if (!chart) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) { chart.timeScale().fitContent(); return; }
    const center = (range.from + range.to) / 2;
    const half = Math.max(((range.to - range.from) / 2) * factor, 5);
    chart.timeScale().setVisibleLogicalRange({ from: center - half, to: center + half });
  };
  const resetZoom = () => {
    viewRef.current = null;
    chartRef.current?.timeScale().setVisibleLogicalRange({ from: Math.max(candles.length - 140, 0), to: candles.length + 4 });
  };
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPanelOpen(false); };
    const onPointerDown = (e: PointerEvent) => {
      if (indicatorMenuRef.current && !indicatorMenuRef.current.contains(e.target as Node)) setPanelOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [panelOpen]);
  const compact = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 0 });

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
      <div className="ep-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-1 text-lg font-black">Premium Chart</h2>
          <select value={symbol} onChange={(e) => { setSymbol(e.target.value); if (e.target.value === "XAU/USD" && timeframe === "1m") setTimeframe("5m"); }} aria-label="Symbol"
            className="h-10 rounded-xl border border-[#EFE6CB] bg-white px-2 text-sm font-black text-[#8C6D1F]">
            {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <div className="flex overflow-hidden rounded-xl border border-neutral-300/25" role="group" aria-label="Timeframe">
            {TIMEFRAMES.map((tf) => (
              <button key={tf} type="button" onClick={() => setTimeframe(symbol === "XAU/USD" && tf === "1m" ? "5m" : tf)} aria-pressed={timeframe === tf} title={symbol === "XAU/USD" && tf === "1m" ? "Gold 1m feed unavailable — opens 5m" : undefined}
                className={`h-10 px-2.5 text-xs font-black transition sm:px-3 ${timeframe === tf ? "bg-gradient-to-br from-[#D9A92C] to-[#B8912A] text-white" : "bg-white text-neutral-700 hover:bg-amber-50"}`}>
                {tf.toUpperCase()}
              </button>
            ))}
          </div>
        </div>


        {symbol === "XAU/USD" && <p className="mt-1.5 text-[11px] font-bold text-neutral-500">Gold 1m bars are not published by the candle feed, so gold opens on 5m. All other timeframes are live.</p>}
        {shown && (
          <p className="mt-2 text-xs font-bold tabular-nums text-neutral-700" aria-live="off">
            {symbol} {timeframe.toUpperCase()} · O {fmt(shown.open, symbol)} H {fmt(shown.high, symbol)} L {fmt(shown.low, symbol)}{" "}
            C <span className={shown.close >= shown.open ? "text-emerald-300" : "text-rose-300"}>{fmt(shown.close, symbol)}</span>
            {liveTick && <span className="text-amber-800"> · Live {fmt(liveTick.price, symbol)}</span>}
            {source && <span className="text-neutral-500"> · {source}</span>}
          </p>
        )}
        {legend.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-black tabular-nums">
            {legend.map((l) => <span key={l.label} style={{ color: l.color }}>{l.label} {l.value}</span>)}
          </div>
        )}

        <div className="mt-3">
          <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-[#EFE6CB] bg-[#fffdf7] sm:min-h-[520px]">
            {loading && !candles.length && <div className="absolute inset-0 z-10 grid place-items-center text-sm font-black text-neutral-700">Loading real candles…</div>}
            {loading && candles.length > 0 && <div className="absolute bottom-3 left-[60px] z-20 rounded-full bg-white/95 px-3 py-1.5 text-xs font-black text-amber-900 shadow">Updating {symbol} {timeframe.toUpperCase()}…</div>}
            {!loading && error && !candles.length && (
              <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center">
                <div>
                  <p className="text-sm font-bold text-rose-700">Chart unavailable — {error}<br />
                  <span className="text-neutral-500">No fake candles are shown.</span></p>
                  <button type="button" onClick={() => { setLoadedKey(""); setRetryTick((t) => t + 1); }} className="mt-3 h-11 rounded-xl bg-gradient-to-b from-yellow-200 to-amber-500 px-5 text-sm font-black text-black">Retry</button>
                </div>
              </div>
            )}
            {!loading && !error && candles.length > 0 && candles.length < 30 && (
              <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-sm font-bold text-neutral-700">Only {candles.length} real candles returned — indicators need at least 30. Try another timeframe.</div>
            )}
            <div ref={containerRef} id="dt-chart" className="h-[420px] w-full sm:h-[520px]" aria-label={`${symbol} ${timeframe} premium indicator chart`} />

            {/* Drawing tools: canvas overlay + left toolbar + floating favourites bar.
                Buttons are built by /drawing-tools.js into #dt-bar / #dt-float. */}
            <canvas id="dt-canvas" aria-hidden="true" />
            <div id="dt-bar" role="group" aria-label="Chart drawing tools" />
            <input id="dt-text-input" type="text" placeholder="Type label, then Enter" autoComplete="off" aria-label="Drawing text label" />
            <div id="dt-editbar" hidden />
            <div id="dt-float" role="group" aria-label="Favourite drawing tools" />
            <button type="button" id="dt-float-show" title="Show drawing tools bar" aria-label="Show drawing tools bar" style={{ display: "none" }} />

            {/* Indicators: panel is an anchored dropdown directly under this bar */}
            <div ref={indicatorMenuRef} className="absolute left-[52px] top-3 z-30 sm:left-[60px]">
              <button type="button" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen} aria-haspopup="dialog" aria-controls="chart-indicators-panel"
                className="flex h-11 items-center gap-2 rounded-xl border border-amber-300 bg-white/95 px-3.5 text-sm font-black text-amber-900 shadow-[0_10px_30px_-10px_rgba(250,204,21,0.7)] backdrop-blur transition hover:bg-amber-50">
                Indicators
                <span className="grid min-w-6 place-items-center rounded-full bg-gradient-to-b from-yellow-200 to-amber-500 px-1.5 py-0.5 text-[11px] font-black text-black" aria-label={`${activeCount} indicators on`}>{activeCount}</span>
                <span aria-hidden="true">{panelOpen ? "▲" : "▼"}</span>
              </button>

            {panelOpen && (
              <div id="chart-indicators-panel" role="dialog" aria-label="Choose indicators"
                className="absolute left-0 top-full z-30 mt-2 flex max-h-[348px] w-[min(340px,calc(100vw-4.5rem))] origin-top-left flex-col overflow-hidden rounded-2xl border border-amber-200 bg-white/98 shadow-[0_24px_60px_-18px_rgba(0,0,0,0.95)] backdrop-blur sm:max-h-[448px]">
                <div className="flex items-center gap-2 border-b border-amber-100 px-4 py-3">
                  <h3 className="text-sm font-black text-neutral-900">Indicators</h3>
                  <span className="rounded-full bg-yellow-400/15 px-2 py-0.5 text-[11px] font-black text-yellow-200">{activeCount} on</span>
                  <button type="button" onClick={() => setPanelOpen(false)} aria-label="Close indicators panel"
                    className="ml-auto grid h-9 w-9 place-items-center rounded-full border border-amber-200 bg-white text-base font-black text-neutral-800 transition hover:border-yellow-200/60 hover:text-amber-800">×</button>
                </div>
                <div className="border-b border-amber-100 px-4 py-3">
                  <input value={indicatorSearch} onChange={(e) => setIndicatorSearch(e.target.value)} type="search"
                    placeholder="Search indicators…" aria-label="Search indicators"
                    className="h-11 w-full rounded-xl border border-amber-200 bg-white px-3 text-sm font-bold text-neutral-900 outline-none placeholder:text-neutral-500 focus:border-yellow-200/70" />
                  <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Indicator presets">
                    {Object.keys(PRESETS).map((name) => (
                      <button key={name} type="button" onClick={() => applyPreset(name)} aria-pressed={preset === name}
                        className={`rounded-full border px-2.5 py-1.5 text-[11px] font-black transition ${preset === name ? "border-yellow-200 bg-gradient-to-b from-yellow-200 to-amber-500 text-black" : "border-amber-200 bg-white text-neutral-700 hover:border-amber-400"}`}>
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
                  {GROUPS.map((group) => {
                    const items = group.items.filter((item) =>
                      `${group.title} ${item.label}`.toLowerCase().includes(indicatorSearch.trim().toLowerCase()));
                    if (!items.length) return null;
                    return (
                      <div key={group.title} className="mb-1">
                        <p className="px-2 pb-1 pt-2.5 text-[10px] font-black uppercase tracking-widest text-neutral-500">{group.title}</p>
                        {items.map((item) => (
                          <button key={item.key} type="button" aria-pressed={toggles[item.key]}
                            onClick={() => { setPreset("Custom"); setToggles((t) => ({ ...t, [item.key]: !t[item.key] })); }}
                            className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-amber-50">
                            <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border text-[13px] font-black ${toggles[item.key] ? "border-yellow-200 bg-gradient-to-b from-yellow-200 to-amber-500 text-black" : "border-neutral-300 bg-white text-transparent"}`}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5"><path d="m4 12.5 5 5L20 6.5" /></svg></span>
                            <span className={`text-sm font-bold ${toggles[item.key] ? "text-amber-900" : "text-neutral-700"}`}>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    );
                  })}
                  {indicatorSearch.trim() && GROUPS.every((g) => g.items.every((item) => !`${g.title} ${item.label}`.toLowerCase().includes(indicatorSearch.trim().toLowerCase()))) && (
                    <p className="px-3 py-6 text-center text-sm font-bold text-neutral-500">No indicator matches “{indicatorSearch}”.</p>
                  )}
                </div>
                <p className="border-t border-amber-100 px-4 py-2.5 text-[11px] font-bold text-neutral-500">Tick to add, untick to remove. Zoom: + / − / Fit, mouse wheel or pinch.</p>
              </div>
            )}
            </div>

            {/* Zoom controls on the chart — kept clear of the right price axis
                (right offset > price-scale width) so the axis strip stays
                hoverable/draggable for price scaling along its full height */}
            <div className="absolute right-[84px] top-3 z-20 flex overflow-hidden rounded-xl border border-amber-200 bg-white/95 shadow-lg backdrop-blur" role="group" aria-label="Chart zoom controls">
              <button type="button" onClick={() => zoomChart(0.65)} aria-label="Zoom in" title="Zoom in"
                className="grid h-11 w-11 place-items-center text-xl font-black text-amber-900 transition hover:bg-amber-50">+</button>
              <button type="button" onClick={() => zoomChart(1.55)} aria-label="Zoom out" title="Zoom out"
                className="grid h-11 w-11 place-items-center border-x border-neutral-300/20 text-xl font-black text-amber-900 transition hover:bg-amber-50">−</button>
              <button type="button" onClick={resetZoom} aria-label="Reset zoom, fit chart" title="Fit / reset zoom"
                className="grid h-11 w-11 place-items-center text-base font-black text-amber-900 transition hover:bg-amber-50">Fit</button>
            </div>
          </div>

          <p className="mt-2 px-1 text-[11px] leading-5 text-neutral-500">
            Indicators are computed from real candles. Gold uses COMEX GC=F futures.
            {computed && !computed.vw.volumeWeighted && toggles.vwap ? " VWAP* uses typical-price average (feed has no FX volume)." : ""}
            {computed?.piv && toggles.pivots ? ` Pivots: ${computed.piv.basis}.` : ""}
            {toggles.orderFlow ? " Order Flow* delta is approximated from candle close-location x volume — no tick/footprint feed." : ""}
            {toggles.volProfile && computed?.vp && !computed.vp.hasVolume ? " Volume Profile uses candle-count weighting (feed has no FX volume)." : ""}
          </p>
        </div>


        {toggles.sentiment && sentiment && (
          <section className="mt-3 rounded-2xl border border-neutral-300/20 bg-neutral-400/[0.06] p-3 sm:p-4" aria-label="Buyers versus sellers sitting">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black">Buyers vs Sellers Sitting</h3>
              <span className="text-xs font-bold text-neutral-500">{symbol} · {timeframe.toUpperCase()} · last 10 candles</span>
              <span className={`ml-auto rounded-full border px-3 py-1 text-xs font-black ${sentiment.recent.buyPct >= 58 ? "border-emerald-300/50 bg-emerald-400/15 text-emerald-200" : sentiment.recent.buyPct <= 42 ? "border-rose-300/50 bg-rose-400/15 text-rose-200" : "border-yellow-300/50 bg-yellow-400/15 text-yellow-200"}`}>
                {sentiment.verdict}
              </span>
            </div>

            <div className="mt-3 flex h-12 overflow-hidden rounded-full border border-white/10 shadow-[inset_0_2px_8px_rgba(0,0,0,0.55)]" role="img"
              aria-label={`Buyers ${sentiment.recent.buyPct.toFixed(1)} percent, sellers ${sentiment.recent.sellPct.toFixed(1)} percent`}>
              <div className="grid min-w-[92px] place-items-center bg-gradient-to-r from-emerald-600 to-emerald-400 px-2 text-sm font-black text-black transition-[width] duration-700 ease-out"
                style={{ width: `${sentiment.recent.buyPct}%` }}>
                Buyers {sentiment.recent.buyPct.toFixed(1)}%
              </div>
              <div className="grid min-w-[92px] flex-1 place-items-center bg-gradient-to-r from-rose-500 to-rose-700 px-2 text-sm font-black text-white transition-[width] duration-700 ease-out">
                Sellers {sentiment.recent.sellPct.toFixed(1)}% 
              </div>
            </div>

            <div className="relative mt-3 h-3 rounded-full bg-gradient-to-r from-rose-500 via-neutral-400/40 to-emerald-400" aria-label={`Long short pressure ${sentiment.pressure.toFixed(0)}`}>
              <span className="absolute top-1/2 h-6 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-yellow-300 shadow-[0_0_14px_rgba(250,204,21,0.9)] transition-[left] duration-700"
                style={{ left: `${(sentiment.pressure + 100) / 2}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px] font-black text-neutral-500">
              <span>◀ Short pressure</span><span className="tabular-nums text-yellow-200">{sentiment.pressure >= 0 ? "+" : ""}{sentiment.pressure.toFixed(0)}</span><span>Long pressure ▶</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4 lg:grid-cols-8">
              {[
                ["Buy volume*", compact(sentiment.recent.buyVolume), "text-emerald-300"],
                ["Sell volume*", compact(sentiment.recent.sellVolume), "text-rose-300"],
                ["Delta (10)", `${sentiment.recent.delta >= 0 ? "+" : ""}${compact(sentiment.recent.delta)}`, sentiment.recent.delta >= 0 ? "text-emerald-300" : "text-rose-300"],
                ["Cum. delta*", sentiment.cumulativeDelta === null ? "—" : `${sentiment.cumulativeDelta >= 0 ? "+" : ""}${compact(sentiment.cumulativeDelta)}`, "text-yellow-200"],
                ["Buyer candles", `${sentiment.recent.buyerCandles}/${sentiment.recent.candles}`, "text-emerald-300"],
                ["Seller candles", `${sentiment.recent.sellerCandles}/${sentiment.recent.candles}`, "text-rose-300"],
                ["Bid / Ask", sentiment.bid !== null && sentiment.ask !== null ? `${fmt(sentiment.bid, symbol)} / ${fmt(sentiment.ask, symbol)}` : "Feed n/a", "text-cyan-200"],
                ["Spread / Imbalance", sentiment.spread !== null ? `${fmt(sentiment.spread, symbol)} · ${sentiment.quoteImbalance === null ? "—" : `${sentiment.quoteImbalance >= 0 ? "+" : ""}${sentiment.quoteImbalance.toFixed(0)}`}` : "Feed n/a", "text-cyan-200"],
              ].map(([label, value, color]) => (
                <div key={label} className="rounded-xl border border-neutral-300/15 bg-white/80 px-2 py-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-neutral-300">{label}</p>
                  <p className={`mt-0.5 truncate text-[13px] font-black tabular-nums ${color}`}>{value}</p>
                </div>
              ))}
            </div>

            <p className="mt-2 text-xs font-bold tabular-nums text-neutral-700">
              Liquidity sitting above: <span className="text-cyan-200">{sentiment.liquidityAbove ? `${sentiment.liquidityAbove.label} @ ${fmt(sentiment.liquidityAbove.price, symbol)}` : "none mapped"}</span>
              {" · "}below: <span className="text-yellow-200">{sentiment.liquidityBelow ? `${sentiment.liquidityBelow.label} @ ${fmt(sentiment.liquidityBelow.price, symbol)}` : "none mapped"}</span>
            </p>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[13px] font-bold tabular-nums">
                <thead><tr className="text-neutral-300"><th className="py-1 pr-3">Scope</th><th className="pr-3">Buyers</th><th className="pr-3">Sellers</th><th className="pr-3">Split</th><th className="pr-3">Delta*</th><th>Candles</th></tr></thead>
                <tbody>
                  {[...sentiment.windows, ...sentiment.sessions].map((row) => (
                    <tr key={row.label} className="border-t border-neutral-300/10">
                      <td className="py-1.5 pr-3 font-black text-neutral-900">{row.label}</td>
                      <td className="pr-3 text-emerald-300">{row.buyPct.toFixed(1)}%</td>
                      <td className="pr-3 text-rose-300">{row.sellPct.toFixed(1)}%</td>
                      <td className="pr-3"><span className="flex h-2.5 w-32 overflow-hidden rounded-full bg-rose-500/70"><span className="h-full bg-emerald-400 transition-[width] duration-700" style={{ width: `${row.buyPct}%` }} /></span></td>
                      <td className={`pr-3 ${row.delta >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{row.delta >= 0 ? "+" : ""}{compact(row.delta)}</td>
                      <td>{row.candles}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-neutral-500">
              *Estimated sitting pressure from real candle volume split by close location + order-flow delta approximation
              {sentiment.hasVolume ? "" : " (feed has no FX volume, so candles are equally weighted)"}.
              This is not broker account positioning — no retail long/short account feed is connected.
              Bid/ask imbalance uses the live tick when that symbol is streaming.
            </p>
          </section>
        )}

        {toggles.volProfile && computed?.vp && (
          <div className="mt-3 rounded-2xl border border-neutral-300/20 bg-neutral-400/[0.06] p-3" aria-label="Volume profile histogram">
            <h3 className="mb-2 text-[11px] font-black uppercase tracking-widest text-neutral-300">
              Volume Profile · POC {fmt(computed.vp.poc, symbol)} · VAH {fmt(computed.vp.vah, symbol)} · VAL {fmt(computed.vp.val, symbol)}
            </h3>
            <div className="flex h-20 items-end gap-[2px]">
              {computed.vp.bins.map((b, i) => (
                <div key={i} title={`${fmt(b.price, symbol)} · ${b.pct.toFixed(0)}%`}
                  className={`flex-1 rounded-t ${Math.abs(b.price - (computed.vp?.poc || 0)) < Math.abs((computed.vp?.vah || 0) - (computed.vp?.val || 0)) / 24 ? "bg-yellow-400" : b.price <= (computed.vp?.vah || 0) && b.price >= (computed.vp?.val || 0) ? "bg-neutral-400/80" : "bg-neutral-400/30"}`}
                  style={{ height: `${Math.max(b.pct, 3)}%` }} />
              ))}
            </div>
          </div>
        )}

        {toggles.scanner && (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-neutral-300/20 bg-neutral-400/[0.06] p-3" aria-label="Built-in scanner">
            <h3 className="mb-2 text-[11px] font-black uppercase tracking-widest text-neutral-300">
              Built-in Scanner · {timeframe.toUpperCase()} {scanning ? "· scanning…" : ""}
            </h3>
            {scanRows.length === 0 && !scanning ? (
              <p className="text-sm font-bold text-neutral-500">Scanner returned no rows — candle feed unavailable for these symbols right now.</p>
            ) : (
              <table className="w-full min-w-[560px] text-left text-[13px] font-bold tabular-nums">
                <thead><tr className="text-neutral-300"><th className="py-1 pr-3">Symbol</th><th className="pr-3">Trend</th><th className="pr-3">RSI</th><th className="pr-3">Change</th><th className="pr-3">Breakout</th><th>Score</th></tr></thead>
                <tbody>
                  {[...scanRows].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).map((r) => (
                    <tr key={r.symbol} className="border-t border-neutral-300/10">
                      <td className="py-1.5 pr-3"><button type="button" onClick={() => setSymbol(r.symbol)} className="font-black text-amber-800 hover:underline">{r.symbol}</button></td>
                      <td className={`pr-3 ${r.trend.includes("Up") ? "text-emerald-300" : "text-rose-300"}`}>{r.trend}</td>
                      <td className="pr-3">{r.rsi?.toFixed(1) || "—"}</td>
                      <td className={`pr-3 ${r.changePct >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{r.changePct >= 0 ? "+" : ""}{r.changePct.toFixed(2)}%</td>
                      <td className="pr-3">{r.breakout}</td>
                      <td className={r.score > 0 ? "text-emerald-300" : r.score < 0 ? "text-rose-300" : ""}>{r.score > 0 ? "+" : ""}{r.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
