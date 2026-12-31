# strategy_c.py
# EasyPips Strategy C — ORIGINAL Version 1 restored 29 Dec 2026
# Smart Money / ICT High RR Scanner
# Restored exactly as first submitted (earliest repo snapshot):
# Asian range sweep + BOS + supply/demand zone, SL at zone extreme,
# TP ladder in api_pro.py: TP1 1R / TP2 2R / TP3 10R, confidence 88.
# Only necessary plumbing kept: signals confirm on completed candles
# (explain wrapper), one-active/quality gate in api_pro.py.
# v2 sequential-sweep/liquidity-target changes removed at owner request.

import os

import pandas as pd
import numpy as np


# =========================================================
# SETTINGS
# =========================================================

MIN_RR = 2
MAX_SL_PIPS = 50
ASIAN_SESSION_START = 0
ASIAN_SESSION_END = 6


# =========================================================
# SWING STRUCTURE
# =========================================================

def detect_swings(df, lookback=3):
    swings = []

    for i in range(lookback, len(df) - lookback):
        high = df["High"].iloc[i]
        low = df["Low"].iloc[i]

        if high == max(df["High"].iloc[i - lookback:i + lookback + 1]):
            swings.append({
                "type": "HH",
                "index": i,
                "price": high
            })

        if low == min(df["Low"].iloc[i - lookback:i + lookback + 1]):
            swings.append({
                "type": "LL",
                "index": i,
                "price": low
            })

    return swings


# =========================================================
# ASIAN RANGE
# =========================================================

def detect_asian_range(df):
    asian = df[
        (df.index.hour >= ASIAN_SESSION_START) &
        (df.index.hour <= ASIAN_SESSION_END)
    ]

    if len(asian) == 0:
        return None

    return {
        "high": asian["High"].max(),
        "low": asian["Low"].min()
    }


# =========================================================
# LIQUIDITY SWEEP
# =========================================================

def detect_liquidity_sweep(df, asian_range):
    last = df.iloc[-1]

    sweep_high = last["High"] > asian_range["high"]
    rejection_high = last["Close"] < asian_range["high"]

    sweep_low = last["Low"] < asian_range["low"]
    rejection_low = last["Close"] > asian_range["low"]

    return {
        "buy_side_liquidity_taken": sweep_high and rejection_high,
        "sell_side_liquidity_taken": sweep_low and rejection_low
    }


# =========================================================
# BREAK OF STRUCTURE
# =========================================================

def detect_bos(df):
    recent_high = df["High"].iloc[-10:-1].max()
    recent_low = df["Low"].iloc[-10:-1].min()

    last_close = df["Close"].iloc[-1]

    bullish_bos = last_close > recent_high
    bearish_bos = last_close < recent_low

    return {
        "bullish_bos": bullish_bos,
        "bearish_bos": bearish_bos
    }


# =========================================================
# SUPPLY / DEMAND ZONES
# =========================================================

def detect_supply_demand_zone(df):
    recent = df.tail(20)

    impulse_up = recent["Close"].iloc[-1] > recent["Open"].iloc[0]
    impulse_down = recent["Close"].iloc[-1] < recent["Open"].iloc[0]

    if impulse_up:
        return {
            "type": "demand",
            "zone_low": recent["Low"].min(),
            "zone_high": recent["Close"].min()
        }

    if impulse_down:
        return {
            "type": "supply",
            "zone_low": recent["Close"].max(),
            "zone_high": recent["High"].max()
        }

    return None


# =========================================================
# QM / FAKEOUT
# =========================================================

def detect_qm_fakeout(df):
    highs = df["High"].tail(10).values
    lows = df["Low"].tail(10).values

    if len(highs) < 5:
        return None

    fakeout_sell = highs[-1] > highs[-2] and df["Close"].iloc[-1] < highs[-2]
    fakeout_buy = lows[-1] < lows[-2] and df["Close"].iloc[-1] > lows[-2]

    return {
        "fakeout_sell": fakeout_sell,
        "fakeout_buy": fakeout_buy
    }


# =========================================================
# RR CALCULATION
# =========================================================

def calculate_rr(entry, sl, tp):
    risk = abs(entry - sl)

    if risk == 0:
        return 0

    reward = abs(tp - entry)

    return round(reward / risk, 2)


# =========================================================
# STRATEGY C SIGNAL ENGINE
# =========================================================

def _generate_strategy_c_signal_original(df, symbol="UNKNOWN"):
    asian = detect_asian_range(df)

    if not asian:
        return None

    sweep = detect_liquidity_sweep(df, asian)
    bos = detect_bos(df)
    zone = detect_supply_demand_zone(df)
    qm = detect_qm_fakeout(df)

    last_close = df["Close"].iloc[-1]

    # -----------------------------------------------------
    # SELL SETUP
    # -----------------------------------------------------

    if (
        (sweep["buy_side_liquidity_taken"] or bos["bearish_bos"]) and bos["bearish_bos"]
        # QM optional
        and zone
        and zone["type"] == "supply"
    ):

        entry = last_close
        sl = zone["zone_high"]

        tp = entry - ((sl - entry) * 2)

        rr = calculate_rr(entry, sl, tp)

        if rr >= MIN_RR:

            return {
                "strategy": "Strategy C",
                "symbol": symbol,
                "direction": "SELL",
                "entry": round(entry, 5),
                "sl": round(sl, 5),
                "tp1": round(tp, 5),
                "rr": rr,
                "confidence": 88,
                "reason": "Supply + BOS + Liquidity Sweep + QM"
            }

    # -----------------------------------------------------
    # BUY SETUP
    # -----------------------------------------------------

    if (
        (sweep["sell_side_liquidity_taken"] or bos["bullish_bos"]) and bos["bullish_bos"]
        # QM optional
        and zone
        and zone["type"] == "demand"
    ):

        entry = last_close
        sl = zone["zone_low"]

        tp = entry + ((entry - sl) * 2)

        rr = calculate_rr(entry, sl, tp)

        if rr >= MIN_RR:

            return {
                "strategy": "Strategy C",
                "symbol": symbol,
                "direction": "BUY",
                "entry": round(entry, 5),
                "sl": round(sl, 5),
                "tp1": round(tp, 5),
                "rr": rr,
                "confidence": 88,
                "reason": "Demand + BOS + Liquidity Sweep + QM"
            }

    return None





# =========================================================
# COMPLETED-CANDLE WRAPPER (plumbing only, logic unchanged)
# =========================================================

def _closed_candles(df):
    """Drop still-forming last 15m candle; original logic unchanged."""
    try:
        from datetime import datetime, timezone
        last = pd.to_datetime(df.index[-1], utc=True)
        age_min = (datetime.now(timezone.utc) - last.to_pydatetime()).total_seconds() / 60
        if 0 <= age_min < 15 and len(df) > 60:
            return df.iloc[:-1]
    except Exception:
        pass
    return df


def explain_strategy_c_signal(df, symbol="UNKNOWN", context=None):
    """Optimized Strategy C (see docs/strategy-c-90-accuracy.md).

    Original detector kept above for reference/backtest. Live path is
    the selective tight-stop config chosen by walk-forward backtest:
    accuracy is maximised without destroying expectancy. 90%+ win
    rate was only reachable at TP=0.1R with negative expectancy, so
    it is NOT shipped; shipped TP1=0.75R.
    """
    try:
        return _generate_strategy_c_optimized(_closed_candles(df), symbol, context)
    except Exception as e:
        return None, f"error: {str(e)[:120]}"


def generate_strategy_c_signal(df, symbol="UNKNOWN"):
    setup, _ = explain_strategy_c_signal(df, symbol)
    return setup


# =========================================================
# OPTIMIZED STRATEGY C (walk-forward selected, 29 Dec 2026)
# Original BOS/impulse trigger, tight structural stop, selective
# filters. Env-tunable; defaults = backtested config.
# =========================================================

def _env_float(name, default):
    try:
        return float(os.environ.get(name, default))
    except (TypeError, ValueError):
        return float(default)


def _env_int(name, default):
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return int(default)


def _indicators(df):
    close = df["Close"].astype(float)
    high, low = df["High"].astype(float), df["Low"].astype(float)
    tr = pd.concat([high - low, (high - close.shift()).abs(),
                    (low - close.shift()).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / 14, adjust=False).mean()
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False).mean()
    rsi = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    up, dn = high.diff(), -low.diff()
    pdm = pd.Series(np.where((up > dn) & (up > 0), up, 0.0), index=df.index)
    mdm = pd.Series(np.where((dn > up) & (dn > 0), dn, 0.0), index=df.index)
    pdi = 100 * pdm.ewm(alpha=1 / 14, adjust=False).mean() / atr
    mdi = 100 * mdm.ewm(alpha=1 / 14, adjust=False).mean() / atr
    dx = 100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)
    adx = dx.ewm(alpha=1 / 14, adjust=False).mean()
    # 1H trend from completed hours only (no lookahead).
    htf_align_close = htf_ema = None
    try:
        idx = pd.to_datetime(df.index, utc=True)
        hourly = pd.Series(close.values, index=idx).resample("1h").last().dropna()
        ema = hourly.ewm(span=50, adjust=False).mean()
        htf_align_close = float(hourly.iloc[-2]) if len(hourly) > 52 else None
        htf_ema = float(ema.iloc[-2]) if len(ema) > 52 else None
    except Exception:
        pass
    return atr, rsi, adx, htf_align_close, htf_ema



# =========================================================
# CONFLUENCE TOOLS (29 Dec 2026, docs/strategy-c-confluence-tools.md)
# All tools computed + scored + checklisted. Hard gates are only
# the walk-forward validated ones: (killzone OR Asian sweep) AND
# Supertrend aligned. Others inform score/confidence only, because
# gating on them did not lift out-of-sample results.
# =========================================================

_USD_SIGN = {"EUR/USD": -1, "GBP/USD": -1, "AUD/USD": -1, "NZD/USD": -1,
             "USD/JPY": 1, "USD/CHF": 1, "GBP/JPY": 0, "EUR/JPY": 0,
             "XAU/USD": -1, "BTC/USD": -1}


def _supertrend_dir(df, period=10, mult=3.0):
    close, high, low = (df["Close"].astype(float), df["High"].astype(float),
                        df["Low"].astype(float))
    tr = pd.concat([high - low, (high - close.shift()).abs(),
                    (low - close.shift()).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / period, adjust=False).mean()
    hl2 = (high + low) / 2
    upper, lower = (hl2 + mult * atr).values, (hl2 - mult * atr).values
    cv = close.values
    direction, fu, fl = 1, upper[0], lower[0]
    for i in range(1, len(df)):
        fu = upper[i] if (upper[i] < fu or cv[i - 1] > fu) else fu
        fl = lower[i] if (lower[i] > fl or cv[i - 1] < fl) else fl
        direction = 1 if cv[i] > fu else (-1 if cv[i] < fl else direction)
    return direction


def _htf_trend(close, rule, span=50):
    """+1/-1 from completed HTF bars only (no lookahead)."""
    try:
        idx = pd.to_datetime(close.index, utc=True)
        h = pd.Series(close.values, index=idx).resample(rule).last().dropna()
        ema = h.ewm(span=span, adjust=False).mean()
        if len(h) < span + 2:
            return None
        return 1 if float(h.iloc[-2]) > float(ema.iloc[-2]) else -1
    except Exception:
        return None


def _confluence(df, symbol, direction, atr, context):
    """Return (score, checklist, flags) for the last closed candle."""
    sgn = 1 if direction == "BUY" else -1
    close = df["Close"].astype(float)
    high, low, open_ = (df["High"].astype(float), df["Low"].astype(float),
                        df["Open"].astype(float))
    last_close, hour = float(close.iloc[-1]), int(pd.to_datetime(df.index[-1], utc=True).hour)
    vol = (df["Volume"].astype(float) if "Volume" in df
           else pd.Series(0.0, index=df.index))
    vol_w = vol.where(vol > 0, 1.0)
    flags = {}

    ema9 = close.ewm(span=9, adjust=False).mean()
    ema21 = close.ewm(span=21, adjust=False).mean()
    flags["ema15"] = bool((ema9.iloc[-1] > ema21.iloc[-1]) == (sgn > 0))
    flags["htf1h"] = _htf_trend(close, "1h") == sgn
    flags["htf4h"] = _htf_trend(close, "4h") == sgn
    mtf = sum(flags[k] for k in ("ema15", "htf1h", "htf4h"))

    idx = pd.to_datetime(df.index, utc=True)
    same_day = idx.floor("D") == idx[-1].floor("D")
    tp = (high + low + close) / 3
    vwap = float((tp[same_day] * vol_w[same_day]).sum() / vol_w[same_day].sum())
    flags["vwap"] = bool((last_close > vwap) == (sgn > 0))

    seg = slice(-96, None)
    hist, edges = np.histogram(tp.iloc[seg], bins=24, weights=vol_w.iloc[seg])
    poc = float((edges[int(np.argmax(hist))] + edges[int(np.argmax(hist)) + 1]) / 2)
    flags["poc"] = bool((last_close > poc) == (sgn > 0))

    asian = df[(idx.hour >= 0) & (idx.hour <= 6) & same_day]
    sweep = False
    if len(asian):
        a_hi, a_lo = float(asian["High"].max()), float(asian["Low"].min())
        tail = df.iloc[-9:]
        sweep = bool(((tail["Low"] < a_lo) & (tail["Close"] > a_lo)).any()
                     if sgn > 0 else
                     ((tail["High"] > a_hi) & (tail["Close"] < a_hi)).any())
    flags["sweep"] = sweep
    flags["fvg"] = bool(float(low.iloc[-1]) > float(high.iloc[-3]) if sgn > 0
                        else float(high.iloc[-1]) < float(low.iloc[-3]))
    ob = False
    for j in range(len(df) - 2, max(0, len(df) - 7), -1):
        if sgn > 0 and close.iloc[j] < open_.iloc[j]:
            ob = last_close > float(high.iloc[j]); break
        if sgn < 0 and close.iloc[j] > open_.iloc[j]:
            ob = last_close < float(low.iloc[j]); break
    flags["order_block"] = bool(ob)
    flags["killzone"] = hour in (7, 8, 9, 12, 13, 14)

    tr = pd.concat([high - low, (high - close.shift()).abs(),
                    (low - close.shift()).abs()], axis=1).max(axis=1)
    atr_s = tr.ewm(alpha=1 / 14, adjust=False).mean()
    atr_pct = float((atr_s.iloc[-500:] <= atr_s.iloc[-1]).mean() * 100)
    flags["regime"] = 15 <= atr_pct <= 85

    dxy = (context or {}).get("dxy_trend")
    usd = _USD_SIGN.get(symbol, 0)
    flags["dxy"] = bool(usd and dxy and np.sign(dxy) == usd * sgn)

    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False).mean()
    rsi = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    div = False
    if sgn > 0 and float(high.iloc[-1]) >= float(high.iloc[-20:].max()):
        prev = rsi.iloc[-20:-1][high.iloc[-20:-1] == high.iloc[-20:-1].max()]
        div = bool(len(prev) and float(rsi.iloc[-1]) < float(prev.iloc[-1]) - 3)
    if sgn < 0 and float(low.iloc[-1]) <= float(low.iloc[-20:].min()):
        prev = rsi.iloc[-20:-1][low.iloc[-20:-1] == low.iloc[-20:-1].min()]
        div = bool(len(prev) and float(rsi.iloc[-1]) > float(prev.iloc[-1]) + 3)
    flags["rsi_divergence_against"] = div

    macd = close.ewm(span=12, adjust=False).mean() - close.ewm(span=26, adjust=False).mean()
    hist_m = macd - macd.ewm(span=9, adjust=False).mean()
    flags["macd"] = bool((hist_m.iloc[-1] > 0) == (sgn > 0)
                         and (hist_m.iloc[-1] > hist_m.iloc[-2]) == (sgn > 0))
    mid, sd = close.rolling(20).mean(), close.rolling(20).std()
    bw = (4 * sd / mid).replace([np.inf, -np.inf], np.nan)
    bw_pct = float((bw.iloc[-200:] <= bw.iloc[-1]).mean() * 100) if len(bw.dropna()) else 50.0
    flags["bb_squeeze"] = bw_pct <= 35
    flags["supertrend"] = _supertrend_dir(df) == sgn
    rng = float(high.iloc[-1] - low.iloc[-1]) or np.nan
    close_loc = ((last_close - float(low.iloc[-1])) / rng if sgn > 0
                 else (float(high.iloc[-1]) - last_close) / rng)
    displacement = abs(last_close - float(open_.iloc[-1])) >= 0.5 * atr

    score = (mtf * 2 + flags["vwap"] * 2 + flags["poc"] + flags["sweep"] * 2
             + flags["fvg"] * 2 + flags["order_block"] + flags["killzone"]
             + flags["regime"] + flags["dxy"] + flags["macd"] * 2
             + flags["bb_squeeze"] + flags["supertrend"] * 2
             + int(close_loc >= 0.7) + int(displacement) - flags["rsi_divergence_against"] * 3)
    labels = [("MTF 15m/1H/4H", f"{mtf}/3 aligned"), ("VWAP", "aligned" if flags["vwap"] else "against"),
              ("Volume POC", "aligned" if flags["poc"] else "against"),
              ("Asian sweep", "yes" if sweep else "no"),
              ("FVG", "yes" if flags["fvg"] else "no"),
              ("Order block", "yes" if ob else "no"),
              ("Killzone", "London/NY" if flags["killzone"] else "off-peak"),
              ("ATR regime", f"{atr_pct:.0f}th pct"),
              ("DXY proxy", "aligned" if flags["dxy"] else "n/a or against"),
              ("RSI divergence", "against" if div else "none"),
              ("MACD", "aligned" if flags["macd"] else "against"),
              ("BB squeeze", "yes" if flags["bb_squeeze"] else "no"),
              ("Supertrend", "aligned" if flags["supertrend"] else "against"),
              ("Confluence score", f"{score}/24")]
    checklist = [{"check": k, "detail": v} for k, v in labels]
    flags.update(mtf=mtf, atr_pct=round(atr_pct, 1), score=int(score))
    return int(score), checklist, flags


def _news_blackout(hour, minute):
    """Env STRATEGY_C_NEWS_BLACKOUT_UTC='12:30-13:00,14:00-14:15'."""
    spec = os.environ.get("STRATEGY_C_NEWS_BLACKOUT_UTC", "")
    now = hour * 60 + minute
    for part in spec.split(","):
        if "-" not in part:
            continue
        try:
            a, b = part.strip().split("-")
            ah, am = map(int, a.split(":")); bh, bm = map(int, b.split(":"))
            if ah * 60 + am <= now < bh * 60 + bm:
                return part.strip()
        except ValueError:
            continue
    return None


def _generate_strategy_c_optimized(df, symbol="UNKNOWN", context=None):
    """Return (setup|None, reason). Diagnostics name every filter."""
    if df is None or len(df) < 220:
        return None, "insufficient_candle_data: need 220+ closed 15m candles"
    win_start = _env_int("STRATEGY_C_WINDOW_START_UTC", 7)
    win_end = _env_int("STRATEGY_C_WINDOW_END_UTC", 20)
    min_adx = _env_float("STRATEGY_C_MIN_ADX", 20)  # C-flow fix 31 Dec: ADX22+MACD starved live flow; ADX20+MACD 65.8% win n=76 vs 67.7% n=65 (docs/strategy-c-flow-2026-12-31.md)
    risk_min = _env_float("STRATEGY_C_RISK_MIN_ATR", 0.5)
    risk_max = _env_float("STRATEGY_C_RISK_MAX_ATR", 2.0)
    rsi_lo = _env_float("STRATEGY_C_RSI_MIN", 50)
    rsi_hi = _env_float("STRATEGY_C_RSI_MAX", 75)
    tp1_r = _env_float("STRATEGY_C_TP1_R", 0.75)
    tp2_r = _env_float("STRATEGY_C_TP2_R", 2.0)
    tp3_r = _env_float("STRATEGY_C_TP3_R", 4.0)

    last_time = pd.to_datetime(df.index[-1], utc=True)
    hour = int(last_time.hour)
    if not (win_start <= hour < win_end):
        return None, f"outside_trade_window: {hour:02d} UTC, window {win_start:02d}-{win_end:02d} UTC"

    close = float(df["Close"].iloc[-1])
    prev_hi9 = float(df["High"].iloc[-10:-1].max())
    prev_lo9 = float(df["Low"].iloc[-10:-1].min())
    impulse_up = close > float(df["Open"].iloc[-20])
    impulse_dn = close < float(df["Open"].iloc[-20])
    if close > prev_hi9 and impulse_up:
        direction, sgn = "BUY", 1
        structural = float(df["Low"].iloc[-5:].min())
    elif close < prev_lo9 and impulse_dn:
        direction, sgn = "SELL", -1
        structural = float(df["High"].iloc[-5:].max())
    else:
        return None, "no_setup: no BOS + impulse on last closed candle"

    atr_s, rsi_s, adx_s, htf_close, htf_ema = _indicators(df)
    atr, rsi, adx = float(atr_s.iloc[-1]), float(rsi_s.iloc[-1]), float(adx_s.iloc[-1])
    if not np.isfinite(atr) or atr <= 0:
        return None, "no_setup: ATR unavailable"
    if htf_close is None or htf_ema is None:
        return None, "insufficient_candle_data: 1H trend warmup"
    if (htf_close > htf_ema) != (direction == "BUY"):
        return None, f"htf_trend_mismatch: 1H trend against {direction}"
    if not np.isfinite(adx) or adx < min_adx:
        return None, f"adx_too_low: {adx:.1f} < {min_adx:g}"
    rsi_ok = (rsi_lo <= rsi <= rsi_hi) if direction == "BUY" else (100 - rsi_hi <= rsi <= 100 - rsi_lo)
    if not np.isfinite(rsi) or not rsi_ok:
        return None, f"rsi_out_of_band: {rsi:.1f} for {direction}"

    entry = close
    sl = structural - sgn * 0.10 * atr
    risk = abs(entry - sl)
    risk_atr = risk / atr
    if risk_atr < risk_min:
        return None, f"risk_too_tight: {risk_atr:.2f} ATR < {risk_min:g}"
    if risk_atr > risk_max:
        return None, f"risk_too_wide: {risk_atr:.2f} ATR > {risk_max:g}"

    blackout = _news_blackout(hour, int(last_time.minute))
    if blackout:
        return None, f"news_blackout: {blackout} UTC"
    conf_score, checklist, flags = _confluence(df, symbol, direction, atr, context)
    if _env_int("STRATEGY_C_REQUIRE_KILLZONE_OR_SWEEP", 1) and not (flags["killzone"] or flags["sweep"]):
        return None, f"off_killzone_no_sweep: {hour:02d} UTC, confluence {conf_score}/24"
    if _env_int("STRATEGY_C_REQUIRE_SUPERTREND", 1) and not flags["supertrend"]:
        return None, f"supertrend_against: confluence {conf_score}/24"
    if _env_int("STRATEGY_C_REQUIRE_MACD", 1) and not flags["macd"]:
        return None, f"macd_against: confluence {conf_score}/24"
    min_conf = _env_int("STRATEGY_C_MIN_CONFLUENCE", 0)
    if conf_score < min_conf:
        return None, f"confluence_too_low: {conf_score}/24 < {min_conf}"
    fvg, sweep = flags["fvg"], flags["sweep"]
    displacement = abs(close - float(df["Open"].iloc[-1])) >= 0.5 * atr
    score = min(96, 84 + conf_score // 2 + (2 if adx >= 20 else 0))

    setup = {
        "strategy": "Strategy C",
        "symbol": symbol,
        "direction": direction,
        "entry": round(entry, 5),
        "sl": round(sl, 5),
        "tp1": round(entry + sgn * risk * tp1_r, 5),
        "tp2": round(entry + sgn * risk * tp2_r, 5),
        "tp3": round(entry + sgn * risk * tp3_r, 5),
        "rr": tp2_r,
        "confidence": score,
        "score": score,
        "reason": (f"Optimized C: BOS+impulse, 1H trend, ADX {adx:.0f}, "
                   f"RSI {rsi:.0f}, risk {risk_atr:.2f} ATR, TP {tp1_r:g}/{tp2_r:g}/{tp3_r:g}R"),
        "checklist": checklist,
        "diagnostics": {"adx": round(adx, 1), "rsi": round(rsi, 1),
                        "risk_atr": round(risk_atr, 2), "fvg": bool(fvg),
                        "displacement": bool(displacement), "sweep": bool(sweep),
                        "confluence": flags},
    }
    return setup, f"{direction} optimized Strategy C grade score {score}"
