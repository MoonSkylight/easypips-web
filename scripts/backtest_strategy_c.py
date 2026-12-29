# Backtest Strategy C v1 vs v2 prototype. Run: python3 scripts/backtest_strategy_c.py
# NOTE: v1 detector was removed in v2; this script's current-detector import
# refers to the pre-v2 _generate_strategy_c_signal. See docs/strategy-c-backtest.md
import requests, pandas as pd, numpy as np, sys, json
sys.path.insert(0, '/home/hatch/workspace/easypips/easypips-signals')
from strategy_c import _generate_strategy_c_signal

SYMS = {"EUR/USD":"EURUSD=X","GBP/USD":"GBPUSD=X","AUD/USD":"AUDUSD=X","USD/JPY":"USDJPY=X","GBP/JPY":"GBPJPY=X","XAU/USD":"GC=F","BTC/USD":"BTC-USD","USD/CHF":"USDCHF=X","NZD/USD":"NZDUSD=X","EUR/JPY":"EURJPY=X"}

def fetch(sym, rng="60d"):
    u=f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym,safe='')}?range={rng}&interval=15m"
    r=requests.get(u,headers={"User-Agent":"Mozilla/5.0"},timeout=30); r.raise_for_status()
    res=r.json()["chart"]["result"][0]; q=res["indicators"]["quote"][0]
    df=pd.DataFrame({"Open":q["open"],"High":q["high"],"Low":q["low"],"Close":q["close"]},index=pd.to_datetime(res["timestamp"],unit="s",utc=True)).dropna()
    return df[~df.index.duplicated(keep="last")].sort_index()

def atr(df,n=14):
    tr=pd.concat([df.High-df.Low,(df.High-df.Close.shift()).abs(),(df.Low-df.Close.shift()).abs()],axis=1).max(axis=1)
    return tr.rolling(n).mean()

def simulate(df, signals):
    """signals: list of dict idx(entry candle index = next open), dir, sl, tp1,tp2,tp3. Conservative SL-first. Max hold 96."""
    trades=[]; busy_until=-1
    for s in signals:
        i=s["idx"]
        if i<=busy_until or i>=len(df)-1: continue
        entry=float(df.Open.iloc[i]); risk=abs(entry-s["sl"])
        if risk<=0: continue
        # re-anchor TPs in R from actual entry
        d=1 if s["dir"]=="BUY" else -1
        tps=[entry+d*risk*r for r in s["rrs"]]
        outcome=None; exit_i=None; hit=[]
        for j in range(i, min(len(df), i+96)):
            hi,lo=float(df.High.iloc[j]),float(df.Low.iloc[j])
            sl_hit = lo<=s["sl"] if d>0 else hi>=s["sl"]
            for k,tp in enumerate(tps):
                if (hi>=tp if d>0 else lo<=tp) and k not in hit: hit.append(k)
            if sl_hit:
                # if TP1 hit in an earlier candle, protected: exit BE..+ ; same candle conservative -1 unless tp earlier
                outcome = (0.0 if hit and j>i else -1.0)
                # protected model: if tp1 hit before, stop moved to BE => 0 min, but we credit highest TP touched before SL candle? use tp1 rr as secured proxy separately
                exit_i=j; break
            if 1 in hit:
                outcome=s["rrs"][1]; exit_i=j; break
        if outcome is None:
            exit_i=min(len(df)-1,i+96); outcome=d*(float(df.Close.iloc[exit_i])-entry)/risk
            if hit: outcome=max(outcome,0.0)
        # R to TP2-or-SL model (main): cap outcome at tp2 rr if tp2 hit
        trades.append({**s,"entry":entry,"risk":risk,"R":float(outcome),"hit":hit,"exit_idx":exit_i,"time":str(df.index[i])})
        busy_until=exit_i
    return trades

def stats(trades,label):
    if not trades: print(label,"no trades"); return
    R=np.array([t["R"] for t in trades]); wins=(R>0).sum(); losses=(R<0).sum()
    eq=np.cumsum(R); dd=(eq-np.maximum.accumulate(eq)).min()
    print(f"{label}: n={len(R)} win%={100*wins/len(R):.1f} avgR={R.mean():.3f} totalR={R.sum():.2f} maxDD={dd:.2f}R TP1hit={np.mean([0 in t['hit'] for t in trades])*100:.0f}% TP2hit={np.mean([1 in t['hit'] for t in trades])*100:.0f}%")
    return R

# ---------- fixed v2 detector (prototype) ----------
def fixed_signal(df, i, session_filter=True):
    """df up to i inclusive (closed). Returns signal for entry at i+1 open or None."""
    t=df.index[i]
    if session_filter==1 and not (7<=t.hour<11 or 13<=t.hour<17): return None
    if session_filter==2 and not (7<=t.hour<20): return None
    ah,al=ASIAN.get(t.date(),(None,None))
    if ah is None: return None
    a=float(ATR.iloc[i])
    if not np.isfinite(a) or a<=0: return None
    win=df.iloc[max(0,i-11):i+1]  # last 12 candles = 3h for sweep->MSS sequence
    # SELL: sweep above ah with close back below, then MSS close below lowest low between sweep and now (excl current)
    for direction in ("SELL","BUY"):
        if direction=="SELL":
            sweeps=[k for k in range(len(win)) if win.High.iloc[k]>ah and win.Close.iloc[k]<ah]
            if not sweeps: continue
            k=sweeps[-1]; sweep_pos=i-(len(win)-1-k)
            if i-sweep_pos>8 or i==sweep_pos: continue
            struct=float(df.Low.iloc[sweep_pos:i].min())
            if not float(df.Close.iloc[i])<struct: continue
            if float(df.Close.iloc[i])>=ah: continue
            sl=float(df.High.iloc[sweep_pos])+0.10*a
            entry=float(df.Close.iloc[i]); risk=sl-entry
            if risk<=0 or risk>1.5*a or risk<0.25*a: continue
            # opposing liquidity = asian low; TP2 must be >=2R to it or use 2.5R cap
            liq_rr=(entry-al)/risk
            tp2rr=min(max(liq_rr,2.0),3.5) if liq_rr>=1.6 else None
            if tp2rr is None: continue
            score=88
            # FVG bearish in last 3
            if i>=2 and float(df.High.iloc[i])<float(df.Low.iloc[i-2]): score+=3
            if abs(float(df.Close.iloc[i]-df.Open.iloc[i]))>0.8*a: score+=3
            if 7<=t.hour<11: score+=2
            return {"idx":i+1,"dir":direction,"sl":sl,"rrs":[1.0,round(tp2rr,2),round(min(tp2rr+1.5,5.0),2)],"score":min(score,96),"sym_time":str(t)}
        else:
            sweeps=[k for k in range(len(win)) if win.Low.iloc[k]<al and win.Close.iloc[k]>al]
            if not sweeps: continue
            k=sweeps[-1]; sweep_pos=i-(len(win)-1-k)
            if i-sweep_pos>8 or i==sweep_pos: continue
            struct=float(df.High.iloc[sweep_pos:i].max())
            if not float(df.Close.iloc[i])>struct: continue
            if float(df.Close.iloc[i])<=al: continue
            sl=float(df.Low.iloc[sweep_pos])-0.10*a
            entry=float(df.Close.iloc[i]); risk=entry-sl
            if risk<=0 or risk>1.5*a or risk<0.25*a: continue
            liq_rr=(ah-entry)/risk
            tp2rr=min(max(liq_rr,2.0),3.5) if liq_rr>=1.6 else None
            if tp2rr is None: continue
            score=88
            if i>=2 and float(df.Low.iloc[i])>float(df.High.iloc[i-2]): score+=3
            if abs(float(df.Close.iloc[i]-df.Open.iloc[i]))>0.8*a: score+=3
            if 7<=t.hour<11: score+=2
            return {"idx":i+1,"dir":direction,"sl":sl,"rrs":[1.0,round(tp2rr,2),round(min(tp2rr+1.5,5.0),2)],"score":min(score,96),"sym_time":str(t)}
    return None

all_cur=[]; all_fix=[]; all_fix_ns=[]
for name,sym in SYMS.items():
    try: df=fetch(sym)
    except Exception as e: print(name,"fetch fail",e); continue
    print(name,len(df),df.index[0],"->",df.index[-1])
    cur=[]; fix=[]; fix_ns=[]; last_fix_day=None
    ASIAN={}
    for d,g in df.groupby(df.index.date):
        a=g[(g.index.hour>=0)&(g.index.hour<6)]
        if len(a)>=8: ASIAN[d]=(float(a.High.max()),float(a.Low.min()))
    globals()["ASIAN"]=ASIAN
    ATR=atr(df)
    globals()["ATR"]=ATR
    for i in range(120,len(df)-1):
        sub=df.iloc[max(0,i-199):i+1]
        s=_generate_strategy_c_signal(sub,name)
        if s:
            risk=abs(s["entry"]-s["sl"])
            cur.append({"idx":i+1,"dir":s["direction"],"sl":s["sl"],"rrs":[1.0,2.0,10.0],"sym":name})
        f=fixed_signal(df,i,1)
        if f: f["sym"]=name; fix.append(f)
        f2=fixed_signal(df,i,2)
        if f2: f2["sym"]=name; fix_ns.append(f2)
    tc=simulate(df,cur); tf=simulate(df,fix); tn=simulate(df,fix_ns)
    stats(tc,f"  current {name}"); stats(tf,f"  fixed   {name}")
    all_cur+=tc; all_fix+=tf; all_fix_ns+=tn
print("\n=== TOTAL 60d 15m ===")
stats(all_cur,"CURRENT (TP3=10R as api)"); stats(all_fix,"FIXED killzones"); stats(all_fix_ns,"FIXED 07-20 UTC")
for label,tr in [("fixed by pair",all_fix)]:
    from collections import defaultdict
    by=defaultdict(list)
    for t in tr: by[t["sym"]].append(t)
    for k,v in by.items(): stats(v,f"  {k}")
    by=defaultdict(list)
    for t in tr: by[t["dir"]].append(t)
    for k,v in by.items(): stats(v,f"  {k}")
print(json.dumps([{k:t[k] for k in ("sym","dir","time","R","hit","rrs","score")} for t in all_fix[:10]],indent=1))
