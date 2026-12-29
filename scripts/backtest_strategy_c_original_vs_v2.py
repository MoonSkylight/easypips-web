# Backtest ORIGINAL Strategy C (restored) vs v2, same data/model.
# 60d 15m Yahoo, 10 symbols, entry next open, SL-first intrabar,
# TP1 hit -> breakeven, main exit capped TP2, max hold 96 candles.
# TP3 hit rate tracked separately (original TP3=10R, v2 TP3<=5R).
import sys, requests, pandas as pd, numpy as np
sys.path.insert(0, '/home/hatch/workspace/easypips/easypips-signals')
sys.path.insert(0, '/tmp/sc')
from strategy_c import _generate_strategy_c_signal_original as orig_signal
from strategy_c_v2 import generate_strategy_c_signal as v2_signal

SYMS = {"EUR/USD":"EURUSD=X","GBP/USD":"GBPUSD=X","AUD/USD":"AUDUSD=X","USD/JPY":"USDJPY=X","GBP/JPY":"GBPJPY=X","XAU/USD":"GC=F","BTC/USD":"BTC-USD","USD/CHF":"USDCHF=X","NZD/USD":"NZDUSD=X","EUR/JPY":"EURJPY=X"}

def fetch(sym):
    u=f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym,safe='')}?range=60d&interval=15m"
    r=requests.get(u,headers={"User-Agent":"Mozilla/5.0"},timeout=30); r.raise_for_status()
    res=r.json()["chart"]["result"][0]; q=res["indicators"]["quote"][0]
    df=pd.DataFrame({"Open":q["open"],"High":q["high"],"Low":q["low"],"Close":q["close"]},
                    index=pd.to_datetime(res["timestamp"],unit="s",utc=True)).dropna()
    return df[~df.index.duplicated(keep="last")].sort_index()

def simulate(df, signals):
    trades=[]; busy=-1
    for s in signals:
        i=s["idx"]
        if i<=busy or i>=len(df)-1: continue
        entry=float(df.Open.iloc[i]); risk=abs(entry-s["sl"])
        if risk<=0: continue
        d=1 if s["dir"]=="BUY" else -1
        tps=[entry+d*risk*r for r in s["rrs"]]
        hit=[]; outcome=None; exit_i=None
        for j in range(i, min(len(df), i+96)):
            hi,lo=float(df.High.iloc[j]),float(df.Low.iloc[j])
            for k,tp in enumerate(tps):
                if (hi>=tp if d>0 else lo<=tp) and k not in hit: hit.append(k)
            sl_hit = lo<=s["sl"] if d>0 else hi>=s["sl"]
            if sl_hit:
                outcome=0.0 if (0 in hit and j>i) else -1.0; exit_i=j; break
            if 1 in hit:
                outcome=s["rrs"][1]; exit_i=j; break
        if outcome is None:
            exit_i=min(len(df)-1,i+96)
            outcome=d*(float(df.Close.iloc[exit_i])-entry)/risk
            if 0 in hit: outcome=max(outcome,0.0)
        # TP3 touch within hold window regardless of TP2 exit (runner check)
        tp3_touch=2 in hit
        if not tp3_touch:
            for j in range(exit_i, min(len(df), i+96)):
                hi,lo=float(df.High.iloc[j]),float(df.Low.iloc[j])
                if hi>=tps[2] if d>0 else lo<=tps[2]: tp3_touch=True; break
                if lo<=entry if d>0 else hi>=entry: break  # BE stop after TP1
        trades.append({"R":float(outcome),"hit":hit,"tp3":tp3_touch,"sym":s["sym"]})
        busy=exit_i
    return trades

def stats(trades,label):
    if not trades: print(label,"no trades"); return
    R=np.array([t["R"] for t in trades]); eq=np.cumsum(R)
    dd=(eq-np.maximum.accumulate(eq)).min()
    print(f"{label}: n={len(R)} win%={100*(R>0).mean():.1f} avgR={R.mean():.3f} "
          f"totalR={R.sum():.2f} maxDD={dd:.2f}R "
          f"TP1={100*np.mean([0 in t['hit'] for t in trades]):.0f}% "
          f"TP2={100*np.mean([1 in t['hit'] for t in trades]):.0f}% "
          f"TP3touch={100*np.mean([t['tp3'] for t in trades]):.1f}%")

all_o=[]; all_v=[]
for name,sym in SYMS.items():
    try: df=fetch(sym)
    except Exception as e: print(name,"fetch fail",e); continue
    print(name,len(df),df.index[0],"->",df.index[-1])
    o=[]; v=[]
    for i in range(120,len(df)-1):
        sub=df.iloc[max(0,i-671):i+1]  # 7d like live scanner
        s=orig_signal(sub,name)
        if s: o.append({"idx":i+1,"dir":s["direction"],"sl":s["sl"],"rrs":[1.0,2.0,10.0],"sym":name})
        s2=v2_signal(sub,name)
        if s2:
            risk=abs(s2["entry"]-s2["sl"])
            rrs=[abs(s2[k]-s2["entry"])/risk for k in ("tp1","tp2","tp3")]
            v.append({"idx":i+1,"dir":s2["direction"],"sl":s2["sl"],"rrs":rrs,"sym":name})
    to,tv=simulate(df,o),simulate(df,v)
    stats(to,f"  ORIGINAL {name}"); stats(tv,f"  V2       {name}")
    all_o+=to; all_v+=tv
print("\n=== TOTAL 60d 15m, TP2-cap exit, TP1->BE ===")
stats(all_o,"ORIGINAL (TP3 10R)")
stats(all_v,"V2 (TP3 <=5R)")
