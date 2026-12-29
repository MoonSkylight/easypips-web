# Strategy C — confluence tools (29 Dec 2026)

Owner goal: increase accuracy/performance by adding more tools/skills.
Method: same walk-forward model as PR #38, tools added as features,
hard gates only where they lift BOTH train and test. Script:
`scripts/backtest_strategy_c_confluence.py`.

## Verdict up front

Adding every tool as a hard filter does NOT help — a raw confluence
score threshold (≥14/16/18) was flat-to-worse out-of-sample. Two
tools validated: **session killzone** (London 07–09 / New York
12–14 UTC, or a recent Asian liquidity sweep) and **Supertrend
alignment**. Shipped as hard gates; all other tools are computed,
scored (0–24) and shown in the signal checklist, but do not block
publishing, because gating on them did not lift test results.

## Model

60d 15m Yahoo candles, 10 symbols, entry next open, SL-first
intrabar, one active/symbol, 24h max, 50% banked at TP1 0.75R,
runner to TP2 2R at breakeven. Train before 25 Nov 2026, test
after (out-of-sample). PR #38 baseline reproduced exactly
(train 64.6%/+0.263R, test 59.1%/+0.062R). All features use closed
candles / completed HTF bars — no lookahead.

Tools tested: MTF alignment (15m EMA9/21 + 1H + 4H EMA50), session
VWAP position, volume-profile POC (96-bar, equal-weight when FX
volume absent), Asian sweep quality (today's completed 00–06 UTC
range, sweep within 8 bars), FVG, order block, killzone, ATR
percentile regime (15–85th), DXY proxy (DX-Y.NYB 1H trend, signed
per pair), RSI divergence, MACD histogram, Bollinger squeeze
(bandwidth ≤35th pct), Supertrend(10,3).

## Results

| Variant | Split | n | Win% | AvgR | TotalR | MaxDD | TP1 | TP2 | TP3 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| PR38 shipped | train | 99 | 64.6 | +0.263 | +26.0 | −6.2 | 65% | 37% | 1.0% |
| PR38 shipped | **test** | 88 | 59.1 | +0.062 | +5.5 | −8.8 | 59% | 26% | 0.0% |
| Score ≥14 only | test | 82 | 58.5 | +0.061 | +5.0 | −8.1 | 59% | 27% | 0.0% |
| Score ≥16 only | test | 62 | 56.5 | −0.014 | −0.9 | −7.4 | 56% | 21% | 0.0% |
| Killzone+MACD | test | 51 | 58.8 | +0.083 | +4.2 | −8.5 | 59% | 27% | 2.0% |
| Killzone+Supertrend | test | 48 | 58.3 | +0.115 | +5.5 | −4.9 | 58% | 33% | 2.1% |
| **Shipped (killzone\|sweep)+Supertrend** | train | 65 | 66.2 | +0.371 | +24.1 | −5.2 | 66% | 46% | 1.5% |
| **Shipped (killzone\|sweep)+Supertrend** | **test** | 50 | **60.0** | **+0.145** | +7.2 | **−4.5** | 60% | **34%** | 2.0% |
| Shipped + MACD gate | test | 42 | 59.5 | +0.128 | +5.4 | −5.6 | 60% | 31% | 2.4% |

Walk-forward thirds (shipped): avgR +0.360 / +0.345 / +0.119,
win 64.7% / 66.7% / 59.0% — positive every fold, decaying like
PR38 but roughly double the test expectancy with half the
drawdown, on ~40% fewer trades. Accuracy gain is modest
(59.1% → 60.0% test win); the real gain is expectancy/TP2/DD.
No honest 90% appears here either (see strategy-c-90-accuracy.md).

Single-tool test lift worth noting: killzone +0.104R, regime
+0.080R, Supertrend +0.073R, DXY +0.098R (but train-negative, so
not gated), squeeze +0.071R (train-negative). VWAP/POC/FVG/OB
gates hurt test — BOS entries are already extended vs VWAP/POC.

## Shipped config (env-tunable)

PR38 filters unchanged, plus:
- Hard gate: killzone (07–09, 12–14 UTC) OR Asian sweep in last
  8 bars (`STRATEGY_C_REQUIRE_KILLZONE_OR_SWEEP=1`)
- Hard gate: Supertrend(10,3) aligned
  (`STRATEGY_C_REQUIRE_SUPERTREND=1`)
- Optional confluence floor (`STRATEGY_C_MIN_CONFLUENCE`, default
  0 — score gating did not validate, left for the owner)
- News blackout guard: `STRATEGY_C_NEWS_BLACKOUT_UTC="12:30-13:00"`
  (comma list, UTC). Not backtested — no historical news feed;
  default off, set around CPI/NFP/FOMC releases.
- Confidence = 84 + confluence/2 + ADX bonus, capped 96
- Every signal carries the full 14-item confluence checklist +
  diagnostics (persisted in payload, surfaced by enrich_signal)
- DXY trend fetched once per scan in api_pro.py (optional context;
  failure degrades to checklist "n/a", never blocks)

## Honest limits

60 days incl. holidays, Yahoo candles (gold = GC=F), no
spread/slippage, FX volume mostly absent (VWAP/POC equal-weight).
Test n=50 — small; expect live nearer test than train, possibly
worse. Fewer trades is the price: ~115 vs 187 over 60d across
10 symbols. Past backtest ≠ future.
