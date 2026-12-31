"""Strategy G — Gold Scalping (XAU/USD + major pairs, 5m).

Built 31 Dec 2026 from gold candle-behaviour research
(docs/gold-scalp-strategy-2026-12-31.md): on 60 days of 5m GC=F,
gold's repeating behaviours are rejection/reclaim, not momentum
follow-through (return autocorrelation ~0; big candles do not
continue). The triggers that repeated with positive expectancy
after a $0.35 spread cost were VWAP reclaim, 12-bar liquidity
sweep + reclaim, pin-bar rejection, VWAP pullback, Bollinger-band
rejection and engulfing — but only inside a quality regime:
07-20 UTC, ADX >= 18, Bollinger bandwidth <= 70th percentile,
directional RSI band, and 5m trend or 1h trend agreement.

Backtest (entry next open, SL-first intrabar, TP1 -> breakeven,
0.6/1.2/2.0R ladder, 1.0 ATR stop, max 2/day, $0.35 spread):
n=92, win 69.6%, +0.208R average, max DD -4.5R; walk-forward
folds 83/65/61/70% win, all positive; last-30% test 71.4% win,
+0.214R. No 90% claim — this is the honest validated level.

v2 (31 Dec 2026, docs/gold-scalp-accuracy-v2-2026-12-31.md):
MACD-histogram aligned+expanding gate, recent (12-bar) fair-value
gap in trade direction (Smart Money), 1.4 ATR stop; volume-profile
value area + delta proxy reported in checklist/diagnostics.
Fresh 60d 5m: GC=F n=61 win 72.1% +0.223R, MGC=F n=60 win
70.0% +0.288R, every walk-forward fold positive on both; 2y
hourly GC=F n=158 win 69.0% +0.309R; 6y daily-scaled logic
supports the MACD + wider-stop core. Shipped v1 on the same
fresh data: 61.5% +0.029R.

Majors extension (31 Dec 2026, docs/gold-scalp-majors-2026-12-31.md):
same triggers/gates on EUR/USD, GBP/USD, AUD/USD, NZD/USD, USD/JPY,
USD/CHF, USD/CAD, but FX 5m ATR is only ~2-3 pips so spread eats
~0.27R/trade at the gold 1.4 ATR stop (gold: ~0.06R) and the gold
minimum-stop rule passed almost nothing. Majors therefore use a
2.2 ATR stop and require risk >= 5x typical spread; gold is
unchanged. Yahoo FX candles carry no volume, so the VWAP trigger
is an EMA21 reclaim there (labelled as such) and the volume-profile
checklist row is omitted. Backtest 60d 5m, entry next open, SL-first,
per-pair spread cost, max 1/day/pair: pooled majors n=197, win
61.9%, +0.151R, all 4 walk-forward folds positive, last-30% test
67% / +0.270R. AUD/USD was negative on small 5m n=9 and NZD/USD
never passed the spread gate in 60d; both stay scanned (the gate
decides) and both were positive on 2y hourly. Honest expectation
~62% win on majors at the 0.6R first target — below gold's ~70%.
"""
import numpy as np
import pandas as pd

TRIGGERS = ("vwap_cross", "sweep12", "pin", "vwap_pullback", "bb_reject", "engulf")
TP_RRS = (0.6, 1.2, 2.0)
RISK_ATR = 1.4  # gold; majors override below

# symbol -> typical spread (price units), stop width, minimum risk.
# Gold keeps its validated 1.4 ATR / $1.20 floor. Majors: 2.2 ATR and
# risk >= 5x spread, otherwise spread cost alone kills expectancy.
SCALP_SYMBOLS = {
    "XAU/USD": {"spread": 0.35, "risk_atr": 1.4, "min_risk": 1.2},
    "EUR/USD": {"spread": 0.00008, "risk_atr": 2.2, "min_risk": 5 * 0.00008},
    "GBP/USD": {"spread": 0.00012, "risk_atr": 2.2, "min_risk": 5 * 0.00012},
    "AUD/USD": {"spread": 0.00010, "risk_atr": 2.2, "min_risk": 5 * 0.00010},
    "NZD/USD": {"spread": 0.00014, "risk_atr": 2.2, "min_risk": 5 * 0.00014},
    "USD/JPY": {"spread": 0.009, "risk_atr": 2.2, "min_risk": 5 * 0.009},
    "USD/CHF": {"spread": 0.00012, "risk_atr": 2.2, "min_risk": 5 * 0.00012},
    "USD/CAD": {"spread": 0.00014, "risk_atr": 2.2, "min_risk": 5 * 0.00014},
}
MAJOR_PAIRS = tuple(sym for sym in SCALP_SYMBOLS if sym != "XAU/USD")


def _features(df):
    d = df.copy()
    c, h, l, o = d["Close"], d["High"], d["Low"], d["Open"]
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()], axis=1).max(axis=1)
    d["atr"] = tr.rolling(14).mean()
    for span in (9, 21, 50):
        d[f"ema{span}"] = c.ewm(span=span, adjust=False).mean()
    delta = c.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    d["rsi"] = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    mid, sd = c.rolling(20).mean(), c.rolling(20).std()
    d["bb_up"], d["bb_lo"] = mid + 2 * sd, mid - 2 * sd
    d["bw_pct"] = (4 * sd / mid).rolling(200).rank(pct=True) * 100
    if "Volume" not in d:
        d["Volume"] = 0
    tp = (h + l + c) / 3
    day = d.index.floor("D")
    vol = pd.to_numeric(d["Volume"], errors="coerce").fillna(0)
    d["vwap"] = (tp * vol).groupby(day).cumsum() / vol.groupby(day).cumsum().replace(0, np.nan)
    d["vwap"] = d["vwap"].fillna(d["ema21"])
    up, dn = h.diff(), -l.diff()
    pdm = np.where((up > dn) & (up > 0), up, 0.0)
    mdm = np.where((dn > up) & (dn > 0), dn, 0.0)
    pdi = 100 * pd.Series(pdm, index=d.index).ewm(alpha=1 / 14, adjust=False).mean() / d["atr"]
    mdi = 100 * pd.Series(mdm, index=d.index).ewm(alpha=1 / 14, adjust=False).mean() / d["atr"]
    d["adx"] = (100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)).ewm(alpha=1 / 14, adjust=False).mean()
    d["body"] = (c - o).abs()
    d["range"] = (h - l).replace(0, np.nan)
    d["uwick"] = h - np.maximum(o, c)
    d["lwick"] = np.minimum(o, c) - l
    d["bull"] = c > o
    d["ph12"] = h.shift(1).rolling(12).max()
    d["pl12"] = l.shift(1).rolling(12).min()
    hourly = c.resample("1h").last().dropna()
    ema = hourly.ewm(span=50, adjust=False).mean()
    d["htf"] = np.sign(hourly - ema).shift(1).reindex(d.index, method="ffill")
    d["trend"] = np.where((d["ema9"] > d["ema21"]) & (c > d["ema21"]), 1,
                          np.where((d["ema9"] < d["ema21"]) & (c < d["ema21"]), -1, 0))
    macd = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
    d["macdh"] = macd - macd.ewm(span=9, adjust=False).mean()
    d["macdh_d"] = d["macdh"].diff()
    d["fvg_up"] = (l > h.shift(2)).rolling(12).max()
    d["fvg_dn"] = (h < l.shift(2)).rolling(12).max()
    d["delta_ratio"] = ((c - l) - (h - c)) / d["range"]
    # Volume-profile value area (rolling 96 bars, 12 bins, 70% volume)
    poc = np.full(len(d), np.nan); vah = np.full(len(d), np.nan); val = np.full(len(d), np.nan)
    tpv = tp.values; volv = vol.values
    # Yahoo FX candles carry no volume: skip the profile loop entirely
    # (it is the hot spot when scanning 7 majors every 60s).
    for i in range(96, len(d)) if volv.sum() > 0 else []:
        seg, segv = tpv[i - 96:i], volv[i - 96:i]
        if not np.isfinite(seg).all() or seg.max() <= seg.min():
            continue
        bins = np.linspace(seg.min(), seg.max(), 13)
        idx = np.clip(np.digitize(seg, bins) - 1, 0, 11)
        w = np.bincount(idx, weights=segv, minlength=12)
        if w.sum() <= 0:
            continue
        poc[i] = (bins[w.argmax()] + bins[w.argmax() + 1]) / 2
        order = np.argsort(-w); keep = order[np.cumsum(w[order]) <= 0.7 * w.sum()]
        if len(keep) == 0:
            keep = order[:1]
        vah[i], val[i] = bins[keep.max() + 1], bins[keep.min()]
    d["poc"], d["vah"], d["val"] = poc, vah, val
    d["in_value"] = ((c <= d["vah"]) & (c >= d["val"])).astype(float)
    return d


def _trigger(d, i):
    """First matching repeating-behaviour trigger at bar i -> (dir, name)."""
    c, h, l, o = d["Close"], d["High"], d["Low"], d["Open"]
    row, prev = d.iloc[i], d.iloc[i - 1]
    checks = [
        ("vwap_cross",
         1 if prev["Close"] <= prev["vwap"] and row["Close"] > row["vwap"] and row["bull"]
         else -1 if prev["Close"] >= prev["vwap"] and row["Close"] < row["vwap"] and not row["bull"] else 0),
        ("sweep12",
         -1 if h.iloc[i] > row["ph12"] and row["Close"] < row["ph12"] and row["uwick"] > row["body"]
         else 1 if l.iloc[i] < row["pl12"] and row["Close"] > row["pl12"] and row["lwick"] > row["body"] else 0),
        ("pin",
         1 if row["lwick"] > 2 * row["body"] and row["lwick"] > 0.5 * row["range"] and row["bull"]
         else -1 if row["uwick"] > 2 * row["body"] and row["uwick"] > 0.5 * row["range"] and not row["bull"] else 0),
        ("vwap_pullback",
         1 if row["trend"] == 1 and l.iloc[i] <= row["vwap"] + 0.15 * row["atr"] and row["Close"] > row["vwap"] and row["bull"]
         else -1 if row["trend"] == -1 and h.iloc[i] >= row["vwap"] - 0.15 * row["atr"] and row["Close"] < row["vwap"] and not row["bull"] else 0),
        ("bb_reject",
         1 if l.iloc[i] < row["bb_lo"] and row["Close"] > row["bb_lo"] and row["bull"]
         else -1 if h.iloc[i] > row["bb_up"] and row["Close"] < row["bb_up"] and not row["bull"] else 0),
        ("engulf",
         1 if row["bull"] and prev["Close"] < prev["Open"] and row["Close"] >= prev["Open"]
              and o.iloc[i] <= prev["Close"] and row["body"] > prev["body"]
         else -1 if not row["bull"] and prev["Close"] > prev["Open"] and row["Close"] <= prev["Open"]
              and o.iloc[i] >= prev["Close"] and row["body"] > prev["body"] else 0),
    ]
    for name, direction in checks:
        if direction:
            return direction, name
    return 0, None


def explain_gold_scalp_signal(df, completed_bars_back=0, symbol="XAU/USD"):
    """Evaluate a completed 5m bar. Returns (setup|None, why).

    completed_bars_back=0 is the last completed bar; 1-2 are catch-up
    for bars a scan/deploy gap would otherwise skip entirely (the
    backtest evaluated every bar). Entry is the latest close (the bar
    after the signal bar, matching the backtest's next-open entry as
    closely as a live scan can); the caller shifts levels to live spot.
    """
    if df is None or len(df) < 260:
        return None, "insufficient_candle_data"
    d = _features(df)
    i = len(d) - 2 - int(completed_bars_back)  # completed bar to judge
    if i < 210:
        return None, "insufficient_candle_data"
    row = d.iloc[i]
    if not np.isfinite(row["atr"]) or row["atr"] <= 0:
        return None, "no_setup: ATR unavailable"
    direction, trigger = _trigger(d, i)
    if not direction:
        return None, "no_setup: no scalp trigger on last completed 5m bar"
    hour = d.index[i].hour
    if not (7 <= hour <= 19):
        return None, f"no_setup: outside 07-20 UTC scalp window ({hour:02d} UTC)"
    if not (direction == row["trend"] or direction == row["htf"]):
        return None, "no_setup: trigger against 5m and 1h trend"
    if not (row["adx"] >= 18):
        return None, f"no_setup: ADX {row['adx']:.1f} below 18 (no trend strength)"
    if not (row["bw_pct"] <= 70):
        return None, f"no_setup: Bollinger bandwidth {row['bw_pct']:.0f}th pct above 70 (volatility stretched)"
    rsi = float(row["rsi"])
    if direction > 0 and not (40 <= rsi <= 72):
        return None, f"no_setup: RSI {rsi:.1f} outside BUY 40-72 band"
    if direction < 0 and not (28 <= rsi <= 60):
        return None, f"no_setup: RSI {rsi:.1f} outside SELL 28-60 band"
    if not (direction * row["macdh"] > 0 and direction * row["macdh_d"] > 0):
        return None, "no_setup: MACD histogram not aligned and expanding"
    if not (row["fvg_up"] > 0 if direction > 0 else row["fvg_dn"] > 0):
        return None, "no_setup: no recent fair-value gap in trade direction (SMC)"
    cfg = SCALP_SYMBOLS.get(symbol, SCALP_SYMBOLS["XAU/USD"])
    entry = float(d["Close"].iloc[-1])
    risk = cfg["risk_atr"] * float(row["atr"])
    if risk < cfg["min_risk"]:
        return None, (f"no_setup: stop {risk:.5g} too tight vs spread "
                      f"(need >= {cfg['min_risk']:.5g})")
    sl = entry - direction * risk
    tps = [entry + direction * risk * rr for rr in TP_RRS]
    score = 92
    has_volume = bool(pd.to_numeric(df.get("Volume", 0), errors="coerce").fillna(0).sum() > 0) \
        if hasattr(df, "get") else False
    trigger_label = trigger.replace("_", " ")
    if not has_volume:
        # Yahoo FX candles have no volume: VWAP fell back to EMA21.
        trigger_label = trigger_label.replace("vwap", "EMA21")
    checklist = [
        {"label": f"{symbol} scalp trigger: {trigger_label}", "passed": True},
        {"label": "07-20 UTC London/New York window", "passed": True},
        {"label": f"ADX {row['adx']:.0f} trend strength", "passed": True},
        {"label": f"RSI {rsi:.0f} in directional band", "passed": True},
        {"label": "Trend agreement (5m or 1h)", "passed": True},
        {"label": "MACD histogram aligned and expanding", "passed": True},
        {"label": "Recent fair-value gap in trade direction (SMC)", "passed": True},
    ]
    if has_volume:
        checklist.append(
            {"label": "Inside volume-profile value area" if row["in_value"] > 0
             else "Outside volume-profile value area",
             "passed": bool(row["in_value"] > 0)})
    return {
        "direction": "BUY" if direction > 0 else "SELL",
        "entry": entry, "sl": sl, "tp1": tps[0], "tp2": tps[1], "tp3": tps[2],
        "confidence": score, "score": score,
        "pattern": f"gold_scalp_{trigger}" if symbol == "XAU/USD" else f"scalp_{trigger}",
        "reason": f"Gold Scalping {symbol} {trigger_label} (5m)",
        "checklist": checklist,
        "diagnostics": {"trigger": trigger, "symbol": symbol,
                        "riskAtr": cfg["risk_atr"], "spreadAssumed": cfg["spread"],
                        "atr": round(float(row["atr"]), 5),
                        "adx": round(float(row["adx"]), 1), "rsi": round(rsi, 1),
                        "bwPct": round(float(row["bw_pct"]), 1), "hourUTC": int(hour),
                        "macdh": round(float(row["macdh"]), 3),
                        "inValueArea": bool(row["in_value"] > 0),
                        "deltaRatio": round(float(row["delta_ratio"]), 2),
                        "barTime": str(d.index[i])},
    }, "setup"
