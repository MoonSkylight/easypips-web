# strategy_c.py
# EasyPips Strategy C
# Smart Money / ICT High RR Scanner
# Version 2 — sequential sweep -> MSS, completed Asian range,
# sweep-wick stop, opposing-liquidity targets.
#
# Why v1 starved (diagnosed 29 Dec 2026, live 17/17 no_setup):
#  1. During 00:00-06:00 UTC the "Asian range" included the current
#     candle, so a sweep of it was mathematically impossible.
#  2. Sweep + rejection + BOS all had to happen on the SAME last
#     (still-forming) candle. Real ICT sequence is sweep first, then
#     market-structure shift a few candles later.
#  3. SL was the 20-candle extreme (zone_low/zone_high), so risk was
#     huge and TP2 = 2R / TP3 = 10R (api) was rarely reachable.
#  4. TP was always exactly 2R, so the RR>=2 check was a tautology
#     and opposing liquidity was never used.
#  5. Confidence was a fixed 88 for every setup.
#
# Backtest (60d, 15m, 10 symbols, Yahoo chart candles, conservative
# SL-first intrabar, TP1 -> breakeven, exit capped at TP2, 24h max):
#   v1: n=872 win 39.6% avg +0.059R total +51.2R maxDD -18.4R TP2 18%
#   v2: n=160 win 28.1% avg +0.303R total +48.4R maxDD  -8.5R TP2 26%
# (win = R>0; TP1-then-breakeven counts 0R, not a win. See
# docs/strategy-c-backtest.md. Past backtest != future performance.)

import os
from datetime import datetime, timezone

import numpy as np
import pandas as pd

MIN_RR = 2.0            # minimum RR to TP2 (opposing liquidity)
ASIAN_SESSION_START = 0
ASIAN_SESSION_END = 6   # exclusive: 00:00-06:00 UTC
TRADE_WINDOW_START = int(os.environ.get("STRATEGY_C_WINDOW_START_UTC", "7"))
TRADE_WINDOW_END = int(os.environ.get("STRATEGY_C_WINDOW_END_UTC", "20"))
SWEEP_LOOKBACK = 8      # candles after sweep for MSS to confirm
MAX_RISK_ATR = 1.5
MIN_RISK_ATR = 0.25
MIN_LIQUIDITY_RR = 1.6  # opposing Asian boundary must offer >= this


def _closed_candles(df):
    """Drop the still-forming last 15m candle so signals confirm on
    closed candles only (v1 judged a partial candle every 5 min)."""
    try:
        last = pd.to_datetime(df.index[-1], utc=True)
        age_min = (datetime.now(timezone.utc) - last.to_pydatetime()).total_seconds() / 60
        if 0 <= age_min < 15 and len(df) > 60:
            return df.iloc[:-1]
    except Exception:
        pass
    return df


def _atr(df, n=14):
    tr = pd.concat([
        df["High"] - df["Low"],
        (df["High"] - df["Close"].shift()).abs(),
        (df["Low"] - df["Close"].shift()).abs(),
    ], axis=1).max(axis=1)
    val = tr.rolling(n).mean().iloc[-1]
    return float(val) if np.isfinite(val) else None


def detect_asian_range(df):
    """Most recent COMPLETED Asian session (00:00-06:00 UTC).

    Before 06:00 UTC today's range is still forming and contains the
    current candle, so use yesterday's completed range instead.
    """
    if len(df) == 0:
        return None
    last_time = df.index[-1]
    asian_all = df[(df.index.hour >= ASIAN_SESSION_START) &
                   (df.index.hour < ASIAN_SESSION_END)]
    if len(asian_all) == 0:
        return None
    days = sorted(set(asian_all.index.date), reverse=True)
    for day in days:
        if day == last_time.date() and last_time.hour < ASIAN_SESSION_END:
            continue  # still forming
        asian = asian_all[asian_all.index.date == day]
        if len(asian) >= 8:
            return {"high": float(asian["High"].max()),
                    "low": float(asian["Low"].min()), "day": str(day)}
    return None


def detect_swings(df, lookback=3):
    swings = []
    for i in range(lookback, len(df) - lookback):
        high, low = df["High"].iloc[i], df["Low"].iloc[i]
        if high == max(df["High"].iloc[i - lookback:i + lookback + 1]):
            swings.append({"type": "HH", "index": i, "price": high})
        if low == min(df["Low"].iloc[i - lookback:i + lookback + 1]):
            swings.append({"type": "LL", "index": i, "price": low})
    return swings


def calculate_rr(entry, sl, tp):
    risk = abs(entry - sl)
    return round(abs(tp - entry) / risk, 2) if risk else 0


def _setup(df, symbol):
    """Returns (setup_or_None, reason)."""
    df = _closed_candles(df)
    if len(df) < 60:
        return None, "insufficient_candle_data"
    now = df.index[-1]
    if not (TRADE_WINDOW_START <= now.hour < TRADE_WINDOW_END):
        return None, (f"outside_trade_window: {now.hour:02d}:00 UTC, "
                      f"Strategy C trades {TRADE_WINDOW_START:02d}-"
                      f"{TRADE_WINDOW_END:02d} UTC (London/New York)")
    asian = detect_asian_range(df)
    if not asian:
        return None, "no_completed_asian_range"
    atr = _atr(df)
    if not atr or atr <= 0:
        return None, "no_atr"
    ah, al = asian["high"], asian["low"]
    i = len(df) - 1
    entry = float(df["Close"].iloc[i])
    reasons = []

    for direction in ("SELL", "BUY"):
        sell = direction == "SELL"
        # 1) Liquidity sweep in the last SWEEP_LOOKBACK candles:
        #    wick beyond Asian boundary, close back inside.
        sweep_pos = None
        for pos in range(i - 1, max(-1, i - 1 - SWEEP_LOOKBACK), -1):
            if sell and df["High"].iloc[pos] > ah and df["Close"].iloc[pos] < ah:
                sweep_pos = pos
                break
            if not sell and df["Low"].iloc[pos] < al and df["Close"].iloc[pos] > al:
                sweep_pos = pos
                break
        if sweep_pos is None:
            reasons.append(f"no {direction.lower()} Asian-range sweep "
                           f"in last {SWEEP_LOOKBACK} candles")
            continue
        # 2) Market structure shift: current closed candle closes
        #    beyond the swing formed since the sweep.
        if sell:
            struct = float(df["Low"].iloc[sweep_pos:i].min())
            mss = entry < struct and entry < ah
        else:
            struct = float(df["High"].iloc[sweep_pos:i].max())
            mss = entry > struct and entry > al
        if not mss:
            reasons.append(f"{direction.lower()} sweep seen, waiting for MSS")
            continue
        # 3) Stop beyond the sweep wick + buffer (tight, high RR),
        #    sanity-bounded by ATR.
        if sell:
            sl = float(df["High"].iloc[sweep_pos]) + 0.10 * atr
            risk = sl - entry
            liquidity_rr = (entry - al) / risk if risk > 0 else 0
        else:
            sl = float(df["Low"].iloc[sweep_pos]) - 0.10 * atr
            risk = entry - sl
            liquidity_rr = (ah - entry) / risk if risk > 0 else 0
        if risk <= 0:
            reasons.append("invalid_risk_distance")
            continue
        if risk > MAX_RISK_ATR * atr:
            reasons.append(f"risk too wide ({risk / atr:.2f} ATR)")
            continue
        if risk < MIN_RISK_ATR * atr:
            reasons.append(f"risk too tight ({risk / atr:.2f} ATR, noise)")
            continue
        # 4) Targets at opposing liquidity; TP2 must offer real RR.
        if liquidity_rr < MIN_LIQUIDITY_RR:
            reasons.append(f"opposing liquidity only {liquidity_rr:.2f}R away")
            continue
        tp2_rr = min(max(liquidity_rr, MIN_RR), 3.5)
        tp3_rr = min(tp2_rr + 1.5, 5.0)
        d = -1 if sell else 1
        # 5) Dynamic score (quality gate is 88): base sweep+MSS, plus
        #    FVG, displacement, London session.
        score = 88
        notes = ["Asian liquidity sweep", "MSS"]
        if i >= 2:
            fvg = (float(df["High"].iloc[i]) < float(df["Low"].iloc[i - 2])) if sell \
                else (float(df["Low"].iloc[i]) > float(df["High"].iloc[i - 2]))
            if fvg:
                score += 3
                notes.append("FVG")
        if abs(entry - float(df["Open"].iloc[i])) > 0.8 * atr:
            score += 3
            notes.append("displacement")
        if 7 <= now.hour < 11:
            score += 2
            notes.append("London killzone")
        score = min(score, 96)
        return {
            "strategy": "Strategy C",
            "symbol": symbol,
            "direction": direction,
            "entry": round(entry, 5),
            "sl": round(sl, 5),
            "tp1": round(entry + d * risk * 1.0, 5),
            "tp2": round(entry + d * risk * tp2_rr, 5),
            "tp3": round(entry + d * risk * tp3_rr, 5),
            "rr": round(tp2_rr, 2),
            "confidence": score,
            "score": score,
            "reason": " + ".join(notes) +
                      f" | Asian range {asian['day']} | TP2 {tp2_rr:.2f}R "
                      "to opposing liquidity",
        }, f"{direction} setup: sweep+MSS, score {score}, TP2 {tp2_rr:.2f}R"
    return None, "no_setup: " + "; ".join(reasons)


def explain_strategy_c_signal(df, symbol="UNKNOWN"):
    try:
        return _setup(df, symbol)
    except Exception as e:  # never crash the scanner
        return None, f"error: {str(e)[:120]}"


def generate_strategy_c_signal(df, symbol="UNKNOWN"):
    setup, _ = explain_strategy_c_signal(df, symbol)
    return setup
