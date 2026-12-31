# Gold Scalping extended to major pairs (31 Dec 2026)

Mahtaab: "gold strategy only apply on the gold and major pairs."
Strategy G now scans XAU/USD plus the seven majors — EUR/USD,
GBP/USD, AUD/USD, NZD/USD, USD/JPY, USD/CHF, USD/CAD — on 5m,
07-20 UTC, same rejection/reclaim triggers and quality gates
(ADX >= 18, Bollinger bandwidth <= 70th pct, directional RSI band,
5m/1h trend agreement, MACD aligned+expanding, recent fair-value
gap in trade direction), TP 0.6/1.2/2.0R, TP1 -> breakeven.

## Why majors needed different stop maths

FX 5m ATR is only ~2-3 pips, so at gold's 1.4 ATR stop the spread
alone costs ~0.27R per trade (gold: ~0.06R), and gold's $1.20
minimum-stop rule passed almost nothing (EUR/GBP/AUD/NZD: n=0 in
60d; pooled majors -0.112R). Majors therefore use a **2.2 ATR stop**
and require **risk >= 5x typical spread** (EUR 0.8, GBP 1.2, AUD
1.0, NZD 1.4, USD/JPY 0.9, USD/CHF 1.2, USD/CAD 1.4 pips assumed).
Gold is unchanged (1.4 ATR, $1.20 floor, max 2/day).

Yahoo FX candles carry no volume, so the VWAP trigger is an EMA21
reclaim on majors (labelled EMA21 in the checklist/reason) and the
volume-profile checklist row is omitted there. Entry/SL/TP are
shifted to the live spot tick visitors see, as with gold.

Caps: gold 2/day, each major 1/day, whole scalp desk 6/day
(env `GOLD_SCALP_MAX_PER_DAY`, `SCALP_MAJOR_MAX_PER_SYMBOL_PER_DAY`,
`SCALP_MAX_PER_DAY`). One-active-per-pair and the 180-minute
cooldown still apply, so a scalp setup can supersede a weaker
Strategy A/C call on the same pair (score 92) but never a
TP-protected one.

## Backtest (60d 5m Yahoo, entry next open, SL-first, spread cost)

Shipped config, reproduced by `scripts/backtest_gold_scalp.py`:

- Pooled majors (max 1/day/pair): n=197, win 61.9%, +0.151R avg,
  +29.8R total, max DD -8.7R; walk-forward folds 65%/+0.23,
  59%/+0.01, 59%/+0.13, 64%/+0.24 (all positive); last-30% test
  66.7% / +0.270R.
- EUR/USD n=36, 75.0%, +0.421R. USD/JPY n=52, 69.2%, +0.302R.
  USD/CHF n=51, 62.7%, +0.125R. GBP/USD n=38, 52.6%, -0.007R
  (flat). USD/CAD n=11, 45.5%, -0.172R. AUD/USD n=9, 22.2%,
  -0.586R (small sample, consistently weak on 5m). NZD/USD n=0 —
  no setup passed the spread gate in 60d.
- AUD/NZD/CAD stay scanned: their ATR/spread ratio means the gate
  rarely lets them through, and on 2y hourly the same logic was
  positive on all seven majors (EUR +0.074R n=169, GBP +0.155R
  n=146, AUD +0.060R n=129, NZD +0.112R n=130, USD/JPY +0.308R
  n=126, USD/CHF +0.080R n=140, USD/CAD +0.061R n=100).
- Spread sensitivity (pooled majors, cap 1): 1.5x spread still
  +0.158R (n=117, gate tightens), 2x spread +0.119R (n=69).
- Rejected variants: dropping MACD or FVG (more trades, lower or
  fold-inconsistent expectancy), ADX 22 (worse), 15m timeframe
  (similar pooled +0.147R at 2.2 ATR but weaker test fold; 5m
  keeps one scalp desk), cap 2/day/pair (+0.124R, one negative
  fold — cap 1 was cleaner).

Honest expectation: ~62% win on majors at the 0.6R first target,
below gold's ~70%. No 90% claim. Live flow will be lower than the
backtest's ~3 majors/day because Strategy A/C already occupy pairs
(one-active-per-pair) and protected calls block scalps.
