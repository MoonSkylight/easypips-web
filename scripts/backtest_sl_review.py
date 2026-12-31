import sys, os
sys.path.insert(0, os.path.expanduser('~/workspace/easypips/audit-luxury-src/scripts'))
sys.path.insert(0, os.path.expanduser('~/workspace/easypips/audit-luxury-src'))
import numpy as np, pandas as pd
from backtest_strategy_c_confluence import fetch, features, candidates, base_filter, htf_align, CUT, SYMS

# all live symbols
ALLSYMS={"EUR/USD":"EURUSD=X","GBP/USD":"GBPUSD=X","AUD/USD":"AUDUSD=X","NZD/USD":"NZDUSD=X","USD/JPY":"USDJPY=X","USD/CHF":"USDCHF=X","USD/CAD":"USDCAD=X","XAU/USD":"GC=F","BTC/USD":"BTC-USD","EUR/GBP":"EURGBP=X","EUR/JPY":"EURJPY=X","GBP/JPY":"GBPJPY=X","AUD/JPY":"AUDJPY=X","CHF/JPY":"CHFJPY=X","GBP/CHF":"GBPCHF=X","EUR/CHF":"EURCHF=X","AUD/NZD":"AUDNZD=X"}
dxy=fetch("DXY","DX-Y.NYB"); dxy_trend=htf_align(dxy.Close,"1h")
DATA={}
for name,sym in ALLSYMS.items():
    raw=fetch(name,sym); DATA[name]=features(name,raw,dxy_trend); print(name,len(raw),raw.index.min(),raw.index.max())
ARR={k:(v.Open.values,v.High.values,v.Low.values,v.Close.values) for k,v in DATA.items()}

def simulate(rows, rrs, max_hold=96):
    trades,busy=[],{}
    for r in rows.itertuples():
        if r.idx<=busy.get(r.sym,-1): continue
        o,hi,lo,cl=ARR[r.sym]; i,entry,risk,sgn=r.idx,r.entry,r.risk,(1 if r.dir=="BUY" else -1)
        if risk<=0: continue
        sl=entry-sgn*risk; tps=[entry+sgn*risk*x for x in rrs]
        hit=set(); outcome=None; exit_i=min(len(cl)-1,i+max_hold-1)
        for j in range(i,min(len(cl),i+max_hold)):
            sl_hit = lo[j]<=sl if sgn>0 else hi[j]>=sl
            be_hit = (lo[j]<=entry if sgn>0 else hi[j]>=entry) if hit else False
            # SL-first intrabar before any TP that bar
            if sl_hit and not hit:
                outcome,exit_i=-1.0,j; break
            for k,tp in enumerate(tps):
                if hi[j]>=tp if sgn>0 else lo[j]<=tp: hit.add(k)
            if len(hit)==len(tps):
                outcome,exit_i=rrs[-1],j; break
            if be_hit and hit:
                outcome,exit_i=rrs[max(hit)],j; break
        if outcome is None:
            raw=sgn*(cl[exit_i]-entry)/risk
            outcome=max(raw, rrs[max(hit)]) if hit and raw<rrs[max(hit)] and False else raw
            # if TP secured and still open at timeout, mark raw (could be < secured; live would finalise only on entry return)
        trades.append(dict(sym=r.sym,time=r.time,R=float(outcome),tp1=0 in hit,tp2=1 in hit,sl=outcome==-1.0))
        busy[r.sym]=exit_i
    return trades

def show(tr,label):
    if not tr: print(f"{label:44s} n=0"); return None
    R=np.array([t['R'] for t in tr]); eq=np.cumsum(R)
    s=dict(n=len(R),win=100*(R>0).mean(),avg=R.mean(),tot=R.sum(),dd=(eq-np.maximum.accumulate(eq)).min(),sl=100*np.mean([t['sl'] for t in tr]),tp1=100*np.mean([t['tp1'] for t in tr]))
    print(f"{label:44s} n={s['n']:4d} win={s['win']:5.1f}% SL={s['sl']:5.1f}% TP1={s['tp1']:5.1f}% avgR={s['avg']:+.3f} tot={s['tot']:+7.1f} DD={s['dd']:6.1f}")
    return s

def evalset(df,rrs,name):
    out={}
    for lbl,sub in [("TRAIN",df[df.time<CUT]),("TEST",df[df.time>=CUT]),("ALL",df)]:
        out[lbl]=show(simulate(sub.sort_values('time'),rrs),f"{name} {lbl}")
    return out

# ---------- Strategy A candidates ----------
rows=[]
for name,d in DATA.items():
    if name=="USD/CAD": continue
    # live RSI: simple rolling mean gain/loss (api_pro), not Wilder
    delta=d.Close.diff(); gain=delta.clip(lower=0).rolling(14).mean(); loss=(-delta.clip(upper=0)).rolling(14).mean()
    rsi=100-100/(1+gain/loss.replace(0,np.nan))
    fixed=1000 if "BTC" in name else 10 if "XAU" in name else 1.0 if "JPY" in name else 0.01
    for i in range(220,len(d)-1):
        ef,es=float(d.ema9.iloc[i]),float(d.ema21.iloc[i]); r=float(rsi.iloc[i]); close=float(d.Close.iloc[i]); atr=float(d.atr.iloc[i])
        if ef>es and 45<=r<=78: dirn,sgn="BUY",1
        elif ef<es and 22<=r<=55: dirn,sgn="SELL",-1
        else: continue
        rows.append(dict(sym=name,idx=i+1,time=d.index[i],dir=dirn,entry=float(d.Open.iloc[i+1]),risk=fixed,atr=atr,risk_atr=fixed/atr,rsi=r,adx=float(d.adx.iloc[i]),hour=int(d.index[i].hour),
            htf1=bool(d.htf1h.iloc[i]==sgn),htf4=bool(d.htf4h.iloc[i]==sgn),st=bool(d.st_dir.iloc[i]==sgn),
            ext=sgn*(close-es)/atr, sep=sgn*(ef-es)/atr, atr_pct=float(d.atr_pct.iloc[i]) if pd.notna(d.atr_pct.iloc[i]) else 50))
A=pd.DataFrame(rows); print("\n=== A candidates",len(A),"cut",CUT)
evalset(A,(1,2,3),"A base fixedSL")
variants={
 "A rsi<=68/>=32": A[((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32))],
 "A rsi 48-65/35-52": A[((A.dir=='BUY')&A.rsi.between(48,65))|((A.dir=='SELL')&A.rsi.between(35,52))],
 "A adx>=18": A[A.adx>=18], "A adx>=20": A[A.adx>=20], "A adx>=25": A[A.adx>=25],
 "A htf1h": A[A.htf1], "A htf1+4": A[A.htf1&A.htf4], "A supertrend": A[A.st],
 "A ext<=1.5ATR": A[A.ext<=1.5], "A ext<=1.0": A[A.ext<=1.0], "A ext 0..1.5": A[A.ext.between(0,1.5)],
 "A sep>=0.1ATR": A[A.sep>=0.1], "A sep>=0.25": A[A.sep>=0.25],
 "A hour7-17UTC": A[A.hour.between(7,16)], "A killzone": A[A.hour.isin([7,8,9,12,13,14])],
 "A atr_pct15-85": A[A.atr_pct.between(15,85)],
 "A risk_atr<=3": A[A.risk_atr<=3], "A risk_atr 1-4": A[A.risk_atr.between(1,4)],
}
for n,v in variants.items(): evalset(v,(1,2,3),n)
for k in (0.75,1.0,1.5,2.0,2.5):
    B=A.copy(); B['risk']=k*B['atr']; evalset(B,(1,2,3),f"A ATR-SL {k}x")
combos={
 "A htf1+adx18": A[A.htf1&(A.adx>=18)],
 "A htf1+rsi68/32": A[A.htf1&(((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32)))],
 "A htf1+ext1.5": A[A.htf1&(A.ext<=1.5)],
 "A adx20+rsi68/32": A[(A.adx>=20)&(((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32)))],
 "A htf1+adx18+rsi68/32+ext2": A[A.htf1&(A.adx>=18)&(A.ext<=2)&(((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32)))],
 "A st+adx18": A[A.st&(A.adx>=18)],
}
for n,v in combos.items(): evalset(v,(1,2,3),n)
# gold only base vs rsi
print("\n-- A gold only --")
evalset(A[A.sym=='XAU/USD'],(1,2,3),"A gold base")
evalset(A[(A.sym=='XAU/USD')&(((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32)))],(1,2,3),"A gold rsi68/32")

# ---------- Strategy C ----------
allc=[]
for name,d in DATA.items():
    if name in SYMS or name=="AUD/NZD": allc+=candidates(name,d)
C=pd.DataFrame(allc); B=base_filter(C); shipped=B[(B.killzone|B.sweep)&B.st_ok]
print("\n=== C candidates",len(C),"base",len(B),"shipped",len(shipped))
evalset(shipped,(0.75,2,4),"C shipped")
cvars={
 "C adx>=18": shipped[shipped.adx>=18],"C adx>=20": shipped[shipped.adx>=20],"C adx>=22": shipped[shipped.adx>=22],
 "C rsi<=68/>=32": shipped[((shipped.dir=='BUY')&(shipped.rsi<=68))|((shipped.dir=='SELL')&(shipped.rsi>=32))],
 "C rsi<=65/>=35": shipped[((shipped.dir=='BUY')&(shipped.rsi<=65))|((shipped.dir=='SELL')&(shipped.rsi>=35))],
 "C risk<=1.5ATR": shipped[shipped.risk_atr<=1.5],"C risk<=1.2": shipped[shipped.risk_atr<=1.2],
 "C sweep|fvg": shipped[shipped.sweep|shipped.fvg],"C sweep": shipped[shipped.sweep],"C fvg": shipped[shipped.fvg],
 "C disp>=0.5": shipped[shipped.disp>=0.5],"C score>=16": shipped[shipped.score>=16],"C score>=18": shipped[shipped.score>=18],
 "C mtf=3": shipped[shipped.mtf>=3],"C no-div": shipped[~shipped.div_against],
 "C adx20+rsi68": shipped[(shipped.adx>=20)&(((shipped.dir=='BUY')&(shipped.rsi<=68))|((shipped.dir=='SELL')&(shipped.rsi>=32)))],
 "C adx18+risk1.5": shipped[(shipped.adx>=18)&(shipped.risk_atr<=1.5)],
 "C adx20+risk1.5+rsi68": shipped[(shipped.adx>=20)&(shipped.risk_atr<=1.5)&(((shipped.dir=='BUY')&(shipped.rsi<=68))|((shipped.dir=='SELL')&(shipped.rsi>=32)))],
 "C (sweep|fvg)+adx18": shipped[(shipped.sweep|shipped.fvg)&(shipped.adx>=18)],
}
for n,v in cvars.items(): evalset(v,(0.75,2,4),n)

print("\n=== A combos round2 ===")
rsi_tight=((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32))
for n,v in {
 "A sep0.1+ext0-1.5": A[(A.sep>=0.1)&A.ext.between(0,1.5)],
 "A sep0.1+rsi68/32": A[(A.sep>=0.1)&rsi_tight],
 "A ext0-1.5+rsi68/32": A[A.ext.between(0,1.5)&rsi_tight],
 "A sep0.05": A[A.sep>=0.05],
 "A sep0.15": A[A.sep>=0.15],
 "A ext<=2": A[A.ext<=2],
 "A ext0-2": A[A.ext.between(0,2)],
}.items(): evalset(v,(1,2,3),n)
print("\n=== folds thirds ===")
def folds(df,rrs,name):
    t0,t1=df.time.min(),df.time.max(); edges=[t0+(t1-t0)*i/3 for i in range(4)]
    for i in range(3): show(simulate(df[(df.time>=edges[i])&(df.time<edges[i+1])].sort_values('time'),rrs),f"{name} fold{i+1}")
folds(A,(1,2,3),"A base"); folds(A[A.ext.between(0,1.5)],(1,2,3),"A ext0-1.5"); folds(A[A.sep>=0.1],(1,2,3),"A sep0.1")
folds(A[(A.sep>=0.1)&A.ext.between(0,1.5)],(1,2,3),"A sep+ext")
folds(shipped,(0.75,2,4),"C shipped"); folds(shipped[shipped.adx>=20],(0.75,2,4),"C adx20"); folds(shipped[shipped.adx>=18],(0.75,2,4),"C adx18")
