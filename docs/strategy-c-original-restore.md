# Strategy C — Original Restore (29 Dec 2026)

Owner request: apply the same Strategy C code first submitted; later
changes destroyed the 90% accuracy / 10RR design.

## Source of original
Earliest repo snapshot on disk (`easypips-web/strategy_c.py`, Version 1
Architecture, identical in 5 early working copies) + original
`api_pro.py` Strategy C scanner from same snapshot. No earlier version
found; easypips-engine not present locally.

## Original logic (restored exactly)
- Asian range: all candles hour 0–6 UTC in 7d window, high/low.
- Liquidity sweep + rejection on last candle, BOS vs prior 9 candles,
  supply/demand zone from last 20 candles; QM computed (optional).
- SELL: (sweep-high or bearish BOS) + bearish BOS + supply zone.
  BUY mirrored. Entry = last close, SL = zone extreme (20-candle).
- Confidence fixed 88. MIN_RR 2 (TP in strategy = 2R).
- API ladder as first submitted: **TP1 1R / TP2 2R / TP3 10R**.

## Kept plumbing only
Completed-candle confirmation, real data feed, one-active-per-pair,
quality gate, diagnostics wrapper. v2 sequential sweep→MSS, trade
window, ATR risk bounds, liquidity targets, dynamic score removed.

## Honest backtest — same data, same model
60d 15m Yahoo, 10 symbols, entry next open, SL-first intrabar,
TP1→breakeven, main exit capped TP2, max hold 96 candles, no
spread/slippage. Script: `scripts/backtest_strategy_c_original_vs_v2.py`

| Variant | n | Win% | Avg R | Total R | Max DD | TP1 | TP2 | TP3 touch |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Original (TP3 10R)** | 875 | 39.3% | +0.060 | +52.1 | −17.8R | 41% | 18% | 0.3% |
| v2 (TP3 ≤5R) | 259 | 27.0% | +0.228 | +59.1 | −10.5R | 49% | 25% | 15.4% |

Win = R>0 (TP1-then-BE = 0R, not a win). **90% accuracy does not
appear in this data for either version**; original TP3 10R touched
in 0.3% of trades within 24h because SL (20-candle extreme) is wide.
Original restored per owner instruction regardless; live ledger will
show real results. Past backtest ≠ future performance.
