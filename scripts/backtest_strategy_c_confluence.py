# Strategy C confluence-tools research (29 Dec 2026).
# See docs/strategy-c-confluence-tools.md.
# Same model as PR #38: 60d 15m Yahoo, 10 symbols, entry next open,
# SL-first intrabar, one active/symbol, 24h max, 50% banked at TP1
# (0.75R), runner to TP2 (2R) at breakeven. Train < 25 Nov 2026,
# test >= 25 Nov (out-of-sample). Thresholds chosen on TRAIN only.
# All features use closed candles / completed HTF bars (shifted).
import os, pickle, tempfile
import numpy as np, pandas as pd, requests

SYMS = {"EUR/USD": "EURUSD=X", "GBP/USD": "GBPUSD=X", "AUD/USD": "AUDUSD=X",
        "USD/JPY": "USDJPY=X", "GBP/JPY": "GBPJPY=X", "XAU/USD": "GC=F",
        "BTC/USD": "BTC-USD", "USD/CHF": "USDCHF=X", "NZD/USD": "NZDUSD=X",
        "EUR/JPY": "EURJPY=X"}
CACHE = os.environ.get("EASYPIPS_BT_CACHE") or tempfile.mkdtemp()
CUT = pd.Timestamp("2026-11-25 03:00", tz="UTC")


def fetch(name, sym):
    p = f"{CACHE}/{name.replace('/', '_')}.pkl"
    if os.path.exists(p):
        return pickle.load(open(p, "rb"))
    u = (f"https://query1.finance.yahoo.com/v8/finance/chart/"
         f"{requests.utils.quote(sym, safe='')}?range=60d&interval=15m")
    r = requests.get(u, headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
    r.raise_for_status()
    res = r.json()["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    df = pd.DataFrame(
        {"Open": q["open"], "High": q["high"], "Low": q["low"],
         "Close": q["close"], "Volume": q.get("volume")},
        index=pd.to_datetime(res["timestamp"], unit="s", utc=True)).dropna(
        subset=["Open", "High", "Low", "Close"])
    df["Volume"] = pd.to_numeric(df["Volume"], errors="coerce").fillna(0)
    df = df[~df.index.duplicated(keep="last")].sort_index()
    pickle.dump(df, open(p, "wb"))
    return df


def htf_align(close, rule, span=50):
    """Completed-bar HTF trend: +1 up / -1 down, mapped to 15m index."""
    h = close.resample(rule).last().dropna()
    ema = h.ewm(span=span, adjust=False).mean()
    trend = np.sign(h - ema).shift(1)          # only completed bars
    return trend.reindex(close.index, method="ffill")


def supertrend_dir(df, period=10, mult=3.0):
    c, h, l = df.Close, df.High, df.Low
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()],
                   axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / period, adjust=False).mean()
    hl2 = (h + l) / 2
    upper, lower = hl2 + mult * atr, hl2 - mult * atr
    direction = np.ones(len(df))
    fu, fl = upper.iloc[0], lower.iloc[0]
    cv, uv, lv = c.values, upper.values, lower.values
    for i in range(1, len(df)):
        fu = uv[i] if (uv[i] < fu or cv[i - 1] > fu) else fu
        fl = lv[i] if (lv[i] > fl or cv[i - 1] < fl) else fl
        direction[i] = 1 if cv[i] > fu else (-1 if cv[i] < fl else direction[i - 1])
    return pd.Series(direction, index=df.index)


def poc_series(df, window=96, bins=24):
    """Trailing volume-profile POC (equal weight if no volume)."""
    tp = (df.High + df.Low + df.Close) / 3
    vol = df.Volume.where(df.Volume > 0, 1.0)
    out = np.full(len(df), np.nan)
    tpv, vv = tp.values, vol.values
    for i in range(window, len(df)):
        seg_t, seg_v = tpv[i - window:i], vv[i - window:i]
        hist, edges = np.histogram(seg_t, bins=bins, weights=seg_v)
        k = int(np.argmax(hist))
        out[i] = (edges[k] + edges[k + 1]) / 2
    return pd.Series(out, index=df.index)


def features(name, df, dxy_trend):
    d = df.copy()
    c, h, l, o = d.Close, d.High, d.Low, d.Open
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()],
                   axis=1).max(axis=1)
    d["atr"] = tr.ewm(alpha=1 / 14, adjust=False).mean()
    delta = c.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / 14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, adjust=False).mean()
    d["rsi"] = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    for n in (9, 21, 50):
        d[f"ema{n}"] = c.ewm(span=n, adjust=False).mean()
    up, dn = h.diff(), -l.diff()
    pdm = np.where((up > dn) & (up > 0), up, 0)
    mdm = np.where((dn > up) & (dn > 0), dn, 0)
    pdi = 100 * pd.Series(pdm, index=d.index).ewm(alpha=1 / 14, adjust=False).mean() / d.atr
    mdi = 100 * pd.Series(mdm, index=d.index).ewm(alpha=1 / 14, adjust=False).mean() / d.atr
    d["adx"] = (100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)
                ).ewm(alpha=1 / 14, adjust=False).mean()
    d["htf1h"] = htf_align(c, "1h")
    d["htf4h"] = htf_align(c, "4h")
    # Session VWAP (UTC day), volume or equal weight
    tp = (h + l + c) / 3
    vol = d.Volume.where(d.Volume > 0, 1.0)
    day = d.index.floor("D")
    d["vwap"] = (tp * vol).groupby(day).cumsum() / vol.groupby(day).cumsum()
    d["poc"] = poc_series(d)
    # MACD
    macd = c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
    d["macd_hist"] = macd - macd.ewm(span=9, adjust=False).mean()
    # Bollinger bandwidth percentile (squeeze)
    mid, sd = c.rolling(20).mean(), c.rolling(20).std()
    bw = (4 * sd / mid).replace([np.inf, -np.inf], np.nan)
    d["bw_pct"] = bw.rolling(200).rank(pct=True) * 100
    d["st_dir"] = supertrend_dir(d)
    # ATR percentile regime
    d["atr_pct"] = d.atr.rolling(500, min_periods=100).rank(pct=True) * 100
    # RSI divergence vs 20-bar price extreme (against-trade warning)
    d["rsi_at_hi20"] = d.rsi.where(h == h.rolling(20).max()).ffill()
    d["rsi_at_lo20"] = d.rsi.where(l == l.rolling(20).min()).ffill()
    # DXY proxy trend mapped in
    d["dxy"] = dxy_trend.reindex(d.index, method="ffill") if dxy_trend is not None else np.nan
    return d


# USD sign: +1 if pair rises when USD falls (EUR/USD etc), -1 if rises
# with USD (USD/JPY...), gold/BTC inverse to DXY.
USD_SIGN = {"EUR/USD": -1, "GBP/USD": -1, "AUD/USD": -1, "NZD/USD": -1,
            "USD/JPY": 1, "USD/CHF": 1, "GBP/JPY": 0, "EUR/JPY": 0,
            "XAU/USD": -1, "BTC/USD": -1}


def candidates(name, d):
    hour = d.index.hour.values
    # Today's completed Asian session (00-06 UTC same date) only.
    asian = d[(hour >= 0) & (hour <= 6)]
    ah = asian.High.groupby(asian.index.floor('D')).max().reindex(d.index.floor('D')).values
    al = asian.Low.groupby(asian.index.floor('D')).min().reindex(d.index.floor('D')).values
    ah = pd.Series(ah, index=d.index); al = pd.Series(al, index=d.index)
    prev_hi9 = d.High.shift(1).rolling(9).max()
    prev_lo9 = d.Low.shift(1).rolling(9).min()
    bos_up, bos_dn = d.Close > prev_hi9, d.Close < prev_lo9
    imp_up, imp_dn = d.Close > d.Open.shift(19), d.Close < d.Open.shift(19)
    sweep_dn = (d.Low < al) & (d.Close > al)
    sweep_up = (d.High > ah) & (d.Close < ah)
    fvg_up, fvg_dn = d.Low > d.High.shift(2), d.High < d.Low.shift(2)
    rows = []
    for i in range(220, len(d) - 1):
        if bos_up.iloc[i] and imp_up.iloc[i]:
            dirn, sgn, sl0 = "BUY", 1, d.Low.iloc[i - 4:i + 1].min()
        elif bos_dn.iloc[i] and imp_dn.iloc[i]:
            dirn, sgn, sl0 = "SELL", -1, d.High.iloc[i - 4:i + 1].max()
        else:
            continue
        atr, close = float(d.atr.iloc[i]), float(d.Close.iloc[i])
        entry = float(d.Open.iloc[i + 1])
        sl = float(sl0 - sgn * 0.10 * atr)
        risk = abs(entry - sl)
        if risk <= 0 or (entry - sl) * sgn <= 0:
            continue
        # --- confluence features (all known at candle i close) ---
        ema15 = (d.ema9.iloc[i] > d.ema21.iloc[i]) == (dirn == "BUY")
        mtf = int(ema15) + int(d.htf1h.iloc[i] == sgn) + int(d.htf4h.iloc[i] == sgn)
        vwap_ok = (close > d.vwap.iloc[i]) == (dirn == "BUY")
        poc_ok = pd.notna(d.poc.iloc[i]) and ((close > d.poc.iloc[i]) == (dirn == "BUY"))
        sweep_recent = bool((sweep_dn if dirn == "BUY" else sweep_up).iloc[max(0, i - 8):i + 1].any())
        rng = float(d.High.iloc[i] - d.Low.iloc[i]) or np.nan
        close_loc = ((close - d.Low.iloc[i]) / rng if dirn == "BUY"
                     else (d.High.iloc[i] - close) / rng)
        fvg = bool(fvg_up.iloc[i] if dirn == "BUY" else fvg_dn.iloc[i])
        # order block: last opposite candle in prior 5, price beyond it
        ob = False
        for j in range(i - 1, max(0, i - 6), -1):
            if dirn == "BUY" and d.Close.iloc[j] < d.Open.iloc[j]:
                ob = close > d.High.iloc[j]; break
            if dirn == "SELL" and d.Close.iloc[j] > d.Open.iloc[j]:
                ob = close < d.Low.iloc[j]; break
        killzone = hour[i] in (7, 8, 9, 12, 13, 14)
        atr_pct = float(d.atr_pct.iloc[i]) if pd.notna(d.atr_pct.iloc[i]) else 50.0
        regime_ok = 15 <= atr_pct <= 85
        usd = USD_SIGN.get(name, 0)
        dxy_ok = bool(usd != 0 and pd.notna(d.dxy.iloc[i])
                      and np.sign(d.dxy.iloc[i]) == usd * sgn)
        div_against = bool(
            (dirn == "BUY" and pd.notna(d.rsi_at_hi20.iloc[i])
             and d.High.iloc[i] >= d.High.iloc[i - 19:i + 1].max()
             and d.rsi.iloc[i] < d.rsi_at_hi20.iloc[i] - 3) or
            (dirn == "SELL" and pd.notna(d.rsi_at_lo20.iloc[i])
             and d.Low.iloc[i] <= d.Low.iloc[i - 19:i + 1].min()
             and d.rsi.iloc[i] > d.rsi_at_lo20.iloc[i] + 3))
        macd_ok = (d.macd_hist.iloc[i] > 0) == (dirn == "BUY") and \
            ((d.macd_hist.iloc[i] > d.macd_hist.iloc[i - 1]) == (dirn == "BUY"))
        squeeze = pd.notna(d.bw_pct.iloc[i]) and d.bw_pct.iloc[i] <= 35
        st_ok = d.st_dir.iloc[i] == sgn
        disp = abs(close - float(d.Open.iloc[i])) / atr if atr else 0
        score = (mtf * 2 + int(vwap_ok) * 2 + int(poc_ok) + int(sweep_recent) * 2
                 + int(fvg) * 2 + int(ob) + int(killzone) + int(regime_ok)
                 + int(dxy_ok) + int(macd_ok) * 2 + int(squeeze) + int(st_ok) * 2
                 + int(close_loc >= 0.7) + int(disp >= 0.5) - int(div_against) * 3)
        rows.append(dict(
            sym=name, idx=i + 1, time=d.index[i], dir=dirn, entry=entry, sl=sl,
            risk=risk, hour=int(hour[i]), risk_atr=risk / atr,
            rsi=float(d.rsi.iloc[i]), adx=float(d.adx.iloc[i]),
            htf_align=bool(d.htf1h.iloc[i] == sgn),
            mtf=mtf, vwap_ok=bool(vwap_ok), poc_ok=bool(poc_ok),
            sweep=sweep_recent, fvg=fvg, ob=bool(ob), killzone=bool(killzone),
            regime_ok=bool(regime_ok), atr_pct=atr_pct, dxy_ok=dxy_ok,
            div_against=div_against, macd_ok=bool(macd_ok),
            squeeze=bool(squeeze), st_ok=bool(st_ok), score=int(score),
            close_loc=float(close_loc), disp=float(disp)))
    return rows


def simulate(rows, arr, rrs=(0.75, 2.0, 4.0), max_hold=96):
    trades, busy = [], {}
    for r in rows.itertuples():
        if r.idx <= busy.get(r.sym, -1):
            continue
        o, hi, lo, cl = arr[r.sym]
        i, entry, risk = r.idx, r.entry, r.risk
        sgn = 1 if r.dir == "BUY" else -1
        tps = [entry + sgn * risk * x for x in rrs]
        hit, outcome, exit_i = set(), None, min(len(cl) - 1, i + max_hold)
        for j in range(i, min(len(cl), i + max_hold)):
            stop = entry if 0 in hit else r.sl
            sl_hit = lo[j] <= stop if sgn > 0 else hi[j] >= stop
            if sl_hit and 0 not in hit:
                outcome, exit_i = -1.0, j; break
            for k, tp in enumerate(tps):
                if hi[j] >= tp if sgn > 0 else lo[j] <= tp:
                    hit.add(k)
            if sl_hit and 0 in hit:
                outcome, exit_i = 0.5 * rrs[0], j; break
            if 1 in hit:
                outcome, exit_i = 0.5 * rrs[0] + 0.5 * rrs[1], j; break
        if outcome is None:
            raw = sgn * (cl[exit_i] - entry) / risk
            outcome = 0.5 * rrs[0] + 0.5 * max(raw, 0) if 0 in hit else raw
        trades.append(dict(sym=r.sym, time=r.time, R=float(outcome),
                           tp1=0 in hit, tp2=1 in hit, tp3=2 in hit))
        busy[r.sym] = exit_i
    return trades


def stats(tr, label=""):
    if not tr:
        return dict(label=label, n=0, win=0, avgR=0, totalR=0, dd=0, tp1=0, tp2=0, tp3=0)
    R = np.array([t["R"] for t in tr]); eq = np.cumsum(R)
    return dict(label=label, n=len(R), win=100 * (R > 0).mean(), avgR=R.mean(),
                totalR=R.sum(), dd=(eq - np.maximum.accumulate(eq)).min(),
                tp1=100 * np.mean([t["tp1"] for t in tr]),
                tp2=100 * np.mean([t["tp2"] for t in tr]),
                tp3=100 * np.mean([t["tp3"] for t in tr]))


def show(s):
    print(f"{s['label']:46s} n={s['n']:4d} win={s['win']:5.1f}% avgR={s['avgR']:+.3f} "
          f"tot={s['totalR']:+7.1f} DD={s['dd']:6.1f} TP1={s['tp1']:.0f}% "
          f"TP2={s['tp2']:.0f}% TP3={s['tp3']:.1f}%")


def base_filter(df):
    """PR #38 shipped filters."""
    m = (df.hour.between(7, 16) & df.risk_atr.between(0.5, 2.0)
         & (df.adx >= 15) & df.htf_align
         & (((df.dir == "BUY") & df.rsi.between(50, 75))
            | ((df.dir == "SELL") & df.rsi.between(25, 50))))
    return df[m].sort_values("time")


if __name__ == "__main__":
    dxy = fetch("DXY", "DX-Y.NYB")
    dxy_trend = htf_align(dxy.Close, "1h")
    DATA, ALL = {}, []
    for name, sym in SYMS.items():
        raw = fetch(name, sym)
        d = features(name, raw, dxy_trend)
        DATA[name] = d
        ALL += candidates(name, d)
        print(name, len(raw))
    S = pd.DataFrame(ALL)
    ARR = {k: (v.Open.values, v.High.values, v.Low.values, v.Close.values)
           for k, v in DATA.items()}
    B = base_filter(S)
    print("\n== PR38 baseline ==")
    for lbl, sub in [("TRAIN", B[B.time < CUT]), ("TEST", B[B.time >= CUT]), ("ALL", B)]:
        show(stats(simulate(sub, ARR), f"PR38 {lbl}"))
    print("\n== confluence score thresholds (chosen on TRAIN) ==")
    for thr in range(8, 22, 2):
        for lbl, sub in [("TRAIN", B[(B.time < CUT) & (B.score >= thr)]),
                         ("TEST", B[(B.time >= CUT) & (B.score >= thr)])]:
            show(stats(simulate(sub, ARR), f"score>={thr} {lbl}"))
    print("\n== single-tool lift on TRAIN / TEST (avgR) ==")
    for col in ["vwap_ok", "poc_ok", "sweep", "fvg", "ob", "killzone",
                "regime_ok", "dxy_ok", "macd_ok", "squeeze", "st_ok"]:
        for lbl, sub in [("TRAIN", B[(B.time < CUT) & B[col]]),
                         ("TEST", B[(B.time >= CUT) & B[col]])]:
            show(stats(simulate(sub, ARR), f"+{col} {lbl}"))
    for lbl, sub in [("TRAIN", B[(B.time < CUT) & (B.mtf >= 3)]),
                     ("TEST", B[(B.time >= CUT) & (B.mtf >= 3)]),
                     ("TRAIN", B[(B.time < CUT) & ~B.div_against]),
                     ("TEST", B[(B.time >= CUT) & ~B.div_against])]:
        show(stats(simulate(sub, ARR), f"{'mtf=3' if 'mtf' in str(sub.shape) else ''}{lbl}"))
    print("\n== combos (selected on TRAIN lift) ==")
    combos = {
        'killzone+macd': B.killzone & B.macd_ok,
        'killzone+st': B.killzone & B.st_ok,
        'killzone+macd+st': B.killzone & B.macd_ok & B.st_ok,
        'killzone+regime': B.killzone & B.regime_ok,
        'macd+regime': B.macd_ok & B.regime_ok,
        'killzone+macd+regime': B.killzone & B.macd_ok & B.regime_ok,
        'killzone+dxy': B.killzone & B.dxy_ok,
        'killzone+macd+dxy': B.killzone & B.macd_ok & B.dxy_ok,
        'mtf3+killzone': (B.mtf >= 3) & B.killzone,
        'killzone+score>=14': B.killzone & (B.score >= 14),
        'macd+score>=14': B.macd_ok & (B.score >= 14),
        'sweep_any': B.sweep,
        'killzone_or_sweep': B.killzone | B.sweep,
        '(kz|sweep)+st': (B.killzone | B.sweep) & B.st_ok,
        '(kz|sweep)+st+macd': (B.killzone | B.sweep) & B.st_ok & B.macd_ok,
        '(kz|sweep)+score>=14': (B.killzone | B.sweep) & (B.score >= 14),
    }
    for name, m in combos.items():
        for lbl, sub in [("TRAIN", B[m & (B.time < CUT)]), ("TEST", B[m & (B.time >= CUT)]), ("ALL", B[m])]:
            show(stats(simulate(sub, ARR), f"{name} {lbl}"))
    print("\n== walk-forward thirds, shipped (kz|sweep)+st ==")
    t0, t1 = B.time.min(), B.time.max()
    edges = [t0 + (t1 - t0) * i / 3 for i in range(4)]
    for i in range(3):
        g = B[(B.time >= edges[i]) & (B.time < edges[i + 1]) & (B.killzone | B.sweep) & B.st_ok]
        show(stats(simulate(g, ARR), f"(kz|sweep)+st fold{i+1} {edges[i].date()}..{edges[i+1].date()}"))
    print("\n== walk-forward thirds, score>=14 ==")
    t0, t1 = B.time.min(), B.time.max()
    edges = [t0 + (t1 - t0) * i / 3 for i in range(4)]
    for i in range(3):
        g = B[(B.time >= edges[i]) & (B.time < edges[i + 1]) & (B.score >= 14)]
        show(stats(simulate(g, ARR), f"fold{i+1} {edges[i].date()}..{edges[i+1].date()}"))
    S.to_pickle(f"{CACHE}/candidates_confluence.pkl")
