import sys,os
sys.path.insert(0,os.path.expanduser('~/workspace/easypips/audit-luxury-src/scripts'));sys.path.insert(0,os.path.expanduser('~/workspace/easypips/audit-luxury-src'))
import numpy as np,pandas as pd
from backtest_strategy_c_confluence import fetch,features,candidates,htf_align,CUT,SYMS
ALL=dict(SYMS);ALL["AUD/NZD"]="AUDNZD=X"
dxy=fetch("DXY","DX-Y.NYB");dt=htf_align(dxy.Close,"1h");DATA={};rows=[]
for n,s in ALL.items():
 raw=fetch(n,s);d=features(n,raw,dt);DATA[n]=d;rows+=candidates(n,d);print(n,len(raw))
C=pd.DataFrame(rows);ARR={k:(v.Open.values,v.High.values,v.Low.values,v.Close.values) for k,v in DATA.items()}
COST={"XAU/USD":.03,"BTC/USD":.02}
def sim(df):
 tr=[];busy={}
 for r in df.sort_values('time').itertuples():
  if r.idx<=busy.get(r.sym,-1):continue
  o,hi,lo,cl=ARR[r.sym];i=r.idx;entry=float(o[i]);risk=r.risk;sgn=1 if r.dir=='BUY' else -1
  sl=entry-sgn*risk;tps=[entry+sgn*risk*x for x in (.75,2,4)];hit=set();out=None;exit_i=min(len(cl)-1,i+95)
  for j in range(i,min(len(cl),i+96)):
   slh=lo[j]<=sl if sgn>0 else hi[j]>=sl
   beh=(lo[j]<=entry if sgn>0 else hi[j]>=entry) if hit else False
   if slh and not hit:out,exit_i=-1,j;break
   for k,tp in enumerate(tps):
    if hi[j]>=tp if sgn>0 else lo[j]<=tp:hit.add(k)
   if len(hit)==3:out,exit_i=4,j;break
   if beh and hit:out,exit_i=(.75,2,4)[max(hit)],j;break
  if out is None:out=sgn*(cl[exit_i]-entry)/risk
  tr.append((r.time,out-COST.get(r.sym,.015)));busy[r.sym]=exit_i
 return tr
def st(tr):
 if not tr:return "n=0"
 R=np.array([x[1] for x in tr]);return f"n={len(R)} win={100*(R>0).mean():.1f} avg={R.mean():+.3f} tot={R.sum():+.1f}"
def rep(df,name):
 print(f"{name:38s} ALL {st(sim(df))} | TEST {st(sim(df[df.time>=CUT]))} | per60d={len(sim(df))}")
base=C[C.risk_atr.between(.5,2)&C.htf_align&(((C.dir=='BUY')&C.rsi.between(50,75))|((C.dir=='SELL')&C.rsi.between(25,50)))&(C.killzone|C.sweep)&C.st_ok]
for adx,macd in [(22,True),(20,True),(22,False),(20,False),(18,True)]:
 b=base[(base.adx>=adx)&(base.macd_ok if macd else True)]
 for lo,hi in [(7,17),(5,17),(3,17),(0,17),(7,20),(5,20),(0,24),(3,20)]:
  rep(b[b.hour.between(lo,hi-1)],f"adx{adx} macd{macd} window{lo}-{hi}")
 print()
# hour buckets shipped filters
b=base[(base.adx>=22)&base.macd_ok]
for lo,hi in [(0,3),(3,5),(5,7),(7,10),(10,12),(12,15),(15,17),(17,20),(20,24)]:
 rep(b[b.hour.between(lo,hi-1)],f"shipped hour{lo}-{hi}")

print("\n-- no killzone gate variants --")
base2=C[C.risk_atr.between(.5,2)&C.htf_align&(((C.dir=='BUY')&C.rsi.between(50,75))|((C.dir=='SELL')&C.rsi.between(25,50)))&C.st_ok]
for adx,macd in [(22,True),(20,True),(20,False)]:
 b=base2[(base2.adx>=adx)&(base2.macd_ok if macd else True)]
 for lo,hi in [(0,7),(0,17),(0,24),(7,17)]:
  rep(b[b.hour.between(lo,hi-1)],f"nokz adx{adx} macd{macd} {lo}-{hi}")
