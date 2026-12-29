"use client";

/* Premium indicator chart — real candles from /candles, every indicator
   computed client-side in lib/indicators.ts. No fake data: honest
   loading / error / empty states, source labelled (gold = GC=F futures). */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries, HistogramSeries, LineSeries, LineStyle, createChart, createSeriesMarkers,
  type IChartApi, type UTCTimestamp,
} from "lightweight-charts";
import {
  adx, atr, bollinger, breakoutFakeout, ema, fibonacci, ichimoku, lastValue,
  lazyTrader, liquidity, macd, moneyFlowIndex, orderFlow, parabolicSar, pivots,
  rsi, scanCandles, signalArrows, sma, smartMoney, sniperZones, stochastic,
  supertrend, volumeProfile, vwap, vwapBands, type ScanRow,
  type Candle, type Series,
} from "../../../lib/indicators";

const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
const SYMBOLS = ["XAU/USD", "EUR/USD", "GBP/USD", "AUD/USD", "NZD/USD", "USD/JPY", "USD/CHF", "USD/CAD", "BTC/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY", "AUD/JPY", "CHF/JPY", "GBP/CHF", "EUR/CHF", "AUD/NZD"];
const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;

type ToggleKey =
  | "ema" | "sma" | "bollinger" | "vwap" | "ichimoku" | "supertrend" | "sar"
  | "fibonacci" | "pivots" | "volume" | "rsi" | "macd" | "stochastic" | "atr" | "adx" | "signals"
  | "volProfile" | "vwapBands" | "mfi" | "orderFlow" | "liquidity" | "smc" | "scanner"
  | "sniper" | "signalV1" | "signalV2" | "volumeSignal" | "lazy" | "breakout";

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
};
const PRESETS: Record<string, Partial<Record<ToggleKey, boolean>>> = {
  Clean: {},
  Trend: { ema: true, bollinger: true, supertrend: true, adx: true, volume: true },
  Momentum: { ema: true, rsi: true, macd: true, stochastic: true, volume: true },
  "Smart Money": { vwap: true, vwapBands: true, liquidity: true, smc: true, sniper: true, volProfile: true, fibonacci: true, atr: true },
  "Order Flow": { volProfile: true, vwap: true, vwapBands: true, mfi: true, orderFlow: true, volume: true, volumeSignal: true },
  "Lazy Simple": { lazy: true, signalV2: true, scanner: true },
  "All Premium": { ema: true, sma: true, bollinger: true, vwap: true, vwapBands: true, ichimoku: true, supertrend: true, sar: true, fibonacci: true, pivots: true, volume: true, rsi: true, macd: true, stochastic: true, atr: true, adx: true, volProfile: true, mfi: true, orderFlow: true, liquidity: true, smc: true, scanner: true, sniper: true, signalV1: true, signalV2: true, volumeSignal: true, lazy: true, breakout: true },
};

type SignalRow = { symbol?: string; direction?: string; entry?: number; sl?: number; tp1?: number; tp2?: number; tp3?: number };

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
  const [candles, setCandles] = useState<Candle[]>([]);
  const [source, setSource] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const loading = loadedKey !== `${symbol}:${timeframe}`;
  const [error, setError] = useState("");
  const [signals, setSignals] = useState<SignalRow[]>([]);
  const [hover, setHover] = useState<Candle | null>(null);
  const [scanRows, setScanRows] = useState<ScanRow[]>([]);
  const [scanKey, setScanKey] = useState("");
  const scanning = toggles.scanner && scanKey !== timeframe;
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/candles?symbol=${encodeURIComponent(symbol)}&interval=${timeframe}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        const rows = (j.candles || []) as Candle[];
        setCandles(rows); setSource(j.source || ""); if (rows.length) setError("");
        if (!rows.length) setError(j.error || "Candle feed returned no data.");
      })
      .catch(() => { if (!cancelled) setError("Could not reach the candle feed."); })
      .finally(() => { if (!cancelled) setLoadedKey(`${symbol}:${timeframe}`); });
    const t = setInterval(() => {
      fetch(`${API}/candles?symbol=${encodeURIComponent(symbol)}&interval=${timeframe}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => { if (!cancelled && (j.candles || []).length) setCandles(j.candles); })
        .catch(() => {});
    }, 60000);
    return () => { cancelled = true; clearInterval(t); };
  }, [symbol, timeframe]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/all-paid-signals`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        setSignals([...(j.aiSignals || []), ...(j.strategyASignals || []), ...(j.strategyCSignals || []), ...(j.signals || [])]);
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

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !candles.length || !computed) return;
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: "#c4b5fd", fontSize: 11 },
      grid: { vertLines: { color: "rgba(167,139,250,0.08)" }, horzLines: { color: "rgba(167,139,250,0.08)" } },
      rightPriceScale: { borderColor: "rgba(167,139,250,0.25)" },
      timeScale: { borderColor: "rgba(167,139,250,0.25)", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "rgba(250,204,21,0.5)" }, horzLine: { color: "rgba(250,204,21,0.5)" } },
    });
    const toData = (s: Series) =>
      candles.flatMap((c, i) => (s[i] === null ? [] : [{ time: c.time as UTCTimestamp, value: s[i] as number }]));
    const line = (s: Series, color: string, width: 1 | 2 = 1, pane = 0, style = LineStyle.Solid) => {
      const series = chart.addSeries(LineSeries, { color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
      series.setData(toData(s));
      return series;
    };

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#34d399", downColor: "#fb7185", borderUpColor: "#34d399", borderDownColor: "#fb7185",
      wickUpColor: "#6ee7b7", wickDownColor: "#fda4af",
    });
    candleSeries.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));

    if (toggles.ema) {
      line(computed.ema9, "#facc15", 2); line(computed.ema21, "#22d3ee", 2);
      line(computed.ema50, "#a78bfa", 1); line(computed.ema200, "#f472b6", 2);
    }
    if (toggles.sma) { line(computed.sma20, "#e2e8f0"); line(computed.sma50, "#94a3b8", 1, 0, LineStyle.Dashed); }
    if (toggles.bollinger) {
      line(computed.bb.upper, "rgba(167,139,250,0.8)"); line(computed.bb.mid, "rgba(167,139,250,0.45)", 1, 0, LineStyle.Dotted);
      line(computed.bb.lower, "rgba(167,139,250,0.8)");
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
      priceLine(computed.vp.vah, "rgba(167,139,250,0.9)", "VAH");
      priceLine(computed.vp.val, "rgba(167,139,250,0.9)", "VAL");
    }
    if (toggles.liquidity) computed.liq.levels.forEach((l) =>
      priceLine(l.price, l.kind === "pool" ? "rgba(34,211,238,0.8)" : "rgba(250,204,21,0.65)", l.label, LineStyle.Dotted));
    if (toggles.smc) {
      computed.smc.levels.forEach((l) =>
        priceLine(l.price, l.kind === "ob" ? "rgba(52,211,153,0.75)" : "rgba(192,132,252,0.75)", l.label, LineStyle.Dotted));
      priceLine(computed.smc.equilibrium, "rgba(226,232,240,0.6)", "Premium/Discount EQ");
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
    if (toggles.smc) pushMarkers(computed.smc.markers, "#c084fc");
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
      const s = line(computed.rsi, "#c084fc", 2, pane);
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
      line(computed.stoch.k, "#facc15", 2, pane); line(computed.stoch.d, "#a78bfa", 1, pane);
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
    chart.timeScale().fitContent();

    const byTime = new Map(candles.map((c) => [c.time, c]));
    const onCrosshair = (param: { time?: unknown }) => {
      const t = typeof param.time === "number" ? param.time : null;
      setHover(t !== null ? byTime.get(t) || null : null);
    };
    chart.subscribeCrosshairMove(onCrosshair as never);
    return () => { chart.unsubscribeCrosshairMove(onCrosshair as never); chart.remove(); };
  }, [candles, computed, toggles, signals, symbol]);

  const last = candles[candles.length - 1];
  const shown = hover || last;
  const legend: { label: string; value: string; color: string }[] = computed && last ? [
    ...(toggles.ema ? [
      { label: "EMA9", value: fmt(lastValue(computed.ema9), symbol), color: "#facc15" },
      { label: "EMA21", value: fmt(lastValue(computed.ema21), symbol), color: "#22d3ee" },
      { label: "EMA50", value: fmt(lastValue(computed.ema50), symbol), color: "#a78bfa" },
      { label: "EMA200", value: fmt(lastValue(computed.ema200), symbol), color: "#f472b6" },
    ] : []),
    ...(toggles.vwap ? [{ label: computed.vw.volumeWeighted ? "VWAP" : "VWAP*", value: fmt(lastValue(computed.vw.series), symbol), color: "#f59e0b" }] : []),
    ...(toggles.supertrend ? [{ label: "Supertrend", value: `${fmt(lastValue(computed.st.line), symbol)} ${computed.st.direction[computed.st.direction.length - 1] === 1 ? "▲" : "▼"}`, color: "#34d399" }] : []),
    ...(toggles.rsi ? [{ label: "RSI", value: lastValue(computed.rsi)?.toFixed(1) || "—", color: "#c084fc" }] : []),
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

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
      <div className="ep-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-1 text-lg font-black">📊 Premium Chart</h2>
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} aria-label="Symbol"
            className="h-10 rounded-xl border border-violet-300/30 bg-[#1d0b3d] px-2 text-sm font-black text-yellow-200">
            {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <div className="flex overflow-hidden rounded-xl border border-violet-300/25" role="group" aria-label="Timeframe">
            {TIMEFRAMES.map((tf) => (
              <button key={tf} type="button" onClick={() => setTimeframe(tf)} aria-pressed={timeframe === tf}
                className={`h-10 px-2.5 text-xs font-black transition sm:px-3 ${timeframe === tf ? "bg-gradient-to-b from-yellow-200 to-amber-500 text-black" : "bg-violet-400/10 text-violet-200 hover:bg-violet-400/20"}`}>
                {tf.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Indicator presets">
            {Object.keys(PRESETS).map((name) => (
              <button key={name} type="button" onClick={() => applyPreset(name)} aria-pressed={preset === name}
                className={`h-10 rounded-xl border px-3 text-xs font-black transition ${preset === name ? "border-yellow-300/60 bg-yellow-400/20 text-yellow-200" : "border-violet-300/25 bg-violet-400/10 text-violet-200 hover:bg-violet-400/20"}`}>
                {name}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen}
            className="ml-auto h-10 rounded-xl border border-violet-300/30 bg-violet-400/10 px-3 text-xs font-black text-violet-100 lg:hidden">
            Indicators {panelOpen ? "▲" : "▼"}
          </button>
        </div>

        {shown && (
          <p className="mt-2 text-xs font-bold tabular-nums text-slate-300" aria-live="off">
            {symbol} {timeframe.toUpperCase()} · O {fmt(shown.open, symbol)} H {fmt(shown.high, symbol)} L {fmt(shown.low, symbol)}{" "}
            C <span className={shown.close >= shown.open ? "text-emerald-300" : "text-rose-300"}>{fmt(shown.close, symbol)}</span>
            {source && <span className="text-slate-500"> · {source}</span>}
          </p>
        )}
        {legend.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-black tabular-nums">
            {legend.map((l) => <span key={l.label} style={{ color: l.color }}>{l.label} {l.value}</span>)}
          </div>
        )}

        <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_220px]">
          <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-violet-300/20 bg-[#120826]/70 sm:min-h-[520px]">
            {loading && <div className="absolute inset-0 grid place-items-center text-sm font-black text-violet-200">Loading real candles…</div>}
            {!loading && error && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <p className="text-sm font-bold text-rose-200">Chart unavailable — {error}<br />
                <span className="text-slate-400">No fake candles are shown. Try another symbol or timeframe.</span></p>
              </div>
            )}
            <div ref={containerRef} className="h-[420px] w-full sm:h-[520px]" aria-label={`${symbol} ${timeframe} premium indicator chart`} />
          </div>

          <aside className={`${panelOpen ? "block" : "hidden"} space-y-3 lg:block`} aria-label="Indicator toggles">
            {GROUPS.map((group) => (
              <div key={group.title} className="rounded-2xl border border-violet-300/20 bg-violet-400/[0.06] p-3">
                <h3 className="mb-2 text-[11px] font-black uppercase tracking-widest text-violet-300">{group.title}</h3>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <label key={item.key} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-[13px] font-bold text-slate-200 transition hover:bg-violet-400/10">
                      {item.label}
                      <input type="checkbox" checked={toggles[item.key]}
                        onChange={(e) => { setPreset("Custom"); setToggles((t) => ({ ...t, [item.key]: e.target.checked })); }}
                        className="h-4 w-4 shrink-0 accent-yellow-400" />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <p className="px-1 text-[11px] leading-5 text-slate-500">
              Indicators are computed from real candles. Gold uses COMEX GC=F futures.
              {computed && !computed.vw.volumeWeighted && toggles.vwap ? " VWAP* uses typical-price average (feed has no FX volume)." : ""}
              {computed?.piv && toggles.pivots ? ` Pivots: ${computed.piv.basis}.` : ""}
              {toggles.orderFlow ? " Order Flow* delta is approximated from candle close-location x volume — no tick/footprint feed." : ""}
              {toggles.volProfile && computed?.vp && !computed.vp.hasVolume ? " Volume Profile uses candle-count weighting (feed has no FX volume)." : ""}
            </p>
          </aside>
        </div>

        {toggles.volProfile && computed?.vp && (
          <div className="mt-3 rounded-2xl border border-violet-300/20 bg-violet-400/[0.06] p-3" aria-label="Volume profile histogram">
            <h3 className="mb-2 text-[11px] font-black uppercase tracking-widest text-violet-300">
              Volume Profile · POC {fmt(computed.vp.poc, symbol)} · VAH {fmt(computed.vp.vah, symbol)} · VAL {fmt(computed.vp.val, symbol)}
            </h3>
            <div className="flex h-20 items-end gap-[2px]">
              {computed.vp.bins.map((b, i) => (
                <div key={i} title={`${fmt(b.price, symbol)} · ${b.pct.toFixed(0)}%`}
                  className={`flex-1 rounded-t ${Math.abs(b.price - (computed.vp?.poc || 0)) < Math.abs((computed.vp?.vah || 0) - (computed.vp?.val || 0)) / 24 ? "bg-yellow-400" : b.price <= (computed.vp?.vah || 0) && b.price >= (computed.vp?.val || 0) ? "bg-violet-400/80" : "bg-violet-400/30"}`}
                  style={{ height: `${Math.max(b.pct, 3)}%` }} />
              ))}
            </div>
          </div>
        )}

        {toggles.scanner && (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-violet-300/20 bg-violet-400/[0.06] p-3" aria-label="Built-in scanner">
            <h3 className="mb-2 text-[11px] font-black uppercase tracking-widest text-violet-300">
              🔎 Built-in Scanner · {timeframe.toUpperCase()} {scanning ? "· scanning…" : ""}
            </h3>
            {scanRows.length === 0 && !scanning ? (
              <p className="text-sm font-bold text-slate-400">Scanner returned no rows — candle feed unavailable for these symbols right now.</p>
            ) : (
              <table className="w-full min-w-[560px] text-left text-[13px] font-bold tabular-nums">
                <thead><tr className="text-violet-300"><th className="py-1 pr-3">Symbol</th><th className="pr-3">Trend</th><th className="pr-3">RSI</th><th className="pr-3">Change</th><th className="pr-3">Breakout</th><th>Score</th></tr></thead>
                <tbody>
                  {[...scanRows].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).map((r) => (
                    <tr key={r.symbol} className="border-t border-violet-300/10">
                      <td className="py-1.5 pr-3"><button type="button" onClick={() => setSymbol(r.symbol)} className="font-black text-yellow-200 hover:underline">{r.symbol}</button></td>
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
