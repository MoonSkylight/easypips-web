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
