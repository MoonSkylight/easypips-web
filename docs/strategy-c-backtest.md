# Strategy C diagnosis + backtest (29 Dec 2026)

## Live symptom
`/system-status` engineHealth.strategyC: created 0, rejected 17/17,
all `no_setup: no break of structure; no Asian-range liquidity sweep`
(checked 01:22 UTC, Asian session).

## Root causes in v1
1. **Asian range included the current candle** during 00:00–06:00 UTC,
   so sweeping it was mathematically impossible for 6h/day.
2. **Sweep + rejection + BOS had to align on the same last,
   still-forming candle** (scanned every 5 min on 15m candles).
   The real ICT sequence is sweep first, MSS a few candles later.
3. **SL = 20-candle extreme** (`zone_low/zone_high`): risk huge,
   TP2 = 2R far, and the API overrode TP3 to **10R** — unreachable.
4. **TP always exactly 2R**, so `RR >= MIN_RR` was a tautology;
   opposing liquidity was never targeted.
5. **Fixed confidence 88** for every setup; no FVG/displacement/
   session scoring, so grade-A slot bypass (92) could never trigger.

## v2 fix
- Completed Asian range only; trade window 07:00–20:00 UTC
  (env `STRATEGY_C_WINDOW_START_UTC/END_UTC`).
- Sequential: Asian-range liquidity sweep (wick beyond, close back
  inside) within last 8 closed candles → MSS close beyond the
  post-sweep swing on the current **closed** candle.
- SL beyond sweep wick + 0.10 ATR buffer; risk bounded
  0.25–1.5 ATR (noise / too-wide rejected with reason).
- TP1 = 1R, TP2 = opposing Asian liquidity clamped 2.0–3.5R
  (rejected if liquidity < 1.6R away), TP3 = TP2 + 1.5R (max 5R).
- Dynamic score 88 base + FVG 3 + displacement 3 + London 2 (max 96);
  score ≥ 92 marked premium (may borrow session slot reserve).
- Diagnostics explain every rejection (outside window, waiting for
  MSS, risk too wide/tight, liquidity too close).

## Backtest
60 days of real 15m Yahoo chart candles, 10 symbols
(EUR/USD, GBP/USD, AUD/USD, USD/JPY, GBP/JPY, XAU/USD, BTC/USD,
USD/CHF, NZD/USD, EUR/JPY), entry next candle open, conservative
SL-first intrabar, TP1 hit → breakeven, exit capped at TP2,
24h max hold, one active trade per symbol. Win = R > 0
(TP1-then-breakeven = 0R, not a win). No spread/slippage modelled.

| Variant | Trades | Win % | Avg R | Total R | Max DD | TP1 hit | TP2 hit |
|---|---:|---:|---:|---:|---:|---:|---:|
| v1 (current, TP3=10R) | 872 | 39.6% | +0.059 | +51.2 | −18.4R | 41% | 18% |
| v2 killzones only (07–11, 13–17 UTC) | 102 | 27.5% | +0.269 | +27.5 | −10.0R | 49% | 25% |
| **v2 shipped window (07–20 UTC)** | **160** | **28.1%** | **+0.303** | **+48.4** | **−8.5R** | **53%** | **26%** |

Shipped-detector walk-forward check (5 symbols, same rules):
n=112, avg +0.309R, TP1 53%, TP2 28% — reproduces the prototype.

Per-pair v2 (killzone sample) was mixed: USD/JPY, NZD/USD, EUR/USD,
BTC/USD strong; GBP/USD, USD/CHF, EUR/JPY negative. Sample is small
(≈2 months, holiday period at the end) — treat as directional
evidence for the bug fixes, not a performance promise. Quality gate,
daily cap (5), session slots and 180-min cooldown still apply live,
so live trade count will be far below backtest count.
