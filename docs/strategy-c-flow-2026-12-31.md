# Strategy C no signals — diagnosis & flow fix (31 Dec 2026)

Mahtaab: "but c is not giving any signals". Live check 16:05 Sydney
(05:05 UTC): engine running, Strategy C scanned 17, created 0,
all 17 rejected `outside_trade_window: 05 UTC, window 07-17 UTC`.
Only 2 Strategy C signals in the whole 31-signal ledger (both
29 Dec). Three stacked causes:

1. **Time window**: C only trades 07-17 UTC = 18:00-04:00 Sydney.
   Daytime Sydney it is silent by design.
2. **Starvation**: Strategy A scanned first and spends the shared
   5/day cap + session-slot reserve, and occupies 9 pairs (all
   score 88). A same-direction C setup then needs score >=92 to
   refresh the pair; opposite needs >=88.
3. **Accuracy-v2 tightening**: ADX>=22 + MACD gate (PR #87) cut
   backtest flow n=96 -> 66 per 60d.

Backtest (scripts/backtest_strategy_c_window.py, 60d 15m, spread
cost, train/test): widening the window earlier adds ~nothing —
the killzone-or-sweep gate blocks Asia (0 trades 03-07 UTC).
Window 07-20 UTC: n=68 win 67.6% avg +1.080 (vs 07-17 n=65
67.7% +1.104) — same quality, more flow. ADX20+MACD 07-20:
n=79 win 65.8% avg +1.009, test 61.0% +0.665 — ~20% more
signals for ~2pts win, expectancy preserved. Dropping the
killzone gate in Asia was profitable but lower quality
(57-62% win) — not shipped; accuracy first.

Shipped:
- Strategy C scans **before** Strategy A each engine cycle.
- C gets its own daily allowance (`STRATEGY_C_MAX_PER_DAY`,
  default 3) instead of competing for the shared 5/day cap and
  session reserve. Score >=88, cooldown and one-active-per-pair
  rules unchanged.
- Window 07-17 -> **07-20 UTC** (18:00-07:00 Sydney).
- ADX 22 -> **20**, MACD gate kept.
- Seed refreshed to 31-signal live export; backup
  `signals-export-pre-strategy-c-diagnose.json`.

Honest expectation: C setups are BOS-on-last-closed-candle rare
(~1/day backtest across 11 symbols, clustered London/NY
killzones). At diagnosis time no pair had a valid C setup even
with window/killzone gates removed locally — so no signal was
forced. Next window opens 18:00 Sydney; C now publishes first
when a setup qualifies.
