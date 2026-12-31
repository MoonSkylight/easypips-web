"use client";
/** FXDADY 24h YouTube live scene 1920x1080.
 * Chart background with Entry/SL/TP lines, signal card top-right,
 * rotates each active signal every 5 minutes (deterministic clock
 * rotation, survives restarts). ?symbol=XAU/USD pins, ?seconds=30 tests.
 * Real API candles/signals/ticks only; honest empty state. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLivePrices } from "../../lib/useLivePrices";
const API = process.env.NEXT_PUBLIC_API_URL || "https://easypips-api.onrender.com";
type Signal={id?:string;symbol?:string;direction?:string;entry?:number;sl?:number;tp1?:number;tp2?:number;tp3?:number;grade?:string;setupScore?:number;confidence?:number;status?:string;isProtected?:boolean;protectedLabel?:string;strategyName?:string;timeframe?:string};
type Candle={time:number;open:number;high:number;low:number;close:number};
const fmt=(v?:number,s="")=>v==null||!Number.isFinite(v)?"—":v.toFixed(s.includes("JPY")?3:/XAU|BTC/.test(s)?2:5);
export default function LiveOverlay(){
 const{ticks,live}=useLivePrices();
 const[signals,setSignals]=useState<Signal[]>([]);const[candles,setCandles]=useState<Candle[]>([]);
 const[err,setErr]=useState(false);const[now,setNow]=useState(()=>Date.now());
 const canvas=useRef<HTMLCanvasElement>(null);
 const q=typeof window!=="undefined"?new URLSearchParams(window.location.search):new URLSearchParams();
 const pin=q.get("symbol");const slot=Math.max(10,Number(q.get("seconds"))||300);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(t)},[]);
 useEffect(()=>{let dead=false;async function load(){try{
   const j=await fetch(`${API}/all-paid-signals`,{cache:"no-store"}).then(r=>r.json());
   const all:Signal[]=[...(j.aiSignals||[]),...(j.strategyASignals||[]),...(j.strategyCSignals||[]),...(j.goldScalpSignals||[])];
   const seen=new Set<string>(),uniq:Signal[]=[];
   for(const s of all){const k=s.id||`${s.symbol}-${s.direction}-${s.entry}`;
     if(!seen.has(k)&&s.entry!=null){seen.add(k);uniq.push(s)}}
   uniq.sort((a,b)=>(a.symbol==="XAU/USD"?-1:0)-(b.symbol==="XAU/USD"?-1:0));
   if(!dead){setSignals(pin?uniq.filter(s=>s.symbol===pin):uniq);setErr(false)}
 }catch{if(!dead)setErr(true)}}
 load();const t=setInterval(load,15000);return()=>{dead=true;clearInterval(t)}},[pin]);
 const idx=signals.length?Math.floor(now/1000/slot)%signals.length:0;
 const s=signals[idx];const remain=slot-Math.floor(now/1000)%slot;
 const sym=s?.symbol||"XAU/USD";const tick=ticks[sym];
 useEffect(()=>{if(!s)return;let dead=false;async function load(){try{
   const j=await fetch(`${API}/candles?symbol=${encodeURIComponent(sym)}&interval=${s?.timeframe||"15m"}`,{cache:"no-store"}).then(r=>r.json());
   if(!dead&&Array.isArray(j.candles))setCandles(j.candles.slice(-90));
 }catch{}}load();const t=setInterval(load,30000);return()=>{dead=true;clearInterval(t)}},[sym,s?.timeframe,s?.id]);
 useEffect(()=>{const c=canvas.current;if(!c)return;const x=c.getContext("2d");if(!x)return;
  const W=c.width,H=c.height;x.fillStyle="#faf9f6";x.fillRect(0,0,W,H);
  if(!candles.length||!s)return;
  const levels=[s.entry,s.sl,s.tp1,s.tp2,s.tp3,tick?.price].filter((v):v is number=>v!=null);
  let hi=Math.max(...candles.map(k=>k.high),...levels),lo=Math.min(...candles.map(k=>k.low),...levels);
  const pad=(hi-lo)*0.08||1;hi+=pad;lo-=pad;
  const L=30,R=W-150,T=150,B=H-110,y=(v:number)=>T+(hi-v)/(hi-lo)*(B-T);
  x.strokeStyle="#e9dfc9";x.fillStyle="#8a7d63";x.font="700 20px system-ui";
  for(let i=0;i<=6;i++){const v=lo+(hi-lo)*i/6,yy=y(v);x.beginPath();x.moveTo(L,yy);x.lineTo(R,yy);x.stroke();x.fillText(fmt(v,sym),R+12,yy+7)}
  const cw=(R-L)/candles.length;
  candles.forEach((k,i)=>{const cx=L+cw*i+cw/2,up=k.close>=k.open,col=up?"#0e7a46":"#c62828";
   x.strokeStyle=col;x.fillStyle=col;x.beginPath();x.moveTo(cx,y(k.high));x.lineTo(cx,y(k.low));x.stroke();
   x.fillRect(cx-cw*0.32,y(Math.max(k.open,k.close)),cw*0.64,Math.max(2,Math.abs(y(k.open)-y(k.close))))});
  const line=(v:number|undefined,label:string,col:string)=>{if(v==null)return;const yy=y(v);
   x.strokeStyle=col;x.lineWidth=3;x.setLineDash([14,9]);x.beginPath();x.moveTo(L,yy);x.lineTo(R,yy);x.stroke();x.setLineDash([]);x.lineWidth=1;
   x.fillStyle=col;x.fillRect(R+4,yy-18,142,36);x.fillStyle="#fff";x.font="900 20px system-ui";x.fillText(`${label} ${fmt(v,sym)}`,R+12,yy+7)};
  line(s.tp3,"TP3","#0e7a46");line(s.tp2,"TP2","#149a5c");line(s.tp1,"TP1","#2bb673");
  line(s.entry,"ENTRY","#92600a");line(s.sl,"SL","#c62828");
  if(tick){x.strokeStyle="#1a1710";x.setLineDash([3,6]);x.beginPath();x.moveTo(L,y(tick.price));x.lineTo(R,y(tick.price));x.stroke();x.setLineDash([])}
 },[candles,s,tick,sym]);
 const pl=useMemo(()=>{if(!s||!tick||s.entry==null||s.sl==null||s.entry===s.sl)return null;
  const d=s.direction==="BUY"?1:-1;return{r:(tick.price-s.entry)*d/Math.abs(s.entry-s.sl),pct:(tick.price-s.entry)*d/s.entry*100}},[s,tick]);
 const buy=s?.direction==="BUY";
 return(<main style={{position:"fixed",inset:0,zIndex:9999,overflow:"hidden",background:"#faf9f6",color:"#1a1710",fontFamily:"system-ui,sans-serif"}}>
  <canvas ref={canvas} width={1920} height={1080} style={{position:"absolute",inset:0,width:"100%",height:"100%"}}/>
  <header style={{position:"absolute",top:24,left:36,display:"flex",gap:16,alignItems:"center"}}>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src="/fxdady-logo.svg" alt="FXDADY" style={{height:76,objectFit:"contain"}}/>
   <div><div style={{fontSize:46,fontWeight:900,lineHeight:1}}>FX<span style={{color:"#92600a"}}>DADY</span>
    <span style={{marginLeft:14,background:"#c62828",color:"#fff",fontSize:22,padding:"5px 15px",borderRadius:999,verticalAlign:"middle"}}>LIVE 24/7</span></div>
   <div style={{fontSize:22,color:"#6e6455",fontWeight:700}}>Free Gold &amp; Forex Signals · {live?"live prices":"connecting"} · www.fxdady.com</div></div>
  </header>
  {s?(<article style={{position:"absolute",top:24,right:36,width:430,background:"rgba(255,255,255,.96)",border:"2px solid #e7d9b8",borderRadius:22,padding:"20px 24px",boxShadow:"0 16px 44px rgba(146,96,10,.18)"}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
    <strong style={{fontSize:40}}>{sym}</strong>
    <span style={{background:buy?"#0e7a46":"#c62828",color:"#fff",fontWeight:900,fontSize:28,padding:"5px 20px",borderRadius:999}}>{s.direction}</span></div>
   <div style={{fontSize:20,color:"#6e6455",fontWeight:700}}>{s.strategyName||"FXDADY"} · {s.timeframe||"15m"} · Grade {s.grade||"—"} · Setup Score {s.setupScore??s.confidence??"—"}/100{s.isProtected?` · ${s.protectedLabel||"Protected"}`:""}</div>
   <div style={{fontSize:38,fontWeight:900,margin:"8px 0",color:pl?(pl.r>=0?"#0e7a46":"#c62828"):"#6e6455"}}>
    {tick?fmt(tick.price,sym):"connecting…"}{pl&&<span style={{fontSize:26}}> {pl.r>=0?"+":""}{pl.r.toFixed(2)}R ({pl.pct>=0?"+":""}{pl.pct.toFixed(2)}%)</span>}</div>
   {([["ENTRY",s.entry,"#1a1710"],["STOP LOSS",s.sl,"#c62828"],["TP1",s.tp1,"#0e7a46"],["TP2",s.tp2,"#0e7a46"],["TP3",s.tp3,"#0e7a46"]] as const).map(([l,v,c])=>(
    <div key={l} style={{display:"flex",justifyContent:"space-between",fontSize:27,fontWeight:800,padding:"5px 0",borderTop:"1px solid #f0e8d5"}}>
     <span style={{color:"#6e6455"}}>{l}</span><span style={{color:c}}>{fmt(v,sym)}</span></div>))}
   <div style={{marginTop:12,fontSize:20,fontWeight:800,color:"#6e6455"}}>Signal {idx+1} of {signals.length} · next in {Math.floor(remain/60)}:{String(remain%60).padStart(2,"0")}</div>
   <div style={{height:8,background:"#f0e8d5",borderRadius:99,marginTop:6}}><div style={{height:"100%",width:`${(1-remain/slot)*100}%`,background:"#c99700",borderRadius:99}}/></div>
  </article>):(<p style={{position:"absolute",top:300,width:"100%",textAlign:"center",fontSize:38,fontWeight:900}}>
   {err?"Signal feed unavailable — retrying.":"Scanner watching — no active signal right now."}<br/>
   <span style={{fontSize:24,color:"#6e6455"}}>New setups appear automatically. No fake calls.</span></p>)}
  <footer style={{position:"absolute",left:36,right:36,bottom:20,display:"flex",justifyContent:"space-between",gap:30,fontSize:19,color:"#6e6455",fontWeight:700}}>
   <span>{signals.map((v,i)=><span key={v.id||i} style={{marginRight:18,color:i===idx?"#92600a":"#6e6455"}}>{v.symbol} {v.direction}</span>)}</span>
   <span>Educational only, not financial advice. High risk. @fxdadyofficial</span>
  </footer>
 </main>);
}
