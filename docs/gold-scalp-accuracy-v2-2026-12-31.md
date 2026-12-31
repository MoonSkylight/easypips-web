# Gold Scalp accuracy v2 — SMC + volume, 31 Dec 2026

Mahtaab asked to make Gold Scalp more accurate, add Smart Money
Concept + volume trade-behaviour indicators, and backtest the
last 6 years of gold data available.

## Honest starting point

Re-running shipped v1 on fresh 60d GC=F 5m gave **n=91, win
61.5%, +0.029R avg** (folds 77/41/59/68) — weaker and less
stable than the 69.6% reported at ship time on the earlier
rolling window. v2 was chosen for fold consistency across
feeds/timeframes, not the highest single headline number.

## What was tested

~60 variants: trigger subsets, confluence counts, ADX/Bollinger/
RSI bands, MACD, stochastic, CCI, candle body/close-location,
volume ratio, VWAP distance/z, EMA separation, ATR regime,
session windows, TP ladders, stop width 0.7–2.0 ATR, cooldowns;
SMC: BOS/CHoCH structure, recent BOS, fair-value gaps,
displacement, order-block proximity/side, premium/discount;
volume: delta proxy, session CVD slope, absorption, volume-
profile POC distance and 70% value area (rolling 96 bars).
Entry next open, SL-first intrabar, TP1→breakeven, $0.35 spread
($0.60 checked), max 2/day, 4 walk-forward folds + 70/30 split,
on GC=F 5m, MGC=F 5m (feed robustness) and GC=F 60m 2y.

Rejected: confluence≥2, trend+HTF both, ADX≥22, volume-spike
gates, CVD/delta gates, displacement gate, BOS gate alone,
order-block proximity (85% but n≈27–30 and test-negative),
in-value-area as a hard gate (strong on 5m: 78.4%/70.0%, but
weaker on 1h/daily — kept as checklist/diagnostic, not a gate).

## Shipped v2 changes (strategy_gold_scalp.py)

- **MACD histogram aligned and expanding** gate.
- **Recent fair-value gap (12 bars) in trade direction** gate (SMC).
- **Stop 1.0 → 1.4 ATR** (1.0 ATR stops were noise stop-outs;
  wider stop improved win and avgR on every dataset).
- Volume-profile value area + delta ratio in checklist/diagnostics.
- TP ladder unchanged 0.6/1.2/2.0R, max 2/day unchanged.

## Results (scripts/backtest_gold_scalp.py)

| Dataset | n | Win | AvgR | Folds win |
|---|---|---|---|---|
| GC=F 5m 60d | 61 | 72.1% | +0.223 | 73/80/73/62 |
| MGC=F 5m 60d | 60 | 70.0% | +0.288 | 87/60/73/60 |
| GC=F 60m 2y | 158 | 69.0% | +0.309 | 67/59/77/73 |

Every fold positive avgR on all three. Out-of-sample test:
68.4%/+0.131R (GC 5m), 66.7%/+0.396R (MGC), 70.8%/+0.298R (1h).

## Last 6 years

Yahoo only serves 5m gold for 60 days, so 6 years was tested as
daily-scaled logic (same rules on daily bars, hour gate
neutralised, 2020-12-31 → 2026-12-31, 1,510 bars):

- Base logic: n=58, win 72.4%, +0.401R.
- **MACD + 1.4 ATR core: n=35, win 80.0%, +0.582R** — the long
  history supports the MACD/wider-stop core (10y: 72.2%, +0.445R).
- Full v2 incl. FVG gate on daily: n=33, win 78.8% but
  **−0.334R** (one fold −2.60R) — the FVG gate is validated on
  5m/1h only and does not transfer to daily bars. It is shipped
  for the 5m scalper it was validated on, with that caveat.

Honest expectation: ~70% win at a 0.6R first target on 5m.
No 90% claim; live sample will decide.
