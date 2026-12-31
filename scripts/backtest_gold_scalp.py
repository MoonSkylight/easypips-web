"""Backtest Strategy G (Gold Scalp) on 60d GC=F 5m.

Entry next open, SL-first intrabar, TP1 -> breakeven, 0.6/1.2/2.0R,
1.4 ATR stop, MACD + FVG gates (v2), $0.35 spread cost, max 2/day. See
docs/gold-scalp-strategy-2026-12-31.md for the research.
Run: python3 scripts/backtest_gold_scalp.py
"""
import os
import sys

import numpy as np
import pandas as pd
import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from strategy_gold_scalp import _features, _trigger, TP_RRS, RISK_ATR, SCALP_SYMBOLS  # noqa: E402


def fetch(symbol="GC=F", interval="5m", rng="60d"):
    import urllib.parse
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
           f"{urllib.parse.quote(symbol, safe='')}?range={rng}&interval={interval}")
    r = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
    r.raise_for_status()
    res = r.json()["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    df = pd.DataFrame(
        {"Open": q["open"], "High": q["high"], "Low": q["low"],
         "Close": q["close"], "Volume": q.get("volume")},
        index=pd.to_datetime(res["timestamp"], unit="s", utc=True),
    ).dropna(subset=["Open", "High", "Low", "Close"])
    df["Volume"] = pd.to_numeric(df["Volume"], errors="coerce").fillna(0)
    return df[~df.index.duplicated(keep="last")].sort_index()


def signals(d):
    out = []
    for i in range(260, len(d) - 1):
        row = d.iloc[i]
        direction, _name = _trigger(d, i)
        if not direction:
            continue
        if not (7 <= d.index[i].hour <= 19):
            continue
        if not (direction == row["trend"] or direction == row["htf"]):
            continue
        if not row["adx"] >= 18 or not row["bw_pct"] <= 70:
            continue
        rsi = row["rsi"]
        if direction > 0 and not (40 <= rsi <= 72):
            continue
        if direction < 0 and not (28 <= rsi <= 60):
            continue
        if not (direction * row["macdh"] > 0 and direction * row["macdh_d"] > 0):
            continue
        if not (row["fvg_up"] > 0 if direction > 0 else row["fvg_dn"] > 0):
            continue
        out.append((i, direction))
    return out


def simulate(d, sigs, per_day=2, spread=0.35, max_hold=24, risk_atr=RISK_ATR, min_risk=1.2):
    o, h, l, c = d.Open.values, d.High.values, d.Low.values, d.Close.values
    atr = d.atr.values
    trades, busy, seen = [], -1, {}
    for i, sgn in sigs:
        if i <= busy:
            continue
        day = d.index[i].floor("D")
        if seen.get(day, 0) >= per_day:
            continue
        entry, risk = float(o[i + 1]), risk_atr * float(atr[i])
        if risk < min_risk:
            continue
        sl = entry - sgn * risk
        tps = [entry + sgn * risk * rr for rr in TP_RRS]
        hit, outcome, exit_i = set(), None, min(len(c) - 1, i + max_hold)
        for j in range(i + 1, min(len(c), i + 1 + max_hold)):
            if (l[j] <= sl if sgn > 0 else h[j] >= sl) and not hit:
                outcome, exit_i = -1.0, j
                break
            for k, tp in enumerate(tps):
                if h[j] >= tp if sgn > 0 else l[j] <= tp:
                    hit.add(k)
            if len(hit) == len(tps):
                outcome, exit_i = TP_RRS[-1], j
                break
            if hit and (l[j] <= entry if sgn > 0 else h[j] >= entry):
                outcome, exit_i = TP_RRS[max(hit)], j
                break
        if outcome is None:
            outcome = sgn * (c[exit_i] - entry) / risk
        trades.append((d.index[i], outcome - spread / risk))
        seen[day] = seen.get(day, 0) + 1
        busy = exit_i + 6
    return trades


def report(trades, label):
    if not trades:
        print(f"{label}: n=0 (no setup passed the gates)")
        return
    r = np.array([t[1] for t in trades])
    eq = np.cumsum(r)
    dd = float((eq - np.maximum.accumulate(eq)).min())
    print(f"{label}: n={len(r)} win={100 * (r > 0).mean():.1f}% "
          f"avgR={r.mean():+.3f} tot={r.sum():+.1f}R maxDD={dd:.1f}R")
    q = len(r) // 4
    print("  folds:", " | ".join(
        f"F{k + 1} {100 * (r[k * q:(k + 1) * q if k < 3 else len(r)] > 0).mean():.0f}% "
        f"{r[k * q:(k + 1) * q if k < 3 else len(r)].mean():+.2f}R" for k in range(4)))
    cut = int(len(r) * 0.7)
    print(f"  train win={100 * (r[:cut] > 0).mean():.1f}% {r[:cut].mean():+.3f}R | "
          f"test win={100 * (r[cut:] > 0).mean():.1f}% {r[cut:].mean():+.3f}R")


if __name__ == "__main__":
    for symbol, interval, rng in [("GC=F", "5m", "60d"), ("MGC=F", "5m", "60d"),
                                  ("GC=F", "60m", "730d")]:
        d = _features(fetch(symbol, interval, rng))
        sigs = signals(d)
        print(f"{symbol} {interval} {rng} bars={len(d)} gated signals={len(sigs)}")
        report(simulate(d, sigs, per_day=2), f"Gold Scalp v2 {symbol} {interval} cap2")
    # Majors extension (31 Dec 2026): same gates, 2.2 ATR stop,
    # risk >= 5x spread, max 1/day/pair, per-pair spread cost.
    yahoo = {"EUR/USD": "EURUSD=X", "GBP/USD": "GBPUSD=X", "AUD/USD": "AUDUSD=X",
             "NZD/USD": "NZDUSD=X", "USD/JPY": "USDJPY=X", "USD/CHF": "USDCHF=X",
             "USD/CAD": "USDCAD=X"}
    pooled = []
    for sym, y in yahoo.items():
        cfg = SCALP_SYMBOLS[sym]
        d = _features(fetch(y, "5m", "60d"))
        trades = simulate(d, signals(d), per_day=1, spread=cfg["spread"],
                          risk_atr=cfg["risk_atr"], min_risk=cfg["min_risk"])
        pooled += trades
        report(trades, f"Gold Scalping majors {sym} 5m cap1")
    report(sorted(pooled), "Gold Scalping majors POOLED 5m cap1/pair")
    # 6-year daily-scaled logic (5m history only exists for 60d on Yahoo;
    # hour gate neutralised by shifting daily bars to 12:00 UTC)
    raw = fetch("GC=F", "1d", "6y")
    raw.index = raw.index + pd.Timedelta(hours=12)
    d = _features(raw)
    sigs = signals(d)
    print(f"GC=F 1d 6y bars={len(d)} gated signals={len(sigs)} (daily-scaled proxy)")
    report(simulate(d, sigs, per_day=99), "Gold Scalp v2 daily 6y proxy")
