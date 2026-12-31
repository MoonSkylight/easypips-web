# Gold Scalp strategy (Strategy G) — research, 31 Dec 2026

Mahtaab asked for a gold-only scalping strategy with high accuracy,
decided from how gold candles actually behave again and again.

## What gold actually does (60d GC=F, 5m + 15m)

- Return autocorrelation is ~0 (5m lag-1 −0.013, 15m −0.047): gold
  does **not** follow through candle-to-candle. After a big bull
  candle the next 15m return is slightly negative, and vice versa.
  Momentum-chasing scalps are fighting the tape.
- The repeating, positive-expectancy behaviours are
  **rejection/reclaim**: VWAP reclaim cross, 12-bar liquidity sweep
  + reclaim, pin-bar rejection, VWAP pullback rejection,
  Bollinger-band rejection, engulfing — each ~62–66% win raw on 5m
  with a 0.6/1.2/2.0R ladder, TP1→breakeven, $0.35 spread cost.
- Session behaviour: New York (12–17 UTC) has the widest range
  ($6.29/5m bar vs $4.05 London) and the best scalp expectancy;
  Asia is wide but directionless. The validated window is 07–20 UTC.
- Filters that genuinely helped (walk-forward consistent):
  ADX ≥ 18, Bollinger bandwidth ≤ 70th percentile (not
  volatility-stretched), directional RSI band (BUY 40–72 /
  SELL 28–60), and 5m-trend or 1h-trend agreement. Extension-from-
  EMA caps, EMA50-side and volume filters hurt and were rejected.

## Shipped rules (strategy_gold_scalp.py)

- XAU/USD only, 5m, scans first in the engine loop, own allowance
  max 2/day (`GOLD_SCALP_MAX_PER_DAY`), 180-min same-direction
  cooldown, one-active-per-pair unchanged.
- Trigger: first of VWAP cross / sweep12 / pin / VWAP pullback /
  BB rejection / engulfing on the last completed 5m bar.
- Gates: 07–20 UTC, trend agreement, ADX ≥ 18, bandwidth ≤ 70th
  pct, RSI band, stop ≥ $1.20.
- Stop 1.0 ATR, TP ladder 0.6/1.2/2.0R, TP1 protects at breakeven
  (existing ledger rule). Setup Score 92 (not a win probability).

## Backtest (scripts/backtest_gold_scalp.py)

60d GC=F 5m, entry next open, SL-first intrabar, $0.35 spread,
max 2/day: **n=92, win 69.6%, +0.208R avg, +19.2R total,
max DD −4.5R, avg hold ~13 min.** Walk-forward folds
83/65/61/70% win, all positive; last-30% out-of-sample test
71.4% win, +0.214R. Uncapped: n=222, 67.6%, +0.187R.
At $0.60 spread the capped version still holds +0.15R avg.

Honest expectation: ~65–70% win at a 0.6R first target is the
validated level. No 90% exists in this data at a profitable
target; anyone claiming it is hiding the risk:reward.
