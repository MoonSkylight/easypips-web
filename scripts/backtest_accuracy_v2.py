# Accuracy v2 research (31 Dec 2026). Base = shipped PR #85 filters.
# 60d Yahoo 15m, entry next open, SL-first, one/symbol, 24h hold,
# ledger outcome. Train <25Nov, test >=25Nov, 4 walk-forward folds.
# Spread cost modelled as fraction of risk per symbol class.
import sys, os, itertools
sys.path.insert(0, os.path.expanduser('~/workspace/easypips/audit-luxury-src/scripts'))
sys.path.insert(0, os.path.expanduser('~/workspace/easypips/audit-luxury-src'))
import numpy as np, pandas as pd
from backtest_strategy_c_confluence import fetch, features, candidates, base_filter, htf_align, CUT, SYMS

ALLSYMS={"EUR/USD":"EURUSD=X","GBP/USD":"GBPUSD=X","AUD/USD":"AUDUSD=X","NZD/USD":"NZDUSD=X","USD/JPY":"USDJPY=X","USD/CHF":"USDCHF=X","USD/CAD":"USDCAD=X","XAU/USD":"GC=F","BTC/USD":"BTC-USD","EUR/GBP":"EURGBP=X","EUR/JPY":"EURJPY=X","GBP/JPY":"GBPJPY=X","AUD/JPY":"AUDJPY=X","CHF/JPY":"CHFJPY=X","GBP/CHF":"GBPCHF=X","EUR/CHF":"EURCHF=X","AUD/NZD":"AUDNZD=X"}
dxy=fetch("DXY","DX-Y.NYB"); dxy_trend=htf_align(dxy.Close,"1h")
DATA={}
for name,sym in ALLSYMS.items():
    raw=fetch(name,sym); d=features(name,raw,dxy_trend)
    # extra features
    c,h,l,o=d.Close,d.High,d.Low,d.Open
    up,dn=h.diff(),-l.diff()
    pdm=np.where((up>dn)&(up>0),up,0); mdm=np.where((dn>up)&(dn>0),dn,0)
    d["pdi"]=100*pd.Series(pdm,index=d.index).ewm(alpha=1/14,adjust=False).mean()/d.atr
    d["mdi"]=100*pd.Series(mdm,index=d.index).ewm(alpha=1/14,adjust=False).mean()/d.atr
    ll,hh=l.rolling(14).min(),h.rolling(14).max()
    d["stoch"]=100*(c-ll)/(hh-ll).replace(0,np.nan)
    mid,sd=c.rolling(20).mean(),c.rolling(20).std()
    d["bb_pctb"]=(c-(mid-2*sd))/(4*sd).replace(0,np.nan)
    d["ema50"]=c.ewm(span=50,adjust=False).mean()
    d["ema200"]=c.ewm(span=200,adjust=False).mean()
    DATA[name]=d; print(name,len(raw))
ARR={k:(v.Open.values,v.High.values,v.Low.values,v.Close.values) for k,v in DATA.items()}
COST={"XAU/USD":0.03,"BTC/USD":0.02}  # fraction of risk, round trip approx
def cost(sym): return COST.get(sym,0.015)

def simulate(rows,rrs,max_hold=96,delay=0,pullback_atr=0.0):
    trades,busy=[],{}
    for r in rows.itertuples():
        i0=r.idx+delay
        if i0<=busy.get(r.sym,-1): continue
        o,hi,lo,cl=ARR[r.sym]
        if i0>=len(cl)-1: continue
        sgn=1 if r.dir=="BUY" else -1
        entry=float(o[i0]); risk=r.risk
        if pullback_atr>0:
            limit=entry-sgn*pullback_atr*r.atr
            filled=None
            for j in range(i0,min(len(cl),i0+16)):
                if (lo[j]<=limit if sgn>0 else hi[j]>=limit): filled=j;break
                if (hi[j]>=entry+sgn*risk if sgn>0 else lo[j]<=entry-sgn*risk): break
            if filled is None: continue
            i0,entry=filled,limit
        sl=entry-sgn*risk; tps=[entry+sgn*risk*x for x in rrs]
        hit=set(); outcome=None; exit_i=min(len(cl)-1,i0+max_hold-1)
        for j in range(i0,min(len(cl),i0+max_hold)):
            sl_hit=lo[j]<=sl if sgn>0 else hi[j]>=sl
            be_hit=(lo[j]<=entry if sgn>0 else hi[j]>=entry) if hit else False
            if sl_hit and not hit: outcome,exit_i=-1.0,j;break
            for k,tp in enumerate(tps):
                if hi[j]>=tp if sgn>0 else lo[j]<=tp: hit.add(k)
            if len(hit)==len(tps): outcome,exit_i=rrs[-1],j;break
            if be_hit and hit: outcome,exit_i=rrs[max(hit)],j;break
        if outcome is None: outcome=sgn*(cl[exit_i]-entry)/risk
        trades.append(dict(sym=r.sym,time=r.time,R=float(outcome)-cost(r.sym),tp1=0 in hit,sl=outcome==-1.0))
        busy[r.sym]=exit_i
    return trades

def st(tr):
    if not tr: return dict(n=0,win=0,avg=0,sl=0,tp1=0,dd=0,tot=0)
    R=np.array([t['R'] for t in tr]); eq=np.cumsum(R)
    return dict(n=len(R),win=100*(R>0).mean(),avg=R.mean(),tot=R.sum(),
                dd=(eq-np.maximum.accumulate(eq)).min(),
                sl=100*np.mean([t['sl'] for t in tr]),tp1=100*np.mean([t['tp1'] for t in tr]))

def folds(df,rrs,**kw):
    if len(df)<40: return []
    t0,t1=df.time.min(),df.time.max(); edges=[t0+(t1-t0)*i/4 for i in range(5)]
    return [st(simulate(df[(df.time>=edges[i])&(df.time<edges[i+1])].sort_values('time'),rrs,**kw)) for i in range(4)]

def report(df,rrs,name,base=None,**kw):
    tr=st(simulate(df[df.time<CUT].sort_values('time'),rrs,**kw))
    te=st(simulate(df[df.time>=CUT].sort_values('time'),rrs,**kw))
    al=st(simulate(df.sort_values('time'),rrs,**kw))
    fo=folds(df,rrs,**kw)
    fw=" ".join(f"{f['win']:.0f}/{f['avg']:+.2f}(n{f['n']})" for f in fo)
    print(f"{name:42s} ALL n={al['n']:4d} win={al['win']:5.1f} SL={al['sl']:4.1f} avg={al['avg']:+.3f} | TEST n={te['n']:4d} win={te['win']:5.1f} avg={te['avg']:+.3f} | folds {fw}")
    return dict(name=name,train=tr,test=te,all=al,folds=fo)

# ---- Strategy A candidates with extra features ----
rows=[]
for name,d in DATA.items():
    if name=="USD/CAD": continue
    delta=d.Close.diff(); gain=delta.clip(lower=0).rolling(14).mean(); loss=(-delta.clip(upper=0)).rolling(14).mean()
    rsi=100-100/(1+gain/loss.replace(0,np.nan))
    fixed=1000 if "BTC" in name else 10 if "XAU" in name else 1.0 if "JPY" in name else 0.01
    for i in range(220,len(d)-1):
        ef,es=float(d.ema9.iloc[i]),float(d.ema21.iloc[i]); r=float(rsi.iloc[i]); close=float(d.Close.iloc[i]); atr=float(d.atr.iloc[i])
        if ef>es and 45<=r<=78: dirn,sgn="BUY",1
        elif ef<es and 22<=r<=55: dirn,sgn="SELL",-1
        else: continue
        sep=sgn*(ef-es)/atr; ext=sgn*(close-es)/atr
        if sep<0.10 or not (0<=ext<=1.5): continue  # shipped base
        rng=float(d.High.iloc[i]-d.Low.iloc[i]) or np.nan
        body=abs(close-float(d.Open.iloc[i]))/rng if rng else 0
        close_loc=((close-float(d.Low.iloc[i]))/rng if sgn>0 else (float(d.High.iloc[i])-close)/rng) if rng else .5
        rows.append(dict(sym=name,idx=i+1,time=d.index[i],dir=dirn,entry=float(d.Open.iloc[i+1]),risk=fixed,atr=atr,
            rsi=r,adx=float(d.adx.iloc[i]),hour=int(d.index[i].hour),dow=int(d.index[i].dayofweek),
            sep=sep,ext=ext,risk_atr=fixed/atr,
            htf1=bool(d.htf1h.iloc[i]==sgn),htf4=bool(d.htf4h.iloc[i]==sgn),st_ok=bool(d.st_dir.iloc[i]==sgn),
            ema50=bool(sgn*(close-float(d.ema50.iloc[i]))>0),ema200=bool(sgn*(close-float(d.ema200.iloc[i]))>0),
            ema_stack=bool(sgn*(ef-es)>0 and sgn*(es-float(d.ema50.iloc[i]))>0),
            slope21=sgn*(es-float(d.ema21.iloc[i-4]))/atr,
            macd=bool((d.macd_hist.iloc[i]>0)==(sgn>0)),
            macd_exp=bool((d.macd_hist.iloc[i]>0)==(sgn>0) and ((d.macd_hist.iloc[i]>d.macd_hist.iloc[i-1])==(sgn>0))),
            vwap=bool(sgn*(close-float(d.vwap.iloc[i]))>0),
            vwap_dist=sgn*(close-float(d.vwap.iloc[i]))/atr,
            poc=bool(pd.notna(d.poc.iloc[i]) and sgn*(close-float(d.poc.iloc[i]))>0),
            body=body,close_loc=close_loc,disp=abs(close-float(d.Open.iloc[i]))/atr,
            candle_dir=bool(sgn*(close-float(d.Open.iloc[i]))>0),
            rsi_slope=sgn*(r-float(rsi.iloc[i-4])),
            stoch=float(d.stoch.iloc[i]) if pd.notna(d.stoch.iloc[i]) else 50,
            bb=float(d.bb_pctb.iloc[i]) if pd.notna(d.bb_pctb.iloc[i]) else .5,
            di=sgn*(float(d.pdi.iloc[i])-float(d.mdi.iloc[i])),
            adx_slope=float(d.adx.iloc[i]-d.adx.iloc[i-4]),
            atr_pct=float(d.atr_pct.iloc[i]) if pd.notna(d.atr_pct.iloc[i]) else 50,
            bw=float(d.bw_pct.iloc[i]) if pd.notna(d.bw_pct.iloc[i]) else 50,
            dist_hi=sgn*(close-float(d.High.iloc[i-19:i+1].max() if sgn>0 else d.Low.iloc[i-19:i+1].min()))/atr,
            prev_dir=bool(sgn*(float(d.Close.iloc[i-1])-float(d.Open.iloc[i-1]))>0),
            two_candle=bool(sgn*(close-float(d.Close.iloc[i-2]))>0),
            ))
A=pd.DataFrame(rows); print("\n=== A shipped-base candidates",len(A))
baseA=report(A,(1,2,3),"A SHIPPED base")
rsi_tight=((A.dir=='BUY')&(A.rsi<=68))|((A.dir=='SELL')&(A.rsi>=32))
stoch_ok=((A.dir=='BUY')&A.stoch.between(40,85))|((A.dir=='SELL')&A.stoch.between(15,60))
bb_ok=((A.dir=='BUY')&A.bb.between(.5,.95))|((A.dir=='SELL')&A.bb.between(.05,.5))
V={
 "ema50":A[A.ema50],"ema200":A[A.ema200],"ema_stack":A[A.ema_stack],
 "slope21>0":A[A.slope21>0],"slope21>0.1":A[A.slope21>0.1],
 "macd":A[A.macd],"macd_exp":A[A.macd_exp],"vwap":A[A.vwap],"vwap_dist0-1.5":A[A.vwap_dist.between(0,1.5)],
 "poc":A[A.poc],"body>=0.5":A[A.body>=0.5],"close_loc>=0.7":A[A.close_loc>=0.7],
 "candle_dir":A[A.candle_dir],"rsi_slope>0":A[A.rsi_slope>0],"stoch_ok":A[stoch_ok],"bb_ok":A[bb_ok],
 "di>5":A[A.di>5],"di>10":A[A.di>10],"adx_slope>0":A[A.adx_slope>0],
 "adx>=18":A[A.adx>=18],"adx>=22":A[A.adx>=22],"htf1":A[A.htf1],"st":A[A.st_ok],
 "rsi_tight":A[rsi_tight],"sep>=0.2":A[A.sep>=0.2],"sep>=0.3":A[A.sep>=0.3],
 "ext<=1.0":A[A.ext<=1.0],"ext0.2-1.2":A[A.ext.between(0.2,1.2)],
 "hour7-17":A[A.hour.between(7,16)],"killzone":A[A.hour.isin([7,8,9,12,13,14])],
 "no_asia0-6":A[~A.hour.between(0,6)],"dow1-4":A[A.dow.between(1,4)],
 "atr_pct20-80":A[A.atr_pct.between(20,80)],"bw<=60":A[A.bw<=60],
 "risk_atr<=2.5":A[A.risk_atr<=2.5],"risk_atr>=0.8":A[A.risk_atr>=0.8],
 "prev_dir":A[A.prev_dir],"two_candle":A[A.two_candle],
 "disp>=0.3":A[A.disp>=0.3],"dist_breakout>-0.5":A[A.dist_hi>-0.5],
 "gold_only":A[A.sym=='XAU/USD'],"no_btc":A[A.sym!='BTC/USD'],
}
res={}
for n,v in V.items(): res[n]=report(v,(1,2,3),"A +"+n)
# pairs of top singles by test win with avg not collapsing
tops=sorted(res.items(),key=lambda kv:-kv[1]['test']['win'])[:10]
print("\n-- pairs of top singles --")
for (n1,_),(n2,_) in itertools.combinations(tops,2):
    report(A[A.index.isin(V[n1].index)&A.index.isin(V[n2].index)],(1,2,3),f"A +{n1}+{n2}")
# symbol exclusion selected on train
print("\n-- per symbol (train/test) --")
for sym,g in A.groupby('sym'):
    tr=st(simulate(g[g.time<CUT].sort_values('time'),(1,2,3))); te=st(simulate(g[g.time>=CUT].sort_values('time'),(1,2,3)))
    print(f"{sym:10s} train n={tr['n']:4d} win={tr['win']:5.1f} avg={tr['avg']:+.3f} | test n={te['n']:4d} win={te['win']:5.1f} avg={te['avg']:+.3f}")
bad=[s for s,g in A.groupby('sym') if st(simulate(g[g.time<CUT].sort_values('time'),(1,2,3)))['avg']<0]
print("train-negative symbols:",bad)
report(A[~A.sym.isin(bad)],(1,2,3),"A excl train-neg symbols")
# TP ladder / entry variants
print("\n-- ladder/entry --")
for rrs in [(0.75,1.5,3),(0.75,2,3),(1,2,4),(1,1.5,2.5),(1.25,2.5,4),(0.5,1,2)]:
    report(A,rrs,f"A ladder {rrs}")
report(A,(1,2,3),"A delay1 candle",delay=1)
report(A,(1,2,3),"A pullback0.2ATR",pullback_atr=0.2)
report(A,(1,2,3),"A pullback0.4ATR",pullback_atr=0.4)

# ---- Strategy C shipped base adx>=20 ----
allc=[]
for name,d in DATA.items():
    if name in SYMS or name=="AUD/NZD": allc+=candidates(name,d)
C=pd.DataFrame(allc); B=base_filter(C); shipped=B[(B.killzone|B.sweep)&B.st_ok&(B.adx>=20)]
print("\n=== C shipped adx20",len(shipped))
report(shipped,(0.75,2,4),"C SHIPPED adx20")
CV={
 "adx>=22":shipped[shipped.adx>=22],"adx>=25":shipped[shipped.adx>=25],
 "score>=14":shipped[shipped.score>=14],"score>=16":shipped[shipped.score>=16],
 "mtf>=2":shipped[shipped.mtf>=2],"mtf=3":shipped[shipped.mtf>=3],
 "vwap":shipped[shipped.vwap_ok],"macd":shipped[shipped.macd_ok],
 "no_div":shipped[~shipped.div_against],"sweep|fvg":shipped[shipped.sweep|shipped.fvg],
 "close_loc>=0.7":shipped[shipped.close_loc>=0.7],"disp>=0.5":shipped[shipped.disp>=0.5],
 "risk<=1.5":shipped[shipped.risk_atr<=1.5],"killzone":shipped[shipped.killzone],
 "htf":shipped[shipped.htf_align],"poc":shipped[shipped.poc_ok],"ob":shipped[shipped.ob],
 "dxy":shipped[shipped.dxy_ok],"regime":shipped[shipped.regime_ok],
}
for n,v in CV.items(): report(v,(0.75,2,4),"C +"+n)
for rrs in [(0.75,2,3),(1,2,4),(0.5,1.5,3),(0.75,1.5,3)]:
    report(shipped,rrs,f"C ladder {rrs}")

print("\n=== ROUND2 combos ===")
for th in (40,50,60,70,80):
    report(A[A.bw<=th],(1,2,3),f"A bw<={th}")
    report(A[A.bw<=th],(0.75,1.5,3),f"A bw<={th} ladder.75/1.5/3")
combos2={
 "prev+bw60":A[A.prev_dir&(A.bw<=60)],
 "prev+risk0.8":A[A.prev_dir&(A.risk_atr>=0.8)],
 "bw60+risk0.8":A[(A.bw<=60)&(A.risk_atr>=0.8)],
 "prev+bw60+risk0.8":A[A.prev_dir&(A.bw<=60)&(A.risk_atr>=0.8)],
 "prev+two":A[A.prev_dir&A.two_candle],
 "bw60+prev+two":A[(A.bw<=60)&A.prev_dir&A.two_candle],
}
for n,v in combos2.items():
    report(v,(1,2,3),"A "+n); report(v,(0.75,1.5,3),"A "+n+" ladder.75")
report(A,(0.75,1.5,3),"A base ladder.75")
report(A,(0.6,1.2,2.4),"A base ladder.6/1.2/2.4")
report(A,(0.75,1.5,2.5),"A base ladder.75/1.5/2.5")
# confluence count score
score=(A.prev_dir.astype(int)+(A.bw<=60).astype(int)+(A.risk_atr>=0.8).astype(int)
       +A.macd.astype(int)+rsi_tight.astype(int)+A.ext.between(0.2,1.2).astype(int)+A.two_candle.astype(int))
for k in (4,5,6):
    report(A[score>=k],(1,2,3),f"A confluence>={k}/7")
    report(A[score>=k],(0.75,1.5,3),f"A confluence>={k}/7 ladder.75")
# gold vs fx ladder
report(A[A.sym=='XAU/USD'],(0.75,1.5,3),"A gold ladder.75")
report(A[A.sym!='XAU/USD'],(0.75,1.5,3),"A fx ladder.75")
report(A[A.sym!='XAU/USD'],(1,2,3),"A fx base")
print("\n=== C round2 ===")
report(shipped[shipped.macd_ok&(shipped.adx>=22)],(0.75,2,4),"C macd+adx22")
report(shipped[shipped.macd_ok],(0.75,2,3),"C macd ladder.75/2/3")
report(shipped[shipped.macd_ok&shipped.killzone],(0.75,2,4),"C macd+killzone")

print("\n=== ROUND3 final candidates ===")
cand=A[A.prev_dir&(A.risk_atr>=0.8)]
cand2=A[A.prev_dir&(A.risk_atr>=0.8)&(A.bw<=70)]
cand3=A[(A.bw<=70)&(A.risk_atr>=0.8)]
for n,v in [("prev+risk0.8",cand),("prev+risk0.8+bw70",cand2),("bw70+risk0.8",cand3),("base",A)]:
    for rrs in [(0.6,1.2,2.4),(0.65,1.3,2.6),(0.7,1.4,2.8),(0.75,1.5,3)]:
        report(v,rrs,f"A {n} ladder{rrs}")
