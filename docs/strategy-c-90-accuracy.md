# Strategy C — 90% accuracy attempt, honest result (29 Dec 2026)

Owner goal: fix Strategy C to 90%+ accuracy. Method: walk-forward
backtest optimization, not curve-fitting a headline number.

## Verdict up front

**90%+ accuracy with positive expectancy was NOT found** on 60 days of
real 15m data (10 symbols), out-of-sample, with meaningful sample size.

90% only appears when TP is shrunk to **0.1R** (win one-tenth of what
you risk): win 89.7%, avgR **−0.013** — i.e. it loses money slowly,
before spread/slippage, which make it worse. That is arithmetic, not
an edge: a random walk hits +0.1R before −1R about 91% of the time
and still breaks even at best. Shipping that and calling it "90%
accuracy" would be dishonest and unprofitable, so it is not shipped.

What IS shipped: the best expectancy/accuracy balance found, roughly
**doubling TP1 accuracy vs the original** (40% → 62%) with positive
out-of-sample expectancy.

## Model

60d 15m Yahoo candles, 10 symbols (EUR/USD, GBP/USD, AUD/USD, USD/JPY,
GBP/JPY, XAU/USD, BTC/USD, USD/CHF, NZD/USD, EUR/JPY). Entry next
candle open, SL-first intrabar (conservative), one active per symbol,
24h max hold, **50% banked at TP1, runner 50% to TP2 with breakeven
stop**. Win = R > 0. No spread/slippage (cost sensitivity below).
Train = before 25 Nov 2026, test = after (out-of-sample). Config
selected on train, reported on test. Script:
`scripts/backtest_strategy_c_90.py`.

## Why the original cannot reach high accuracy

Original trigger = BOS + 20-bar impulse, SL = 20-candle extreme
(very wide), TP1 = 1R. TP1 hit 40%, test avgR −0.055.

| Variant | Split | n | Win% | AvgR | TotalR | MaxDD | TP1 | TP2 | TP3 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Original 1/2/10R | train | 513 | 51.3 | +0.037 | +19.2 | −28.2 | 43% | 16% | 0.2% |
| Original 1/2/10R | **test** | 412 | 46.8 | **−0.055** | −22.5 | −41.4 | 39% | 14% | 0.0% |
| Sweep→MSS reversal | test | 84 | 47.6 | −0.006 | −0.5 | −15.2 | 43% | 26% | 0.0% |
| **Shipped optimized 0.75/2/4R** | train | 99 | 64.6 | +0.263 | +26.0 | −6.2 | 65% | 37% | 1.0% |
| **Shipped optimized 0.75/2/4R** | **test** | 88 | 59.1 | **+0.062** | +5.5 | −8.8 | 59% | 26% | 0.0% |
| Shipped filters, 1/2/4R ladder | test | 87 | 56.3 | +0.132 | +11.5 | −7.0 | 56% | 30% | 0.0% |
| Shipped filters, 0.5/2/4R ladder | test | 91 | 68.1 | +0.016 | +1.5 | −5.8 | 68% | 18% | 0.0% |

Walk-forward thirds (shipped 0.75/2/4R config, 1/2/4R shown for
expectancy): avgR +0.31 / +0.24 / +0.12 across folds — positive in
every fold, decaying, no fold anywhere near 90%.

## The 90% tradeoff table (shipped filters, TP-only exit)

| TP | n (all) | Win% | AvgR |
|---:|---:|---:|---:|
| 0.10R | 234 | **89.7** | **−0.013** |
| 0.15R | 233 | 85.8 | −0.013 |
| 0.20R | 231 | 83.5 | +0.003 |
| 0.25R | 229 | 81.2 | +0.015 |
| 0.33R | 228 | 74.6 | −0.008 |
| 0.50R | 218 | 66.5 | −0.002 |
| 0.75R | 202 | 60.4 | +0.057 |
| 1.00R | 196 | 56.6 | +0.133 |

Accuracy is bought by shrinking reward. Breakeven win rate at TP=xR
is 1/(1+x): 90.9% at 0.1R, 80% at 0.25R, 57% at 0.75R. Only the
larger TPs clear their breakeven by a real margin.

## Shipped config (env-tunable)

Original BOS + impulse trigger, then ALL of:
- Trade window 07:00–17:00 UTC (`STRATEGY_C_WINDOW_START_UTC/END_UTC`)
- 1H trend alignment (completed-hour EMA50)
- ADX(14) ≥ 15 (`STRATEGY_C_MIN_ADX`)
- RSI(14) 50–75 for BUY, 25–50 for SELL (`STRATEGY_C_RSI_MIN/MAX`)
- Tight structural SL: 5-bar opposite extreme + 0.10 ATR buffer
  (was 20-candle extreme), risk bounded 0.5–2.0 ATR
  (`STRATEGY_C_RISK_MIN_ATR/MAX_ATR`)
- Ladder TP1 0.75R / TP2 2R / TP3 4R
  (`STRATEGY_C_TP1_R/TP2_R/TP3_R`); original 10R TP3 touched ~0%
- Score 88 + FVG 3 + displacement 2 + ADX≥20 2 + sweep 1 (max 96),
  so grade-A (≥92) can borrow session slots
- Diagnostics name every rejection (window / HTF / ADX / RSI / risk)
- Scanner fetches 30d candles for indicator warmup (was 7d)

Per-pair (all, 1/2/4R): XAU/USD strongest (n=14, win 78.6%,
avgR +0.68), EUR/USD +0.58; GBP/USD and BTC/USD negative in sample —
kept (small n, removing them would be pair-selection overfitting).
Cost sensitivity: −0.05R/trade still leaves avgR +0.17 (1/2/4R, all).

## Honest limits

60 days, holiday period at the end, Yahoo candles (gold = GC=F
futures), no spread/slippage/news filter. Test avgR (+0.06 to +0.13
depending on ladder) is far below train — expect live results nearer
test, possibly worse. If the owner's original 90% test used specific
pairs/timeframe/settings, supply them and they will be reproduced
exactly; on this data no honest 90% exists. Past backtest ≠ future.
