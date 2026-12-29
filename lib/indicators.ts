/* Premium indicator maths — computed client-side from real candles only.
   Every series is aligned to the candle array; null = not enough history yet. */
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Series = (number | null)[];

const closes = (c: Candle[]) => c.map((x) => x.close);

export function sma(values: number[], period: number): Series {
  const out: Series = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): Series {
  const out: Series = Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function bollinger(c: Candle[], period = 20, mult = 2) {
  const mid = sma(closes(c), period);
  const upper: Series = Array(c.length).fill(null);
  const lower: Series = Array(c.length).fill(null);
  for (let i = period - 1; i < c.length; i++) {
    const slice = closes(c).slice(i - period + 1, i + 1);
    const mean = mid[i] as number;
    const sd = Math.sqrt(slice.reduce((a, v) => a + (v - mean) ** 2, 0) / period);
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { upper, mid, lower };
}

/* Session VWAP: resets each UTC day. FX volume is often 0 from Yahoo —
   then VWAP falls back to cumulative typical-price average, labelled in UI. */
export function vwap(c: Candle[]): { series: Series; volumeWeighted: boolean } {
  const out: Series = Array(c.length).fill(null);
  const hasVolume = c.some((x) => x.volume > 0);
  let day = -1, pv = 0, vol = 0, tpSum = 0, n = 0;
  c.forEach((x, i) => {
    const d = Math.floor(x.time / 86400);
    if (d !== day) { day = d; pv = 0; vol = 0; tpSum = 0; n = 0; }
    const tp = (x.high + x.low + x.close) / 3;
    pv += tp * x.volume; vol += x.volume; tpSum += tp; n++;
    out[i] = hasVolume && vol > 0 ? pv / vol : tpSum / n;
  });
  return { series: out, volumeWeighted: hasVolume };
}

export function rsi(c: Candle[], period = 14): Series {
  const out: Series = Array(c.length).fill(null);
  if (c.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = c[i].close - c[i - 1].close;
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < c.length; i++) {
    const d = c[i].close - c[i - 1].close;
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

function emaOfSeries(values: Series, period: number): Series {
  const out: Series = Array(values.length).fill(null);
  const k = 2 / (period + 1);
  let prev: number | null = null; const seed: number[] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    if (prev === null) {
      seed.push(v);
      if (seed.length === period) { prev = seed.reduce((a, b) => a + b, 0) / period; out[i] = prev; }
    } else { prev = v * k + prev * (1 - k); out[i] = prev; }
  });
  return out;
}

export function macd(c: Candle[]) {
  const fast = ema(closes(c), 12), slow = ema(closes(c), 26);
  const line: Series = c.map((_, i) => (fast[i] !== null && slow[i] !== null ? (fast[i] as number) - (slow[i] as number) : null));
  const signal = emaOfSeries(line, 9);
  const hist: Series = c.map((_, i) => (line[i] !== null && signal[i] !== null ? (line[i] as number) - (signal[i] as number) : null));
  return { line, signal, hist };
}

export function stochastic(c: Candle[], period = 14) {
  const rawK: Series = Array(c.length).fill(null);
  for (let i = period - 1; i < c.length; i++) {
    const slice = c.slice(i - period + 1, i + 1);
    const hh = Math.max(...slice.map((x) => x.high));
    const ll = Math.min(...slice.map((x) => x.low));
    rawK[i] = hh === ll ? 50 : ((c[i].close - ll) / (hh - ll)) * 100;
  }
  const smooth = (s: Series, p: number): Series => {
    const out: Series = Array(s.length).fill(null);
    for (let i = 0; i < s.length; i++) {
      const slice = s.slice(i - p + 1, i + 1);
      if (slice.length === p && slice.every((v) => v !== null)) out[i] = slice.reduce((a, v) => a + (v as number), 0) / p;
    }
    return out;
  };
  const k = smooth(rawK, 3);
  return { k, d: smooth(k, 3) };
}

export function trueRanges(c: Candle[]): number[] {
  return c.map((x, i) => i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - c[i - 1].close), Math.abs(x.low - c[i - 1].close)));
}

export function atr(c: Candle[], period = 14): Series {
  const tr = trueRanges(c);
  const out: Series = Array(c.length).fill(null);
  if (c.length <= period) return out;
  let prev = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = prev;
  for (let i = period + 1; i < c.length; i++) { prev = (prev * (period - 1) + tr[i]) / period; out[i] = prev; }
  return out;
}

export function adx(c: Candle[], period = 14) {
  const n = c.length;
  const plusDI: Series = Array(n).fill(null), minusDI: Series = Array(n).fill(null), adxLine: Series = Array(n).fill(null);
  if (n <= period * 2) return { adx: adxLine, plusDI, minusDI };
  const tr = trueRanges(c);
  let trS = 0, pS = 0, mS = 0;
  const dx: Series = Array(n).fill(null);
  for (let i = 1; i < n; i++) {
    const up = c[i].high - c[i - 1].high, down = c[i - 1].low - c[i].low;
    const plus = up > down && up > 0 ? up : 0;
    const minus = down > up && down > 0 ? down : 0;
    if (i <= period) { trS += tr[i]; pS += plus; mS += minus; }
    else { trS = trS - trS / period + tr[i]; pS = pS - pS / period + plus; mS = mS - mS / period + minus; }
    if (i >= period && trS > 0) {
      plusDI[i] = (pS / trS) * 100; minusDI[i] = (mS / trS) * 100;
      const denom = (plusDI[i] as number) + (minusDI[i] as number);
      dx[i] = denom === 0 ? 0 : (Math.abs((plusDI[i] as number) - (minusDI[i] as number)) / denom) * 100;
    }
  }
  let prev: number | null = null; const seed: number[] = [];
  dx.forEach((v, i) => {
    if (v === null) return;
    if (prev === null) { seed.push(v); if (seed.length === period) { prev = seed.reduce((a, b) => a + b, 0) / period; adxLine[i] = prev; } }
    else { prev = (prev * (period - 1) + v) / period; adxLine[i] = prev; }
  });
  return { adx: adxLine, plusDI, minusDI };
}

export function ichimoku(c: Candle[]) {
  const mid = (i: number, period: number) => {
    if (i < period - 1) return null;
    const slice = c.slice(i - period + 1, i + 1);
    return (Math.max(...slice.map((x) => x.high)) + Math.min(...slice.map((x) => x.low))) / 2;
  };
  const tenkan: Series = c.map((_, i) => mid(i, 9));
  const kijun: Series = c.map((_, i) => mid(i, 26));
  const senkouA: Series = c.map((_, i) => (tenkan[i] !== null && kijun[i] !== null ? ((tenkan[i] as number) + (kijun[i] as number)) / 2 : null));
  const senkouB: Series = c.map((_, i) => mid(i, 52));
  const chikou: Series = c.map((x) => x.close);
  return { tenkan, kijun, senkouA, senkouB, chikou };
}

export function supertrend(c: Candle[], period = 10, mult = 3): { line: Series; direction: (1 | -1 | null)[] } {
  const a = atr(c, period);
  const line: Series = Array(c.length).fill(null);
  const direction: (1 | -1 | null)[] = Array(c.length).fill(null);
  let finalUpper = Infinity, finalLower = -Infinity, dir: 1 | -1 = 1;
  c.forEach((x, i) => {
    if (a[i] === null) return;
    const hl2 = (x.high + x.low) / 2;
    const basicUpper = hl2 + mult * (a[i] as number);
    const basicLower = hl2 - mult * (a[i] as number);
    finalUpper = basicUpper < finalUpper || c[i - 1].close > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || c[i - 1].close < finalLower ? basicLower : finalLower;
    if (dir === 1 && x.close < finalLower) dir = -1;
    else if (dir === -1 && x.close > finalUpper) dir = 1;
    direction[i] = dir;
    line[i] = dir === 1 ? finalLower : finalUpper;
  });
  return { line, direction };
}

export function parabolicSar(c: Candle[], step = 0.02, max = 0.2): Series {
  const out: Series = Array(c.length).fill(null);
  if (c.length < 2) return out;
  let up = c[1].close >= c[0].close;
  let sar = up ? c[0].low : c[0].high;
  let ep = up ? c[0].high : c[0].low;
  let af = step;
  for (let i = 1; i < c.length; i++) {
    sar = sar + af * (ep - sar);
    if (up) {
      sar = Math.min(sar, c[i - 1].low, i > 1 ? c[i - 2].low : sar);
      if (c[i].low < sar) { up = false; sar = ep; ep = c[i].low; af = step; }
      else if (c[i].high > ep) { ep = c[i].high; af = Math.min(af + step, max); }
    } else {
      sar = Math.max(sar, c[i - 1].high, i > 1 ? c[i - 2].high : sar);
      if (c[i].high > sar) { up = true; sar = ep; ep = c[i].high; af = step; }
      else if (c[i].low < ep) { ep = c[i].low; af = Math.min(af + step, max); }
    }
    out[i] = sar;
  }
  return out;
}

/* Classic floor pivots from the previous UTC day present in the data. */
export function pivots(c: Candle[]) {
  if (!c.length) return null;
  const lastDay = Math.floor(c[c.length - 1].time / 86400);
  const prev = c.filter((x) => Math.floor(x.time / 86400) === lastDay - 1);
  const src = prev.length >= 3 ? prev : c.slice(-Math.min(c.length, 96));
  const high = Math.max(...src.map((x) => x.high));
  const low = Math.min(...src.map((x) => x.low));
  const close = src[src.length - 1].close;
  const p = (high + low + close) / 3;
  return {
    basis: prev.length >= 3 ? "previous UTC day" : "recent range (no full prior day in feed)",
    levels: [
      { label: "R3", price: high + 2 * (p - low) }, { label: "R2", price: p + (high - low) },
      { label: "R1", price: 2 * p - low }, { label: "Pivot", price: p },
      { label: "S1", price: 2 * p - high }, { label: "S2", price: p - (high - low) },
      { label: "S3", price: low - 2 * (high - p) },
    ],
  };
}

/* Fibonacci retracement of the visible swing (min low → max high, direction-aware). */
export function fibonacci(c: Candle[]) {
  if (c.length < 10) return null;
  let hiI = 0, loI = 0;
  c.forEach((x, i) => { if (x.high > c[hiI].high) hiI = i; if (x.low < c[loI].low) loI = i; });
  const high = c[hiI].high, low = c[loI].low, range = high - low;
  const uptrend = hiI > loI;
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  return {
    uptrend, high, low,
    levels: ratios.map((r) => ({ label: `${(r * 100).toFixed(1)}%`, price: uptrend ? high - range * r : low + range * r })),
  };
}

export const lastValue = (s: Series): number | null => {
  for (let i = s.length - 1; i >= 0; i--) if (s[i] !== null) return s[i];
  return null;
};

/* ---- Premium suite 2.0: volume profile, flow, liquidity, SMC, signals ----
   All computed from real candles. Order-flow delta is an approximation from
   candle close location x volume (no tick/footprint feed) — labelled in UI. */

export function vwapBands(c: Candle[]) {
  const base = vwap(c);
  const upper1: Series = Array(c.length).fill(null), lower1: Series = Array(c.length).fill(null);
  const upper2: Series = Array(c.length).fill(null), lower2: Series = Array(c.length).fill(null);
  let day = -1, pv = 0, pv2 = 0, vol = 0;
  c.forEach((x, i) => {
    const d = Math.floor(x.time / 86400);
    if (d !== day) { day = d; pv = 0; pv2 = 0; vol = 0; }
    const tp = (x.high + x.low + x.close) / 3;
    const w = x.volume > 0 ? x.volume : 1;
    pv += tp * w; pv2 += tp * tp * w; vol += w;
    const mean = pv / vol;
    const sd = Math.sqrt(Math.max(pv2 / vol - mean * mean, 0));
    if (base.series[i] !== null) {
      upper1[i] = mean + sd; lower1[i] = mean - sd;
      upper2[i] = mean + 2 * sd; lower2[i] = mean - 2 * sd;
    }
  });
  return { ...base, upper1, lower1, upper2, lower2 };
}

export function volumeProfile(c: Candle[], rows = 24) {
  if (c.length < 10) return null;
  const high = Math.max(...c.map((x) => x.high));
  const low = Math.min(...c.map((x) => x.low));
  const step = (high - low) / rows || 1;
  const bins = Array(rows).fill(0);
  const hasVolume = c.some((x) => x.volume > 0);
  c.forEach((x) => {
    const w = hasVolume ? Math.max(x.volume, 0) : 1;
    const from = Math.max(0, Math.floor((x.low - low) / step));
    const to = Math.min(rows - 1, Math.floor((x.high - low) / step));
    const share = w / (to - from + 1);
    for (let b = from; b <= to; b++) bins[b] += share;
  });
  const total = bins.reduce((a, b) => a + b, 0) || 1;
  const pocIdx = bins.indexOf(Math.max(...bins));
  let vaVol = bins[pocIdx], vaLo = pocIdx, vaHi = pocIdx;
  while (vaVol < total * 0.7 && (vaLo > 0 || vaHi < rows - 1)) {
    const below = vaLo > 0 ? bins[vaLo - 1] : -1;
    const above = vaHi < rows - 1 ? bins[vaHi + 1] : -1;
    if (above >= below) { vaHi++; vaVol += bins[vaHi]; } else { vaLo--; vaVol += bins[vaLo]; }
  }
  return {
    poc: low + (pocIdx + 0.5) * step,
    vah: low + (vaHi + 1) * step,
    val: low + vaLo * step,
    hasVolume,
    bins: bins.map((v, i) => ({ price: low + (i + 0.5) * step, volume: v, pct: (v / Math.max(...bins)) * 100 })),
  };
}

export function moneyFlowIndex(c: Candle[], period = 14): Series {
  const out: Series = Array(c.length).fill(null);
  const tp = c.map((x) => (x.high + x.low + x.close) / 3);
  for (let i = period; i < c.length; i++) {
    let pos = 0, neg = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const flow = tp[j] * (c[j].volume > 0 ? c[j].volume : 1);
      if (tp[j] > tp[j - 1]) pos += flow; else if (tp[j] < tp[j - 1]) neg += flow;
    }
    out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  }
  return out;
}

/* Order flow approximation: delta = volume x close-location value.
   Buy/sell pressure + cumulative delta. NOT tick data — labelled in UI. */
export function orderFlow(c: Candle[]) {
  const delta: Series = c.map((x) => {
    const range = x.high - x.low;
    const clv = range === 0 ? 0 : ((x.close - x.low) - (x.high - x.close)) / range;
    return clv * (x.volume > 0 ? x.volume : 1);
  });
  const cumulative: Series = [];
  let sum = 0, day = -1;
  c.forEach((x, i) => {
    const d = Math.floor(x.time / 86400);
    if (d !== day) { day = d; sum = 0; }
    sum += delta[i] as number;
    cumulative.push(sum);
  });
  const buyPct: Series = c.map((x) => {
    const range = x.high - x.low;
    return range === 0 ? 50 : ((x.close - x.low) / range) * 100;
  });
  return { delta, cumulative, buyPct, hasVolume: c.some((x) => x.volume > 0) };
}

export type Level = { price: number; label: string; kind: "liquidity" | "pool" | "sweep" | "ob" | "fvg" | "sniper" };
export type Marker = { index: number; kind: "buy" | "sell" | "sweep" | "bos" | "choch" | "breakout" | "fakeout"; label: string };

function swings(c: Candle[], left = 3, right = 3) {
  const highs: { i: number; price: number }[] = [], lows: { i: number; price: number }[] = [];
  for (let i = left; i < c.length - right; i++) {
    const slice = c.slice(i - left, i + right + 1);
    if (c[i].high === Math.max(...slice.map((x) => x.high))) highs.push({ i, price: c[i].high });
    if (c[i].low === Math.min(...slice.map((x) => x.low))) lows.push({ i, price: c[i].low });
  }
  return { highs, lows };
}

export function liquidity(c: Candle[]) {
  const a = atr(c); const tol = (lastValue(a) || 0) * 0.15;
  const { highs, lows } = swings(c);
  const levels: Level[] = [];
  const cluster = (pts: { i: number; price: number }[], label: string) => {
    const used = new Set<number>();
    pts.forEach((p, idx) => {
      if (used.has(idx)) return;
      const group = pts.filter((q, j) => Math.abs(q.price - p.price) <= tol && (used.add(j), true));
      if (group.length >= 2) levels.push({ price: group.reduce((s, q) => s + q.price, 0) / group.length, label: `${label} x${group.length}`, kind: "liquidity" });
    });
  };
  cluster(highs, "Equal highs liquidity");
  cluster(lows, "Equal lows liquidity");
  const recentHigh = Math.max(...c.slice(-50).map((x) => x.high));
  const recentLow = Math.min(...c.slice(-50).map((x) => x.low));
  levels.push({ price: recentHigh, label: "Buy-side liquidity pool", kind: "pool" });
  levels.push({ price: recentLow, label: "Sell-side liquidity pool", kind: "pool" });
  const markers: Marker[] = [];
  c.forEach((x, i) => {
    if (i < 20) return;
    const priorHigh = Math.max(...c.slice(i - 20, i).map((y) => y.high));
    const priorLow = Math.min(...c.slice(i - 20, i).map((y) => y.low));
    if (x.high > priorHigh && x.close < priorHigh) markers.push({ index: i, kind: "sweep", label: "Liquidity sweep ↑" });
    if (x.low < priorLow && x.close > priorLow) markers.push({ index: i, kind: "sweep", label: "Liquidity sweep ↓" });
  });
  return { levels: levels.slice(0, 10), markers: markers.slice(-12) };
}

export function smartMoney(c: Candle[]) {
  const { highs, lows } = swings(c);
  const markers: Marker[] = [];
  const levels: Level[] = [];
  let trend: 1 | -1 = 1;
  const lastHighs = highs.slice(-6), lastLows = lows.slice(-6);
  c.forEach((x, i) => {
    const ph = [...highs].reverse().find((h) => h.i < i - 3);
    const pl = [...lows].reverse().find((l) => l.i < i - 3);
    if (ph && x.close > ph.price && c[i - 1].close <= ph.price) {
      markers.push({ index: i, kind: trend === 1 ? "bos" : "choch", label: trend === 1 ? "BOS" : "CHoCH" });
      trend = 1;
    }
    if (pl && x.close < pl.price && c[i - 1].close >= pl.price) {
      markers.push({ index: i, kind: trend === -1 ? "bos" : "choch", label: trend === -1 ? "BOS" : "CHoCH" });
      trend = -1;
    }
  });
  /* Order blocks: last opposite candle before a strong displacement. */
  const a = atr(c);
  for (let i = 2; i < c.length; i++) {
    const body = Math.abs(c[i].close - c[i].open);
    if (a[i] && body > (a[i] as number) * 1.4) {
      const prev = c[i - 1];
      if (c[i].close > c[i].open && prev.close < prev.open)
        levels.push({ price: prev.low, label: "Bullish order block", kind: "ob" });
      if (c[i].close < c[i].open && prev.close > prev.open)
        levels.push({ price: prev.high, label: "Bearish order block", kind: "ob" });
    }
  }
  /* Fair value gaps (3-candle imbalance), unfilled only. */
  for (let i = 2; i < c.length; i++) {
    if (c[i].low > c[i - 2].high && !c.slice(i + 1).some((x) => x.low <= c[i - 2].high))
      levels.push({ price: (c[i].low + c[i - 2].high) / 2, label: "Bullish FVG", kind: "fvg" });
    if (c[i].high < c[i - 2].low && !c.slice(i + 1).some((x) => x.high >= c[i - 2].low))
      levels.push({ price: (c[i].high + c[i - 2].low) / 2, label: "Bearish FVG", kind: "fvg" });
  }
  const rangeHigh = lastHighs.length ? Math.max(...lastHighs.map((h) => h.price)) : Math.max(...c.map((x) => x.high));
  const rangeLow = lastLows.length ? Math.min(...lastLows.map((l) => l.price)) : Math.min(...c.map((x) => x.low));
  const equilibrium = (rangeHigh + rangeLow) / 2;
  return { markers: markers.slice(-14), levels: levels.slice(-8), premiumAbove: equilibrium, equilibrium, rangeHigh, rangeLow };
}

/* FXD Sniper-style (original): sniper entry zone = confluence of EMA21,
   VWAP and nearest liquidity/order-block, with ATR stop/target plan. */
export function sniperZones(c: Candle[]) {
  const closesArr = closes(c);
  const e21 = ema(closesArr, 21), vw = vwap(c).series, a = atr(c);
  const i = c.length - 1;
  if (!c.length || e21[i] === null || vw[i] === null || a[i] === null) return null;
  const zone = ((e21[i] as number) + (vw[i] as number)) / 2;
  const atrV = a[i] as number;
  const bullish = c[i].close >= zone;
  return {
    bullish,
    levels: [
      { price: zone, label: "🎯 Sniper entry zone", kind: "sniper" as const },
      { price: bullish ? zone - atrV : zone + atrV, label: "Sniper SL (1 ATR)", kind: "sniper" as const },
      { price: bullish ? zone + 2 * atrV : zone - 2 * atrV, label: "Sniper TP (2R)", kind: "sniper" as const },
    ],
  };
}

export function breakoutFakeout(c: Candle[], lookback = 20) {
  const markers: Marker[] = [];
  const a = atr(c);
  c.forEach((x, i) => {
    if (i < lookback) return;
    const prior = c.slice(i - lookback, i);
    const hi = Math.max(...prior.map((y) => y.high));
    const lo = Math.min(...prior.map((y) => y.low));
    const volAvg = prior.reduce((s, y) => s + y.volume, 0) / lookback;
    const strongVol = volAvg === 0 || x.volume > volAvg * 1.2;
    if (x.close > hi && strongVol) markers.push({ index: i, kind: "breakout", label: "Breakout ↑" });
    else if (x.close < lo && strongVol) markers.push({ index: i, kind: "breakout", label: "Breakout ↓" });
    else if (x.high > hi && x.close < hi && a[i] && x.high - hi > (a[i] as number) * 0.2)
      markers.push({ index: i, kind: "fakeout", label: "Fakeout ↑" });
    else if (x.low < lo && x.close > lo && a[i] && lo - x.low > (a[i] as number) * 0.2)
      markers.push({ index: i, kind: "fakeout", label: "Fakeout ↓" });
  });
  return markers.slice(-16);
}

/* Signal indicators: confluence arrows. v1 = EMA cross + RSI filter.
   2.0 = weighted score (EMA trend, RSI, MACD, Supertrend, VWAP, volume)
   with score label. Volume signal = volume spike + direction candle. */
export function signalArrows(c: Candle[]) {
  const closesArr = closes(c);
  const e9 = ema(closesArr, 9), e21 = ema(closesArr, 21), r = rsi(c);
  const m = macd(c), st = supertrend(c), vw = vwap(c).series;
  const v1: Marker[] = [], v2: (Marker & { score: number })[] = [], volumeSignals: Marker[] = [];
  c.forEach((x, i) => {
    if (i < 30 || e9[i] === null || e21[i] === null || e9[i - 1] === null || e21[i - 1] === null) return;
    const crossUp = (e9[i - 1] as number) <= (e21[i - 1] as number) && (e9[i] as number) > (e21[i] as number);
    const crossDown = (e9[i - 1] as number) >= (e21[i - 1] as number) && (e9[i] as number) < (e21[i] as number);
    if (crossUp && (r[i] ?? 50) < 70) v1.push({ index: i, kind: "buy", label: "BUY" });
    if (crossDown && (r[i] ?? 50) > 30) v1.push({ index: i, kind: "sell", label: "SELL" });
    let score = 0;
    if ((e9[i] as number) > (e21[i] as number)) score += 2; else score -= 2;
    if ((r[i] ?? 50) > 55) score += 1; else if ((r[i] ?? 50) < 45) score -= 1;
    if (m.hist[i] !== null) score += (m.hist[i] as number) > 0 ? 1 : -1;
    if (st.direction[i]) score += st.direction[i] as number;
    if (vw[i] !== null) score += x.close > (vw[i] as number) ? 1 : -1;
    const prevScore = v2.length && v2[v2.length - 1].index === i - 1 ? v2[v2.length - 1].score : null;
    if (score >= 5 && prevScore !== null && prevScore < 5) v2.push({ index: i, kind: "buy", label: `BUY ${score}/6`, score });
    else if (score <= -5 && prevScore !== null && prevScore > -5) v2.push({ index: i, kind: "sell", label: `SELL ${Math.abs(score)}/6`, score });
    else v2.push({ index: i, kind: score >= 0 ? "buy" : "sell", label: "", score });
    const volAvg = c.slice(Math.max(0, i - 20), i).reduce((s, y) => s + y.volume, 0) / Math.min(20, i);
    if (volAvg > 0 && x.volume > volAvg * 1.8)
      volumeSignals.push({ index: i, kind: x.close >= x.open ? "buy" : "sell", label: "Volume spike" });
  });
  return {
    v1: v1.slice(-20),
    v2: v2.filter((m2) => m2.label).slice(-20),
    latestScore: v2.length ? v2[v2.length - 1].score : 0,
    volumeSignals: volumeSignals.slice(-16),
  };
}

/* Simplified Lazy Trader: one trend ribbon (EMA34/50 cloud state) + plain
   BUY/SELL/WAIT verdict. Simple mode for beginners. */
export function lazyTrader(c: Candle[]) {
  const closesArr = closes(c);
  const fast = ema(closesArr, 34), slow = ema(closesArr, 50);
  const i = c.length - 1;
  const bullish = fast[i] !== null && slow[i] !== null && (fast[i] as number) > (slow[i] as number) && c[i].close > (fast[i] as number);
  const bearish = fast[i] !== null && slow[i] !== null && (fast[i] as number) < (slow[i] as number) && c[i].close < (fast[i] as number);
  return { fast, slow, verdict: bullish ? "BUY" : bearish ? "SELL" : "WAIT" as const };
}

export type ScanRow = { symbol: string; trend: string; rsi: number | null; changePct: number; breakout: string; score: number };
export function scanCandles(symbol: string, c: Candle[]): ScanRow | null {
  if (c.length < 60) return null;
  const closesArr = closes(c);
  const e21 = ema(closesArr, 21), e50 = ema(closesArr, 50), r = rsi(c);
  const i = c.length - 1;
  const trendUp = e21[i] !== null && e50[i] !== null && (e21[i] as number) > (e50[i] as number);
  const prior = c.slice(i - 20, i);
  const hi = Math.max(...prior.map((y) => y.high)), lo = Math.min(...prior.map((y) => y.low));
  const breakout = c[i].close > hi ? "Breakout ↑" : c[i].close < lo ? "Breakout ↓" : c[i].high > hi || c[i].low < lo ? "Fakeout?" : "—";
  const changePct = ((c[i].close - c[Math.max(0, i - 24)].close) / c[Math.max(0, i - 24)].close) * 100;
  let score = trendUp ? 2 : -2;
  if ((r[i] ?? 50) > 55) score += 1; else if ((r[i] ?? 50) < 45) score -= 1;
  if (breakout.includes("↑")) score += 2; if (breakout.includes("↓")) score -= 2;
  return { symbol, trend: trendUp ? "▲ Up" : "▼ Down", rsi: r[i], changePct, breakout, score };
}

/* Buyers vs sellers sitting: estimated positioning pressure from real
   candles. Each candle's volume is split by close location in its range
   (close near high = buyers absorbed the candle, near low = sellers).
   This is an order-flow approximation, NOT broker account positioning. */
export type SentimentSlice = {
  label: string; candles: number; buyPct: number; sellPct: number;
  buyVolume: number; sellVolume: number; delta: number;
  buyerCandles: number; sellerCandles: number;
};
export function buyerSellerSentiment(
  c: Candle[],
  quote?: { bid?: number; ask?: number; price?: number },
) {
  if (c.length < 5) return null;
  const slice = (label: string, rows: Candle[]): SentimentSlice => {
    let buyVolume = 0, sellVolume = 0, buyerCandles = 0, sellerCandles = 0;
    rows.forEach((x) => {
      const range = x.high - x.low;
      const buyShare = range === 0 ? 0.5 : Math.min(1, Math.max(0, (x.close - x.low) / range));
      const weight = x.volume > 0 ? x.volume : 1;
      buyVolume += weight * buyShare;
      sellVolume += weight * (1 - buyShare);
      if (x.close > x.open) buyerCandles++;
      else if (x.close < x.open) sellerCandles++;
    });
    const total = buyVolume + sellVolume || 1;
    const buyPct = (buyVolume / total) * 100;
    return {
      label, candles: rows.length, buyPct, sellPct: 100 - buyPct,
      buyVolume, sellVolume, delta: buyVolume - sellVolume,
      buyerCandles, sellerCandles,
    };
  };
  const byHour = (from: number, to: number) =>
    c.filter((x) => { const h = new Date(x.time * 1000).getUTCHours(); return h >= from && h < to; });
  const windows = [
    slice("Last 10 candles", c.slice(-10)),
    slice("Last 25 candles", c.slice(-25)),
    slice("Last 50 candles", c.slice(-50)),
    slice("All loaded candles", c),
  ].filter((s) => s.candles > 0);
  const sessions = [
    slice("Asia 00–08 UTC", byHour(0, 8)),
    slice("London 08–13 UTC", byHour(8, 13)),
    slice("New York 13–21 UTC", byHour(13, 21)),
  ].filter((s) => s.candles > 0);
  const overall = windows[windows.length - 1];
  const recent = windows[0];
  const flow = orderFlow(c);
  const liq = liquidity(c).levels;
  const lastClose = c[c.length - 1].close;
  const above = liq.filter((l) => l.price > lastClose).sort((a, b) => a.price - b.price)[0] || null;
  const below = liq.filter((l) => l.price < lastClose).sort((a, b) => b.price - a.price)[0] || null;
  const bid = quote?.bid, ask = quote?.ask;
  const hasQuote = typeof bid === "number" && typeof ask === "number" && ask > bid;
  /* Where the live price sits inside the spread: near ask = buyers lifting
     offers, near bid = sellers hitting bids. Imbalance -100..+100. */
  const quoteImbalance = hasQuote && typeof quote?.price === "number"
    ? Math.min(100, Math.max(-100, (((quote.price - (bid as number)) / ((ask as number) - (bid as number))) - 0.5) * 200))
    : null;
  return {
    overall, recent, windows, sessions,
    pressure: (recent.buyPct - 50) * 2,
    cumulativeDelta: lastValue(flow.cumulative),
    hasVolume: c.some((x) => x.volume > 0),
    liquidityAbove: above, liquidityBelow: below,
    bid: hasQuote ? bid : null, ask: hasQuote ? ask : null,
    spread: hasQuote ? (ask as number) - (bid as number) : null,
    quoteImbalance,
    verdict: recent.buyPct >= 58 ? "Buyers in control"
      : recent.buyPct <= 42 ? "Sellers in control" : "Balanced — no side in control",
  };
}
