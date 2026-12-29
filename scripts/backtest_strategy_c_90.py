# Strategy C 90% accuracy research: walk-forward optimization.
# See docs/strategy-c-90-accuracy.md. 60d 15m Yahoo, 10 symbols,
# entry next open, SL-first, 50% banked TP1 + runner to TP2 at BE.
import requests, pandas as pd, numpy as np, pickle, os, itertools, json
SYMS={"EUR/USD":"EURUSD=X","GBP/USD":"GBPUSD=X","AUD/USD":"AUDUSD=X","USD/JPY":"USDJPY=X","GBP/JPY":"GBPJPY=X","XAU/USD":"GC=F","BTC/USD":"BTC-USD","USD/CHF":"USDCHF=X","NZD/USD":"NZDUSD=X","EUR/JPY":"EURJPY=X"}
import tempfile; CACHE=tempfile.mkdtemp()
def fetch(name,sym):
    p=f'{CACHE}/{name.replace(chr(47),chr(95))}.pkl'
    if os.path.exists(p): return pickle.load(open(p,'rb'))
    u=f"https://query1.finance.yahoo.com/v8/finance/chart/{requests.utils.quote(sym,safe='')}?range=60d&interval=15m"
    r=requests.get(u,headers={"User-Agent":"Mozilla/5.0"},timeout=30);r.raise_for_status()
    res=r.json()["chart"]["result"][0];q=res["indicators"]["quote"][0]
    df=pd.DataFrame({"Open":q["open"],"High":q["high"],"Low":q["low"],"Close":q["close"]},index=pd.to_datetime(res["timestamp"],unit="s",utc=True)).dropna()
    df=df[~df.index.duplicated(keep="last")].sort_index()
    pickle.dump(df,open(p,'wb'));return df

def indicators(df):
    d=df.copy(); c=d.Close
    tr=pd.concat([d.High-d.Low,(d.High-c.shift()).abs(),(d.Low-c.shift()).abs()],axis=1).max(axis=1)
    d['atr']=tr.ewm(alpha=1/14,adjust=False).mean()
    delta=c.diff(); gain=delta.clip(lower=0).ewm(alpha=1/14,adjust=False).mean(); loss=(-delta.clip(upper=0)).ewm(alpha=1/14,adjust=False).mean()
    d['rsi']=100-100/(1+gain/loss.replace(0,np.nan))
    for n in (9,21,50,200): d[f'ema{n}']=c.ewm(span=n,adjust=False).mean()
    # ADX
    up=d.High.diff(); dn=-d.Low.diff()
    pdm=np.where((up>dn)&(up>0),up,0); mdm=np.where((dn>up)&(dn>0),dn,0)
    atr=tr.ewm(alpha=1/14,adjust=False).mean()
    pdi=100*pd.Series(pdm,index=d.index).ewm(alpha=1/14,adjust=False).mean()/atr
    mdi=100*pd.Series(mdm,index=d.index).ewm(alpha=1/14,adjust=False).mean()/atr
    dx=100*(pdi-mdi).abs()/(pdi+mdi).replace(0,np.nan)
    d['adx']=dx.ewm(alpha=1/14,adjust=False).mean(); d['pdi']=pdi; d['mdi']=mdi
    # 1H trend: resample close ema50 mapped back (shifted to avoid lookahead: use completed hour)
    h=c.resample('1h').last().dropna(); he=h.ewm(span=50,adjust=False).mean()
    # value available at time t = last completed hour ema
    d['htf_ema']=he.shift(1).reindex(d.index,method='ffill')
    d['htf_close']=h.shift(1).reindex(d.index,method='ffill')
    return d

def candidates(name,df):
    d=indicators(df); n=len(d)
    hour=d.index.hour.values
    # original asian pooled trailing 672
    ah=pd.Series(np.where(hour<=6,d.High,np.nan),index=d.index).rolling(672,min_periods=20).max()
    al=pd.Series(np.where(hour<=6,d.Low,np.nan),index=d.index).rolling(672,min_periods=20).min()
    # today's completed asian (00-06) for sweep family: previous day asian if hour<7 use yesterday
    # build per-date asian then shift by date logic simple: rolling window last asian session = ah/al approx but exclude current day after 6? use ah/al
    prev_hi9=d.High.shift(1).rolling(9).max(); prev_lo9=d.Low.shift(1).rolling(9).min()
    bos_up=d.Close>prev_hi9; bos_dn=d.Close<prev_lo9
    impulse_up=d.Close>d.Open.shift(19); impulse_dn=d.Close<d.Open.shift(19)
    zone_lo20=d.Low.rolling(20).min(); zone_hi20=d.High.rolling(20).max()
    sweep_dn=(d.Low<al)&(d.Close>al)  # sell-side taken -> buy reversal
    sweep_up=(d.High>ah)&(d.Close<ah)
    body=(d.Close-d.Open).abs(); rng=(d.High-d.Low).replace(0,np.nan)
    # FVG bullish: low[i] > high[i-2]; bearish high[i]<low[i-2]
    fvg_up=d.Low>d.High.shift(2); fvg_dn=d.High<d.Low.shift(2)
    rows=[]
    # sequential sweep->MSS family precompute: last sweep index/direction/wick within 8
    last_sweep=[None]*n; cur=None
    su=sweep_up.values; sd=sweep_dn.values
    for i in range(n):
        if su[i]: cur=(i,'SELL',d.High.iloc[i])
        elif sd[i]: cur=(i,'BUY',d.Low.iloc[i])
        if cur and i-cur[0]<=8: last_sweep[i]=cur
        elif cur and i-cur[0]>8: cur=None
    for i in range(220,n-1):
        sigs=[]
        if bos_up.iloc[i] and impulse_up.iloc[i]: sigs.append(('orig','BUY',zone_lo20.iloc[i]))
        if bos_dn.iloc[i] and impulse_dn.iloc[i]: sigs.append(('orig','SELL',zone_hi20.iloc[i]))
        # tight BOS: SL beyond 5-bar opposite extreme
        if bos_up.iloc[i] and impulse_up.iloc[i]: sigs.append(('bos_tight','BUY',d.Low.iloc[i-4:i+1].min()))
        if bos_dn.iloc[i] and impulse_dn.iloc[i]: sigs.append(('bos_tight','SELL',d.High.iloc[i-4:i+1].max()))
        # sweep MSS: MSS = close beyond prev 5 extreme in reversal dir, sweep in last 8, not same candle only
        ls=last_sweep[i]
        if ls and ls[0]<i:
            if ls[1]=='BUY' and d.Close.iloc[i]>d.High.shift(1).rolling(5).max().iloc[i]:
                sigs.append(('sweep_mss','BUY',ls[2]))
            if ls[1]=='SELL' and d.Close.iloc[i]<d.Low.shift(1).rolling(5).min().iloc[i]:
                sigs.append(('sweep_mss','SELL',ls[2]))
        if not sigs: continue
        atr=d.atr.iloc[i]; close=d.Close.iloc[i]
        for fam,dirn,sl0 in sigs:
            entry=float(d.Open.iloc[i+1]); sgn=1 if dirn=='BUY' else -1
            # buffer SL 0.1 ATR beyond structural
            sl=float(sl0 - sgn*0.10*atr) if fam!='orig' else float(sl0)
            risk=abs(entry-sl)
            if risk<=0 or (entry-sl)*sgn<=0: continue
            rows.append(dict(sym=name,idx=i+1,time=d.index[i],fam=fam,dir=dirn,entry=entry,sl=sl,risk=risk,
                hour=int(hour[i]),atr=float(atr),risk_atr=risk/atr,rsi=float(d.rsi.iloc[i]),adx=float(d.adx.iloc[i]),
                trend_align=bool((close>d.ema50.iloc[i])==(dirn=='BUY') and (d.ema50.iloc[i]>d.ema200.iloc[i])==(dirn=='BUY')),
                ema_align=bool((d.ema9.iloc[i]>d.ema21.iloc[i])==(dirn=='BUY')),
                htf_align=bool(pd.notna(d.htf_ema.iloc[i]) and ((d.htf_close.iloc[i]>d.htf_ema.iloc[i])==(dirn=='BUY'))),
                di_align=bool((d.pdi.iloc[i]>d.mdi.iloc[i])==(dirn=='BUY')),
                disp=float(body.iloc[i]/atr),body_ratio=float(body.iloc[i]/rng.iloc[i]),
                fvg=bool(fvg_up.iloc[i] if dirn=='BUY' else fvg_dn.iloc[i]),
                sweep=bool(sd[i] if dirn=='BUY' else su[i]),
                bos_strength=float(sgn*(close-(prev_hi9.iloc[i] if dirn=='BUY' else prev_lo9.iloc[i]))/atr),
                asian_width=float((ah.iloc[i]-al.iloc[i])/atr) if pd.notna(ah.iloc[i]) else np.nan,
                close_loc=float((close-d.Low.iloc[i])/rng.iloc[i]) if dirn=='BUY' else float((d.High.iloc[i]-close)/rng.iloc[i]),
            ))
    return d,rows

import pickle,pandas as pd,numpy as np
CUT=pd.Timestamp('2026-11-25 03:00',tz='UTC')
def simulate(rows,rrs=(1,2,4),max_hold=96,mode='partial'):
    # partial: 50% banked TP1, runner 50% BE stop to TP2. tp1only handled rrs len1.
    trades=[];busy={}
    for r in rows.itertuples():
        if r.idx<=busy.get(r.sym,-1): continue
        o,hi,lo,cl=ARR[r.sym];i=r.idx;entry=r.entry;risk=r.risk;sgn=1 if r.dir=='BUY' else -1
        tps=[entry+sgn*risk*x for x in rrs];hit=set();outcome=None;exit_i=min(len(cl)-1,i+max_hold);tp1_first=False
        for j in range(i,min(len(cl),i+max_hold)):
            stop=entry if (0 in hit and mode=='partial') else r.sl
            sl_hit=lo[j]<=stop if sgn>0 else hi[j]>=stop
            if sl_hit and 0 not in hit:
                outcome=-1.0;exit_i=j;break
            for k,tp in enumerate(tps):
                if (hi[j]>=tp if sgn>0 else lo[j]<=tp): hit.add(k)
            if 0 in hit: tp1_first=True
            if sl_hit and 0 in hit:
                outcome=0.5*rrs[0] if mode=='partial' else 0.0;exit_i=j;break
            if len(rrs)>1 and 1 in hit:
                outcome=(0.5*rrs[0]+0.5*rrs[1]) if mode=='partial' else float(rrs[1]);exit_i=j;break
            if len(rrs)==1 and 0 in hit:
                outcome=float(rrs[0]);exit_i=j;break
        if outcome is None:
            raw=sgn*(cl[exit_i]-entry)/risk
            outcome=(0.5*rrs[0]+0.5*max(raw,0)) if (0 in hit and mode=='partial') else raw
        trades.append(dict(sym=r.sym,time=r.time,R=float(outcome),hit=hit,tp1_first=tp1_first))
        busy[r.sym]=exit_i
    return trades
def stats(tr,label=''):
    if not tr: return dict(label=label,n=0,win=0,avgR=0,totalR=0,dd=0,tp1=0,tp2=0,tp3=0)
    R=np.array([t['R'] for t in tr]);eq=np.cumsum(R)
    return dict(label=label,n=len(R),win=100*(R>0).mean(),avgR=R.mean(),totalR=R.sum(),dd=(eq-np.maximum.accumulate(eq)).min(),
      tp1=100*np.mean([t['tp1_first'] for t in tr]),tp2=100*np.mean([1 in t['hit'] for t in tr]),tp3=100*np.mean([2 in t['hit'] for t in tr]))
def show(s): print(f"{s['label']:50s} n={s['n']:4d} win={s['win']:5.1f}% avgR={s['avgR']:+.3f} tot={s['totalR']:+7.1f} DD={s['dd']:6.1f} TP1={s['tp1']:.0f}% TP2={s['tp2']:.0f}% TP3={s['tp3']:.1f}%")
def filt(df,cfg):
    m=pd.Series(True,index=df.index)
    if cfg.get('session'): m&=df.hour.between(cfg['session'][0],cfg['session'][1]-1)
    if cfg.get('risk_atr'): m&=df.risk_atr.between(*cfg['risk_atr'])
    if cfg.get('adx'): m&=df.adx>=cfg['adx']
    if cfg.get('htf'): m&=df.htf_align
    if cfg.get('trend'): m&=df.trend_align
    if cfg.get('fvg'): m&=df.fvg
    if cfg.get('disp'): m&=df.disp>=cfg['disp']
    if cfg.get('rsi_band'):
        lo,hi=cfg['rsi_band'];m&=((df.dir=='BUY')&df.rsi.between(lo,hi))|((df.dir=='SELL')&df.rsi.between(100-hi,100-lo))
    if cfg.get('bos_max'): m&=df.bos_strength<=cfg['bos_max']
    return df[m].sort_values('time')

DATA={};ALL=[]
for _n,_s in SYMS.items():
    _df=fetch(_n,_s);_d,_rows=candidates(_n,_df);DATA[_n]=_d;ALL+=_rows
    print(_n,len(_df))
S=pd.DataFrame(ALL)
ARR={k:(v.Open.values,v.High.values,v.Low.values,v.Close.values) for k,v in DATA.items()}
CFG=dict(session=(7,17),risk_atr=(0.5,2.0),adx=15,htf=True,rsi_band=(50,75))
base=S[S.fam=='bos_tight']
def ev(cfg,rrs,label,fam='bos_tight'):
    b=S[S.fam==fam]
    show(stats(simulate(filt(b[b.time<CUT],cfg),rrs=rrs),label+' TRAIN'))
    show(stats(simulate(filt(b[b.time>=CUT],cfg),rrs=rrs),label+' TEST'))
    show(stats(simulate(filt(b,cfg),rrs=rrs),label+' ALL'))
print('ladders chosen cfg partial50')
for rrs in [(1,2,4),(0.5,1.5,3),(0.5,2,4),(0.75,2,4),(1,2,10),(0.5,1,2),(1,3,5)]:
    ev(CFG,rrs,f'rrs{rrs}')
print('\n90 hunt TPonly chosen')
for tp in [0.1,0.15,0.2,0.25,0.33,0.5,0.75,1.0]:
    ev(CFG,(tp,),f'TP{tp}')
print('\norig baseline partial 1/2/10 no filters')
ev({},(1,2,10),'orig',fam='orig')
print('\nwalkforward folds chosen 0.5/1.5/3 and 1/2/4')
b=base;t0,t1=b.time.min(),b.time.max();edges=[t0+(t1-t0)*i/3 for i in range(4)]
for rrs in [(0.5,1.5,3),(1,2,4)]:
 for i in range(3):
    g=filt(b[(b.time>=edges[i])&(b.time<edges[i+1])],CFG)
    show(stats(simulate(g,rrs=rrs),f'{rrs} fold{i+1} {edges[i].date()}..{edges[i+1].date()}'))
print('\nper pair chosen ALL 1/2/4')
sub=filt(base,CFG)
for sym,g in sub.groupby('sym'): show(stats(simulate(g.sort_values('time')),sym))
print('\ncost sensitivity: subtract 0.05R/trade from chosen ALL')
tr=simulate(sub);R=np.array([t['R'] for t in tr])-0.05
print(f"n={len(R)} win={100*(R>0).mean():.1f}% avgR={R.mean():+.3f} tot={R.sum():+.1f}")
