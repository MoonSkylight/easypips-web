/* ================= FXDADY chart drawing tools =================
   TradingView-style drawing tools for the FXDADY premium chart, built on
   the open-source Lightweight Charts API (Apache-2.0). No TradingView
   Charting Library code or assets are used. Drawings are anchored to
   time/price through the chart's own coordinate conversion, rendered on a
   canvas overlay, and persisted per symbol in the visitor's browser
   (localStorage, fxdadyDrawingsV1:<symbol>). Host page provides globals:
   chart, chartEl, candleSeries, candles ({t,o,h,l,c}), tf (minutes). */
(function(){
"use strict";
var bar=document.getElementById('dt-bar');
var cv=document.getElementById('dt-canvas');
var tin=document.getElementById('dt-text-input');
if(!bar||!cv||!chartEl)return;
var stage=chartEl.parentElement;
var ctx=cv.getContext('2d');
var GOLD='#d4af37',INK='#17140e',PAPER='#fff8e6',GREEN='#26a69a',RED='#ef5350',BLUE='#5aa2ff';
var LSKEY='fxdadyDrawingsV1:XAU/USD';
var FIB_LEVELS=[0,0.236,0.382,0.5,0.618,0.786,1];
var TWO_PT={trend:1,ray:1,extended:1,fib:1,arrow:1,fibtz:1};
var MULTI_NEED={pitchfork:3,fibext:3,xabcd:5};
var NAMES={cursor:'Cursor',trend:'Trend Line',ray:'Ray',extended:'Extended Line',arrow:'Arrow',hline:'Horizontal Line',hray:'Horizontal Ray',vline:'Vertical Line',rect:'Rectangle',ellipse:'Ellipse',rrect:'Rotated Rectangle',curve:'Curve',brush:'Brush',text:'Text',callout:'Callout',note:'Anchored Note',icon:'Icons',fib:'Fib Retracement',pitchfork:'Pitchfork',fibext:'Trend-Based Fib Extension',fibchannel:'Fib Channel',fibtz:'Fib Time Zone',channel:'Parallel Channel',xabcd:'XABCD Pattern',long:'Long Position',short:'Short Position',measure:'Measure',zoom:'Zoom In',magnet:'Magnet (snap to OHLC)',stay:'Stay in drawing mode',lock:'Lock all drawings',eye:'Show / hide all drawings',trash:'Remove all drawings'};
function svgIcon(paths,fill){return '<svg viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';}
var ICONS={
 cursor:svgIcon('<path d="M12 2.8v5.2M12 16v5.2M2.8 12H8M16 12h5.2"/><circle cx="12" cy="12" r="1.7"/>'),
 trend:svgIcon('<path d="M7.2 16.8 16.8 7.2"/><circle cx="5.4" cy="18.6" r="2.2"/><circle cx="18.6" cy="5.4" r="2.2"/>'),
 ray:svgIcon('<path d="M7 17 18.8 5.2"/><path d="M13.4 5h5.6v5.6"/><circle cx="5.4" cy="18.6" r="2.2"/>'),
 extended:svgIcon('<path d="M2.8 20.8 21.2 3.2"/><circle cx="7.4" cy="16.4" r="2.2"/><circle cx="16.6" cy="7.6" r="2.2"/>'),
 hlines:svgIcon('<path d="M3.5 5.5h14.5M6 12h14.5M3.5 18.5h14.5"/><circle cx="20.2" cy="5.5" r="1.9"/><circle cx="3.8" cy="12" r="1.9"/><circle cx="20.2" cy="18.5" r="1.9"/>'),
 hline:svgIcon('<path d="M3 12h18"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>'),
 hray:svgIcon('<path d="M7.5 12H21"/><circle cx="5" cy="12" r="2.2"/>'),
 vline:svgIcon('<path d="M12 3v18"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>'),
 rect:svgIcon('<rect x="4" y="6.5" width="16" height="11" rx="1"/>'),
 ellipse:svgIcon('<ellipse cx="12" cy="12" rx="8.5" ry="5.8"/>'),
 brush:svgIcon('<path d="M5 19.5C4 14.5 7 8 12 6c3-1.2 7-1.2 7-1.2S18.5 9 17 12.2C15.2 16.2 11.2 19.5 5 19.5Z"/><path d="M5 19.5c2-4.2 5-7.4 9-9.4"/>'),
 text:svgIcon('<path d="M5 5.5h14M12 5.5v13"/>'),
 fib:svgIcon('<path d="M5.5 3.5v17M5.5 4.5H20M5.5 8.2H20M5.5 11.2H20M5.5 14.2H20M5.5 17.2H20M5.5 20H20"/>'),
 long:svgIcon('<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 12h16"/><path d="M12 15.8V8.8M9.5 11.2 12 8.7l2.5 2.5"/>'),
 short:svgIcon('<rect x="4" y="5" width="16" height="14" rx="1.5"/><path d="M4 12h16"/><path d="M12 8.2v7M9.5 12.8 12 15.3l2.5-2.5"/>'),
 measure:svgIcon('<g transform="rotate(-45 12 12)"><rect x="2.5" y="9" width="19" height="6" rx="1"/><path d="M7 9v3M11 9v3.8M15 9v3M19 9v3.8"/></g>'),
 arrow:svgIcon('<path d="M7 17 16.5 7.5"/><path d="M10.8 6.8h6.2v6.2"/><circle cx="5.2" cy="18.8" r="2"/><circle cx="18.8" cy="5.2" r="2"/>'),
 pitchfork:svgIcon('<circle cx="6" cy="4.5" r="2"/><circle cx="6" cy="19.5" r="2"/><circle cx="17.5" cy="9.5" r="2"/><path d="M7.6 6.2 15.6 8.7M7.6 17.8 15.6 10.3M6 6.5v11M17.5 9.5H21"/>'),
 fibext:svgIcon('<path d="M6.5 15.5 15.5 7M6.5 19.5h11"/><circle cx="5" cy="17" r="1.9"/><circle cx="17" cy="5.5" r="1.9"/><circle cx="5" cy="19.5" r="1.9"/><circle cx="19" cy="19.5" r="1.9"/>'),
 fibchannel:svgIcon('<path d="M8.5 4.5 20 7.5 15.5 19.5 4 16.5Z"/><path d="M6.8 9.2 18.2 12.2M5.4 12.8 16.8 15.8"/><circle cx="4" cy="16.5" r="1.9"/><circle cx="20" cy="7.5" r="1.9"/>'),
 fibtz:svgIcon('<path d="M5 3v18M5 3h13M5 21h13"/><path d="M15.5 7.6c.3 2.2 1 2.9 3.2 3.2-2.2.3-2.9 1-3.2 3.2-.3-2.2-1-2.9-3.2-3.2 2.2-.3 2.9-1 3.2-3.2Z"/>'),
 channel:svgIcon('<path d="M5 15 15 5"/><path d="M9 19 19 9"/><circle cx="5" cy="15" r="1.9"/><circle cx="15" cy="5" r="1.9"/><circle cx="9" cy="19" r="1.9"/><circle cx="19" cy="9" r="1.9"/>'),
 xabcd:svgIcon('<path d="M4 18.5 9 6l4 7 3.5-5L20 18"/><circle cx="4" cy="18.5" r="1.8"/><circle cx="9" cy="6" r="1.8"/><circle cx="13" cy="13" r="1.8"/><circle cx="16.5" cy="8" r="1.8"/><circle cx="20" cy="18" r="1.8"/>'),
 rrect:svgIcon('<path d="M12 3.5 20.5 12 12 20.5 3.5 12Z"/><circle cx="12" cy="3.5" r="1.6"/><circle cx="20.5" cy="12" r="1.6"/><circle cx="12" cy="20.5" r="1.6"/><circle cx="3.5" cy="12" r="1.6"/><circle cx="16.2" cy="7.8" r="1.3"/><circle cx="16.2" cy="16.2" r="1.3"/><circle cx="7.8" cy="16.2" r="1.3"/><circle cx="7.8" cy="7.8" r="1.3"/>'),
 curve:svgIcon('<path d="M4 18c4-1 4-9 8-10 3-.8 4 2 8-2"/><circle cx="4" cy="18" r="1.9"/><circle cx="12" cy="8.5" r="1.9"/><circle cx="20" cy="5.5" r="1.9"/>'),
 callout:svgIcon('<path d="M4 4.5h16v11H9.5L4 20z"/>'),
 note:svgIcon('<path d="M6.5 17.5 12.5 11.5"/><circle cx="5" cy="19" r="2"/><rect x="12" y="4.5" width="8.5" height="7" rx="1.6"/>'),
 smiley:svgIcon('<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/><path d="M8 14.5c1.2 1.4 2.6 2 4 2s2.8-.6 4-2"/>'),
 icon:svgIcon('<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="10" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.1" fill="currentColor" stroke="none"/><path d="M8 14.5c1.2 1.4 2.6 2 4 2s2.8-.6 4-2"/>'),
 longline:svgIcon('<path d="M6.5 7h13M6.5 17h13"/><circle cx="4.5" cy="7" r="1.9"/><circle cx="4.5" cy="17" r="1.9"/><path d="M19.5 7v5h-6"/>'),
 longF:svgIcon('<path d="M6.5 6.5h13M6.5 17.5h13"/><circle cx="4.5" cy="6.5" r="1.9"/><circle cx="4.5" cy="17.5" r="1.9"/><text x="12.2" y="14.8" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">L</text>'),
 shortF:svgIcon('<path d="M6.5 6.5h13M6.5 17.5h13"/><circle cx="4.5" cy="6.5" r="1.9"/><circle cx="4.5" cy="17.5" r="1.9"/><text x="12.2" y="14.8" font-size="7.5" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle">S</text>'),
 zoom:svgIcon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6"/>'),
 stay:svgIcon('<path d="M4.5 19.5l.8-3.7L15.7 5.4a1.9 1.9 0 0 1 2.7 2.7L8 18.5z"/><path d="M13.8 7.3l2.7 2.7"/>'),

 magnet:svgIcon('<path d="M6.5 4v6.2a5.5 5.5 0 0 0 11 0V4"/><path d="M6.5 4h3.6M13.9 4h3.6M6.5 7.8h3.6M13.9 7.8h3.6"/>'),
 lock:svgIcon('<rect x="5.5" y="10.5" width="13" height="9" rx="1.6"/><path d="M8.8 10.5V7.8a3.2 3.2 0 0 1 6.4 0v2.7"/><circle cx="12" cy="15" r="1.5" fill="currentColor" stroke="none"/>'),
 unlock:svgIcon('<rect x="5.5" y="10.5" width="13" height="9" rx="1.6"/><path d="M8.8 10.5V7.8a3.2 3.2 0 0 1 6.3-1"/><circle cx="12" cy="15" r="1.5" fill="currentColor" stroke="none"/>'),
 eye:svgIcon('<path d="M2.5 12C5 6 19 6 21.5 12 19 18 5 18 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
 eyeoff:svgIcon('<path d="M2.5 12C5 6 19 6 21.5 12 19 18 5 18 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 4l16 16"/>'),
 trash:svgIcon('<path d="M4 6.8h16M9.2 6.8V4.8h5.6v2M6.4 6.8l.9 12.4h9.4l.9-12.4M10 10.8v5.4M14 10.8v5.4"/>')
};
var GROUPS=[
 {slot:'trend',tools:['trend','ray','extended','arrow']},
 {slot:'lines',tools:['hline','hray','vline']},
 {slot:'fib',tools:['pitchfork','fib','fibext','fibchannel','xabcd']},
 {slot:'position',tools:['long','short']},
 {slot:'shapes',tools:['brush','rect','ellipse','rrect','curve']},
 {slot:'text',tools:['text','callout','note']}
];

/* ---------------- state + persistence ---------------- */
var state={tool:'cursor',groupTool:{trend:'trend',lines:'hline',fib:'pitchfork',position:'long',shapes:'brush',text:'text'},
 drawings:[],selected:-1,magnet:false,locked:false,hidden:false,
 draft:null,measure:null,drag:null,zoomRect:null,stay:true,dirty:1,defColor:GOLD,defWidth:2};
var idSeq=1;
function nid(){return 'd'+(Date.now().toString(36))+(idSeq++);}
function validDrawing(d){
 if(!d||typeof d!=='object'||typeof d.type!=='string')return false;
 var P=function(q){return q&&isFinite(q.t!==undefined?q.t:0)&&isFinite(q.p!==undefined?q.p:0);};
 switch(d.type){
  case 'trend':case 'ray':case 'extended':case 'rect':case 'ellipse':case 'fib':case 'arrow':case 'fibtz':return P(d.a)&&P(d.b);
  case 'channel':case 'fibchannel':return P(d.a)&&P(d.b)&&isFinite(d.off);
  case 'pitchfork':case 'fibext':return Array.isArray(d.pts)&&d.pts.length===3&&d.pts.every(P);
  case 'xabcd':return Array.isArray(d.pts)&&d.pts.length===5&&d.pts.every(P);
  case 'curve':return Array.isArray(d.pts)&&d.pts.length>1&&d.pts.every(P);
  case 'callout':return P(d.a)&&P(d.b)&&typeof d.text==='string';
  case 'note':return P(d.a)&&typeof d.text==='string';
  case 'icon':return P(d.a)&&typeof d.icon==='string'&&d.icon.length>0;
  case 'rrect':return P(d.a)&&P(d.b)&&!!d.off&&isFinite(d.off.dt)&&isFinite(d.off.dp);
  case 'hline':return isFinite(d.p);
  case 'hray':return P(d.a);
  case 'vline':return isFinite(d.t);
  case 'brush':return Array.isArray(d.pts)&&d.pts.length>1;
  case 'text':return P(d.a)&&typeof d.text==='string';
  case 'long':case 'short':return isFinite(d.t1)&&isFinite(d.t2)&&isFinite(d.entry)&&isFinite(d.target)&&isFinite(d.stop);
 }
 return false;
}
function saveDrawings(){try{localStorage.setItem(LSKEY,JSON.stringify({v:1,magnet:state.magnet,stay:state.stay,defColor:state.defColor,defWidth:state.defWidth,drawings:state.drawings}));}catch(e){}}
var PALETTE=['#f5d67b','#2962ff','#089981','#00c853','#f23645','#ff9800','#9c27b0','#787b86','#ffffff'];
function normStyle(d){if(typeof d.color!=='string'||PALETTE.indexOf(d.color)<0)delete d.color;
 if(!(d.width>=1&&d.width<=4))delete d.width;else d.width=Math.round(d.width);
 d.locked=!!d.locked;return d;}
function loadDrawings(){try{var raw=localStorage.getItem(LSKEY);if(!raw)return;var j=JSON.parse(raw);
 if(j&&Array.isArray(j.drawings))state.drawings=j.drawings.filter(validDrawing).map(normStyle);
 if(j&&PALETTE.indexOf(j.defColor)>=0)state.defColor=j.defColor;
 if(j&&j.defWidth>=1&&j.defWidth<=4)state.defWidth=Math.round(j.defWidth);
 state.magnet=!!(j&&j.magnet);
 if(j&&typeof j.stay==='boolean')state.stay=j.stay;}catch(e){state.drawings=[];}}
loadDrawings();
function dCol(d){return (d&&d.color)||state.defColor||GOLD;}
function dWid(d,sel){var w=(d&&d.width)||state.defWidth||2;return w+(sel?0.6:0);}
function hexA(hex,a){var n=parseInt(hex.slice(1),16);return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')';}

/* ---------------- coordinate conversion ---------------- */
var W=0,H=0;
function ready(){return !!(chart&&candleSeries&&candles&&candles.length);}
function plotW(){try{var w=chart.timeScale().width();return w>0?w:W;}catch(e){return W;}}
function plotH(){try{var tbl=chartEl.querySelector('table');if(tbl&&tbl.rows&&tbl.rows[0]&&tbl.rows[0].clientHeight>50)return tbl.rows[0].clientHeight;}catch(e){}return Math.max(50,H-26);}
function barStep(){if(candles.length>1)return candles[1].t-candles[0].t;return (typeof tf==='number'?tf:15)*60;}
function timeToLogical(t){var n=candles.length;if(!n)return null;var step=barStep();
 if(t<=candles[0].t)return (t-candles[0].t)/step;
 if(t>=candles[n-1].t)return (n-1)+(t-candles[n-1].t)/step;
 var lo=0,hi=n-1;while(hi-lo>1){var mid=(lo+hi)>>1;if(candles[mid].t<=t)lo=mid;else hi=mid;}
 var span=candles[hi].t-candles[lo].t||step;return lo+(t-candles[lo].t)/span;}
function logicalToTime(L){var n=candles.length;if(!n)return 0;var step=barStep();
 if(L<=0)return Math.round(candles[0].t+L*step);
 if(L>=n-1)return Math.round(candles[n-1].t+(L-(n-1))*step);
 var i=Math.floor(L),f=L-i;return Math.round(candles[i].t+(candles[i+1].t-candles[i].t)*f);}
function T2X(t){if(!ready())return null;var x=null;try{x=chart.timeScale().timeToCoordinate(t);}catch(e){}
 if(x!=null&&isFinite(x))return x;var L=timeToLogical(t);if(L==null)return null;
 try{return chart.timeScale().logicalToCoordinate(L);}catch(e){return null;}}
function X2T(x){if(!ready())return null;var t=null;try{t=chart.timeScale().coordinateToTime(x);}catch(e){}
 if(typeof t==='number'&&isFinite(t))return t;var L=null;try{L=chart.timeScale().coordinateToLogical(x);}catch(e){}
 if(L==null)return null;return logicalToTime(L);}
function P2Y(p){if(!ready())return null;var y=null;try{y=candleSeries.priceToCoordinate(p);}catch(e){}return (y!=null&&isFinite(y))?y:null;}
function Y2P(y){if(!ready())return null;var p=null;try{p=candleSeries.coordinateToPrice(y);}catch(e){}return (p!=null&&isFinite(p))?p:null;}
function snapTime(t){var n=candles.length;if(!n||t==null)return t;var step=barStep();
 if(t>=candles[n-1].t)return candles[n-1].t+Math.round((t-candles[n-1].t)/step)*step;
 if(t<=candles[0].t)return candles[0].t+Math.round((t-candles[0].t)/step)*step;
 var L=timeToLogical(t);if(L==null)return t;var i=Math.round(L);i=Math.max(0,Math.min(n-1,i));return candles[i].t;}
function snapPoint(t,p){var out={t:snapTime(t),p:p};if(state.magnet&&out.t!=null&&p!=null){
 var L=timeToLogical(out.t);if(L!=null){var i=Math.round(L);i=Math.max(0,Math.min(candles.length-1,i));var b=candles[i];
  var cand=[b.o,b.h,b.l,b.c],best=cand[0],bd=Infinity;for(var k=0;k<4;k++){var dd=Math.abs(cand[k]-p);if(dd<bd){bd=dd;best=cand[k];}}out.p=best;}}
 return out;}
function fmtP(v){return (v==null||!isFinite(v))?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function fmtPct(v){return (v>=0?'+':'')+v.toFixed(2)+'%';}
function spanText(sec){sec=Math.abs(Math.round(sec));var d=Math.floor(sec/86400),h=Math.floor(sec%86400/3600),m=Math.floor(sec%3600/60);
 if(d)return d+'d '+h+'h';if(h)return h+'h '+m+'m';return m+'m';}

/* ---------------- canvas sizing ---------------- */
function fit(){var w=chartEl.clientWidth,h=chartEl.clientHeight;if(!w||!h)return;
 var dpr=window.devicePixelRatio||1;
 cv.style.left=chartEl.offsetLeft+'px';cv.style.top=chartEl.offsetTop+'px';
 cv.style.width=w+'px';cv.style.height=h+'px';
 var wp=Math.round(w*dpr),hp=Math.round(h*dpr);
 if(cv.width!==wp||cv.height!==hp){cv.width=wp;cv.height=hp;}
 ctx.setTransform(dpr,0,0,dpr,0,0);W=w;H=h;
 bar.style.top=chartEl.offsetTop+'px';bar.style.height=Math.max(h,bar.scrollHeight)+'px';layoutFloat();}
if(window.ResizeObserver){try{new ResizeObserver(function(){fit();state.dirty++;}).observe(chartEl);}catch(e){}}
window.addEventListener('resize',function(){fit();state.dirty++;});

/* ---------------- drawing render ---------------- */
function rr(x,y,w,h,r){ctx.beginPath();if(ctx.roundRect){ctx.roundRect(x,y,w,h,r);}else{ctx.rect(x,y,w,h);}}
function seg(x1,y1,x2,y2){ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
function dot(x,y,r,col){ctx.beginPath();ctx.arc(x,y,r||3,0,6.2832);ctx.fillStyle=col||GOLD;ctx.fill();}
function handle(x,y){ctx.beginPath();ctx.arc(x,y,4.6,0,6.2832);ctx.fillStyle=PAPER;ctx.fill();ctx.lineWidth=1.6;ctx.strokeStyle=INK;ctx.stroke();}
function ptXY(p){if(!p)return null;var x=T2X(p.t),y=P2Y(p.p);if(x==null||y==null)return null;return {x:x,y:y};}
function axisTag(y,price,bg,fg){var pw=plotW(),aw=W-pw;if(aw<34||y==null)return;
 ctx.fillStyle=bg;rr(pw+1,y-9,aw-2,18,4);ctx.fill();
 ctx.fillStyle=fg;ctx.font='700 10px Inter,system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(fmtP(price),pw+aw/2,y+0.5);ctx.textAlign='left';}
function rayEnd(A,B){var dx=B.x-A.x,dy=B.y-A.y;if(!dx&&!dy)return {x:B.x,y:B.y};
 var pw=plotW(),ph=plotH(),best=null,bs=Infinity,s;
 if(dx>0){s=(pw-A.x)/dx;if(s>0&&s<bs){bs=s;best={x:pw,y:A.y+dy*s};}}
 if(dx<0){s=(0-A.x)/dx;if(s>0&&s<bs){bs=s;best={x:0,y:A.y+dy*s};}}
 if(dy>0){s=(ph-A.y)/dy;if(s>0&&s<bs){bs=s;best={x:A.x+dx*s,y:ph};}}
 if(dy<0){s=(0-A.y)/dy;if(s>0&&s<bs){bs=s;best={x:A.x+dx*s,y:0};}}
 return best||{x:B.x,y:B.y};}
function styleLine(sel,draft,d){ctx.strokeStyle=dCol(d);ctx.lineWidth=dWid(d,sel);ctx.setLineDash(draft?[6,5]:[]);}
function drawTwoPt(d,sel,draft){var A=ptXY(d.a),B=ptXY(d.b);if(!A||!B)return;styleLine(sel,draft,d);
 if(d.type==='trend'){seg(A.x,A.y,B.x,B.y);}
 else if(d.type==='arrow'){seg(A.x,A.y,B.x,B.y);ctx.setLineDash([]);drawArrowHead(A,B,dCol(d));}
 else if(d.type==='ray'){var e=rayEnd(A,B);seg(A.x,A.y,e.x,e.y);ctx.setLineDash([]);dot(A.x,A.y,3,dCol(d));}
 else if(d.type==='extended'){var e1=rayEnd(B,A),e2=rayEnd(A,B);seg(e1.x,e1.y,e2.x,e2.y);}
 else if(d.type==='fib'){ctx.setLineDash([]);drawFibBody(d,sel);}
 else if(d.type==='fibtz'){ctx.setLineDash([]);drawFibtzBody(d);}
 if(sel){handle(A.x,A.y);handle(B.x,B.y);}ctx.setLineDash([]);}
function drawFibBody(d,sel){var A=ptXY(d.a),B=ptXY(d.b);if(!A||!B)return;var pw=plotW();
 var x1=Math.min(A.x,B.x);var fc=dCol(d),fw=dWid(d,false)/2;
 ctx.font='600 10px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 for(var i=0;i<FIB_LEVELS.length;i++){var lv=FIB_LEVELS[i];var price=d.a.p+(d.b.p-d.a.p)*lv;var y=P2Y(price);if(y==null)continue;
  ctx.strokeStyle=(lv===0||lv===1)?hexA(fc,.95):hexA(fc,.55);ctx.lineWidth=((lv===0||lv===1)?1.6:1.1)*fw;
  seg(x1,y,pw,y);
  ctx.fillStyle='rgba(13,11,7,.82)';var label=lv+' ('+fmtP(price)+')';var tw=ctx.measureText(label).width;
  rr(x1+3,y-8,tw+8,16,4);ctx.fill();ctx.fillStyle=fc;ctx.fillText(label,x1+7,y+0.5);}
 ctx.strokeStyle=hexA(fc,.35);ctx.lineWidth=1;ctx.setLineDash([4,4]);seg(A.x,A.y,B.x,B.y);ctx.setLineDash([]);
 axisTag(P2Y(d.a.p),d.a.p,'rgba(13,11,7,.88)',fc);axisTag(P2Y(d.b.p),d.b.p,'rgba(13,11,7,.88)',fc);}
/* ---------------- v127: extra drawing bodies ---------------- */
function drawArrowHead(A,B,col){var ang=Math.atan2(B.y-A.y,B.x-A.x),L=11;
 ctx.strokeStyle=col;ctx.lineWidth=2;ctx.beginPath();
 ctx.moveTo(B.x,B.y);ctx.lineTo(B.x-L*Math.cos(ang-0.42),B.y-L*Math.sin(ang-0.42));
 ctx.moveTo(B.x,B.y);ctx.lineTo(B.x-L*Math.cos(ang+0.42),B.y-L*Math.sin(ang+0.42));ctx.stroke();}
function drawFibtzBody(d){var ax=T2X(d.a.t),bx=T2X(d.b.t);if(ax==null||bx==null)return;var unit=bx-ax;if(!unit)return;
 var fc=dCol(d),ph=plotH(),pw=plotW(),ks=[0,1,2,3,5,8,13,21];
 ctx.font='600 9.5px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 for(var i=0;i<ks.length;i++){var x=ax+unit*ks[i];if(x>pw+24)break;if(x<-24)continue;
  ctx.strokeStyle=hexA(fc,i<2?.9:.5);ctx.lineWidth=(i<2?1.5:1.1)*Math.max(1,dWid(d,false)/2);seg(x,0,x,ph);
  var lb=String(ks[i]),tw=ctx.measureText(lb).width;
  ctx.fillStyle='rgba(13,11,7,.85)';rr(x+2,3,tw+6,14,3);ctx.fill();ctx.fillStyle=fc;ctx.fillText(lb,x+5,10.5);}
 axisTag(P2Y(d.a.p),d.a.p,'rgba(13,11,7,.88)',fc);}
function chanScreen(d,lv){return [ptXY({t:d.a.t,p:d.a.p+d.off*lv}),ptXY({t:d.b.t,p:d.b.p+d.off*lv})];}
function drawChannelBody(d,sel,fib){var fc=dCol(d);
 var e0=chanScreen(d,0),e1=chanScreen(d,1);if(!e0[0]||!e0[1]||!e1[0]||!e1[1])return;
 ctx.fillStyle=hexA(fc,.06);ctx.beginPath();ctx.moveTo(e0[0].x,e0[0].y);ctx.lineTo(e0[1].x,e0[1].y);ctx.lineTo(e1[1].x,e1[1].y);ctx.lineTo(e1[0].x,e1[0].y);ctx.closePath();ctx.fill();
 var lvls=fib?FIB_LEVELS:[0,0.5,1];
 ctx.font='600 9.5px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 for(var i=0;i<lvls.length;i++){var lv=lvls[i],e=chanScreen(d,lv);if(!e[0]||!e[1])continue;
  var edge=(lv===0||lv===1);
  ctx.strokeStyle=hexA(fc,edge?.95:(fib?.5:.45));ctx.lineWidth=edge?dWid(d,sel):1.1;ctx.setLineDash(!fib&&lv===0.5?[5,4]:[]);
  seg(e[0].x,e[0].y,e[1].x,e[1].y);ctx.setLineDash([]);
  if(fib){ctx.fillStyle='rgba(13,11,7,.82)';var lb=String(lv),tw=ctx.measureText(lb).width;rr(e[0].x+3,e[0].y-7,tw+6,13,3);ctx.fill();ctx.fillStyle=fc;ctx.fillText(lb,e[0].x+6,e[0].y+0.5);}}
 if(sel){handle(e0[0].x,e0[0].y);handle(e0[1].x,e0[1].y);handle((e1[0].x+e1[1].x)/2,(e1[0].y+e1[1].y)/2);}}
function drawPitchforkBody(d,sel){if(!d.pts)return;var fc=dCol(d);
 if(d.pts.length===2){var A0=ptXY(d.pts[0]),B0=ptXY(d.pts[1]);if(A0&&B0){ctx.strokeStyle=hexA(fc,.6);ctx.lineWidth=1.2;ctx.setLineDash([5,4]);seg(A0.x,A0.y,B0.x,B0.y);ctx.setLineDash([]);}return;}
 if(d.pts.length<3)return;
 var A=ptXY(d.pts[0]),B=ptXY(d.pts[1]),C=ptXY(d.pts[2]);if(!A||!B||!C)return;
 var M={x:(B.x+C.x)/2,y:(B.y+C.y)/2},dir={x:M.x-A.x,y:M.y-A.y};
 ctx.strokeStyle=fc;ctx.lineWidth=dWid(d,sel);ctx.setLineDash([]);
 var eM=rayEnd(A,M);seg(A.x,A.y,eM.x,eM.y);
 var b1=rayEnd(B,{x:B.x-dir.x,y:B.y-dir.y}),b2=rayEnd(B,{x:B.x+dir.x,y:B.y+dir.y});seg(b1.x,b1.y,b2.x,b2.y);
 var c1=rayEnd(C,{x:C.x-dir.x,y:C.y-dir.y}),c2=rayEnd(C,{x:C.x+dir.x,y:C.y+dir.y});seg(c1.x,c1.y,c2.x,c2.y);
 ctx.strokeStyle=hexA(fc,.5);ctx.lineWidth=1.1;seg(B.x,B.y,C.x,C.y);
 dot(A.x,A.y,3,fc);dot(B.x,B.y,3,fc);dot(C.x,C.y,3,fc);
 if(sel){handle(A.x,A.y);handle(B.x,B.y);handle(C.x,C.y);}}
function drawFibextBody(d,sel){if(!d.pts)return;var fc=dCol(d);
 if(d.pts.length===2){var A0=ptXY(d.pts[0]),B0=ptXY(d.pts[1]);if(A0&&B0){ctx.strokeStyle=hexA(fc,.6);ctx.lineWidth=1.2;ctx.setLineDash([5,4]);seg(A0.x,A0.y,B0.x,B0.y);ctx.setLineDash([]);}return;}
 if(d.pts.length<3)return;
 var A=ptXY(d.pts[0]),B=ptXY(d.pts[1]),C=ptXY(d.pts[2]);if(!A||!B||!C)return;
 var range=d.pts[1].p-d.pts[0].p,pw=plotW();
 ctx.strokeStyle=hexA(fc,.35);ctx.lineWidth=1;ctx.setLineDash([4,4]);seg(A.x,A.y,B.x,B.y);seg(B.x,B.y,C.x,C.y);ctx.setLineDash([]);
 var LV=[0,0.236,0.382,0.5,0.618,0.786,1,1.272,1.414,1.618];
 ctx.font='600 10px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 for(var i=0;i<LV.length;i++){var price=d.pts[2].p+range*LV[i],y=P2Y(price);if(y==null)continue;
  ctx.strokeStyle=(LV[i]===0||LV[i]===1)?hexA(fc,.95):hexA(fc,.55);ctx.lineWidth=((LV[i]===0||LV[i]===1)?1.6:1.1)*Math.max(1,dWid(d,false)/2);
  seg(C.x,y,pw,y);
  var lb=LV[i]+' ('+fmtP(price)+')',tw=ctx.measureText(lb).width;
  ctx.fillStyle='rgba(13,11,7,.82)';rr(C.x+3,y-8,tw+8,16,4);ctx.fill();ctx.fillStyle=fc;ctx.fillText(lb,C.x+7,y+0.5);}
 if(sel){handle(A.x,A.y);handle(B.x,B.y);handle(C.x,C.y);}}
function smoothPath(P){ctx.beginPath();ctx.moveTo(P[0].x,P[0].y);
 if(P.length===2){ctx.lineTo(P[1].x,P[1].y);return;}
 for(var i=1;i<P.length-1;i++){var mx=(P[i].x+P[i+1].x)/2,my=(P[i].y+P[i+1].y)/2;ctx.quadraticCurveTo(P[i].x,P[i].y,mx,my);}
 ctx.lineTo(P[P.length-1].x,P[P.length-1].y);}
function drawCurveBody(d,sel){if(!d.pts)return;var P=[],i,q;
 for(i=0;i<d.pts.length;i++){q=ptXY(d.pts[i]);if(q)P.push(q);}
 if(!P.length)return;var fc=dCol(d);
 if(P.length===1){dot(P[0].x,P[0].y,3,fc);return;}
 ctx.strokeStyle=fc;ctx.lineWidth=dWid(d,sel);ctx.lineJoin='round';ctx.lineCap='round';smoothPath(P);ctx.stroke();
 if(sel)for(i=0;i<P.length;i++)handle(P[i].x,P[i].y);}
function drawXabcdBody(d,sel){if(!d.pts||d.pts.length<2)return;var P=[],i,q;
 for(i=0;i<d.pts.length;i++){q=ptXY(d.pts[i]);if(q)P.push(q);}
 if(P.length<2)return;var fc=dCol(d),LB=['X','A','B','C','D'];
 if(P.length>=5){ctx.fillStyle=hexA(fc,.08);
  ctx.beginPath();ctx.moveTo(P[0].x,P[0].y);ctx.lineTo(P[1].x,P[1].y);ctx.lineTo(P[2].x,P[2].y);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(P[2].x,P[2].y);ctx.lineTo(P[3].x,P[3].y);ctx.lineTo(P[4].x,P[4].y);ctx.closePath();ctx.fill();}
 ctx.strokeStyle=fc;ctx.lineWidth=dWid(d,sel);ctx.setLineDash([]);
 for(i=0;i<P.length-1;i++)seg(P[i].x,P[i].y,P[i+1].x,P[i+1].y);
 ctx.font='700 10px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 for(i=0;i<P.length;i++){dot(P[i].x,P[i].y,3,fc);ctx.fillStyle=fc;ctx.fillText(LB[i]||'',P[i].x+5,P[i].y-8);
  if(sel)handle(P[i].x,P[i].y);}}
function calloutGeom(d){ctx.font='700 12px Inter,system-ui,sans-serif';var tw=ctx.measureText(d.text||'').width;return {bw:Math.max(30,tw+18),bh:24};}
function drawCalloutBody(d,sel){var A=ptXY(d.a),B=ptXY(d.b);if(!A||!B)return;var fc=dCol(d),g=calloutGeom(d);
 ctx.strokeStyle=hexA(fc,.8);ctx.lineWidth=1.3;seg(B.x,B.y,A.x,A.y);dot(A.x,A.y,3,fc);
 ctx.fillStyle='rgba(13,11,7,.94)';rr(B.x-g.bw/2,B.y-g.bh/2,g.bw,g.bh,6);ctx.fill();
 ctx.strokeStyle=sel?fc:hexA(fc,.6);ctx.lineWidth=1.2;rr(B.x-g.bw/2,B.y-g.bh/2,g.bw,g.bh,6);ctx.stroke();
 ctx.fillStyle=fc;ctx.font='700 12px Inter,system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(d.text||'',B.x,B.y+0.5);ctx.textAlign='left';
 if(sel){handle(A.x,A.y);handle(B.x,B.y);}}
function noteGeom(d){var A=ptXY(d.a);if(!A)return null;
 ctx.font='700 12px Inter,system-ui,sans-serif';var tw=ctx.measureText(d.text||'').width,bw=tw+16,bh=22;
 var bx=A.x+58,by=A.y-32;
 if(bx+bw/2>plotW())bx=A.x-58;if(by-bh/2<2)by=A.y+32;
 return {A:A,bx:bx,by:by,bw:bw,bh:bh};}
function drawNoteBody(d,sel){var g=noteGeom(d);if(!g)return;var fc=dCol(d),A=g.A;
 ctx.strokeStyle=hexA(fc,.75);ctx.lineWidth=1.2;seg(A.x,A.y,g.bx,g.by);dot(A.x,A.y,3,fc);
 ctx.fillStyle='rgba(13,11,7,.92)';rr(g.bx-g.bw/2,g.by-g.bh/2,g.bw,g.bh,6);ctx.fill();
 ctx.strokeStyle=sel?fc:hexA(fc,.55);ctx.lineWidth=1;rr(g.bx-g.bw/2,g.by-g.bh/2,g.bw,g.bh,6);ctx.stroke();
 ctx.fillStyle=fc;ctx.font='700 12px Inter,system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(d.text||'',g.bx,g.by+0.5);ctx.textAlign='left';
 if(sel)handle(A.x,A.y);}
function drawIconBody(d,sel){var A=ptXY(d.a);if(!A)return;
 ctx.font='20px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(d.icon||'',A.x,A.y+1);ctx.textAlign='left';
 if(sel){ctx.strokeStyle=dCol(d);ctx.lineWidth=1.2;ctx.setLineDash([4,3]);ctx.strokeRect(A.x-14,A.y-14,28,28);ctx.setLineDash([]);handle(A.x,A.y);}}
function rrectCorners(d){var A={t:d.a.t,p:d.a.p},B={t:d.b.t,p:d.b.p},C={t:d.b.t+d.off.dt,p:d.b.p+d.off.dp},D={t:d.a.t+d.off.dt,p:d.a.p+d.off.dp};
 return [ptXY(A),ptXY(B),ptXY(C),ptXY(D)];}
function drawRrectBody(d,sel){var P=rrectCorners(d);if(P.some(function(q){return !q;}))return;var fc=dCol(d),i;
 ctx.fillStyle=hexA(fc,.08);ctx.beginPath();ctx.moveTo(P[0].x,P[0].y);for(i=1;i<4;i++)ctx.lineTo(P[i].x,P[i].y);ctx.closePath();ctx.fill();
 ctx.strokeStyle=fc;ctx.lineWidth=dWid(d,sel);ctx.stroke();
 if(sel)for(i=0;i<4;i++)handle(P[i].x,P[i].y);}
function drawZoomRect(){var z=state.zoomRect;if(!z)return;
 var x=Math.min(z.x1,z.x2),y=Math.min(z.y1,z.y2),w=Math.abs(z.x2-z.x1),h=Math.abs(z.y2-z.y1);
 ctx.fillStyle='rgba(90,162,255,.10)';ctx.fillRect(x,y,w,h);
 ctx.strokeStyle=BLUE;ctx.lineWidth=1.3;ctx.strokeRect(x,y,w,h);}
function pip(x,y,P){var inside=false,i,j;for(i=0,j=P.length-1;i<P.length;j=i++){var xi=P[i].x,yi=P[i].y,xj=P[j].x,yj=P[j].y;
 if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))inside=!inside;}return inside;}
function draftRenderObj(dr){var o={type:dr.type},k;for(k in dr)o[k]=dr[k];
 if(dr.pts)o.pts=dr.hover?dr.pts.concat([dr.hover]):dr.pts.slice();return o;}

function drawShape(d,sel,draft){var A=ptXY(d.a),B=ptXY(d.b);if(!A||!B)return;
 var x=Math.min(A.x,B.x),y=Math.min(A.y,B.y),w=Math.abs(B.x-A.x),h=Math.abs(B.y-A.y);
 ctx.fillStyle=hexA(dCol(d),.08);styleLine(sel,draft,d);
 if(d.type==='rect'){ctx.beginPath();ctx.rect(x,y,w,h);ctx.fill();ctx.stroke();}
 else{ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,Math.max(w/2,0.6),Math.max(h/2,0.6),0,0,6.2832);ctx.fill();ctx.stroke();}
 ctx.setLineDash([]);if(sel){handle(A.x,A.y);handle(B.x,B.y);}}
function drawPosBody(d,sel){var x1=T2X(d.t1),x2=T2X(d.t2);if(x1==null||x2==null)return;
 if(x2<x1){var t0=x1;x1=x2;x2=t0;}
 var yE=P2Y(d.entry),yT=P2Y(d.target),yS=P2Y(d.stop);if(yE==null||yT==null||yS==null)return;
 ctx.fillStyle='rgba(38,166,154,.18)';ctx.fillRect(x1,Math.min(yE,yT),x2-x1,Math.abs(yT-yE));
 ctx.fillStyle='rgba(239,83,80,.18)';ctx.fillRect(x1,Math.min(yE,yS),x2-x1,Math.abs(yS-yE));
 ctx.lineWidth=dWid(d,sel);
 ctx.strokeStyle=GREEN;seg(x1,yT,x2,yT);ctx.strokeStyle=RED;seg(x1,yS,x2,yS);
 ctx.strokeStyle=hexA(dCol(d),.9);ctx.setLineDash([5,4]);seg(x1,yE,x2,yE);ctx.setLineDash([]);
 axisTag(yT,d.target,'#14532d','#a7f3c9');axisTag(yS,d.stop,'#5f1d1d','#fecaca');axisTag(yE,d.entry,'rgba(13,11,7,.88)',dCol(d));
 var reward=Math.abs(d.target-d.entry),risk=Math.abs(d.entry-d.stop);
 var rrTxt='R:R '+(risk>0?(reward/risk).toFixed(2):'—');
 var tPct=d.entry?Math.abs(d.target-d.entry)/Math.abs(d.entry)*100:0;
 var sPct=d.entry?Math.abs(d.stop-d.entry)/Math.abs(d.entry)*100:0;
 ctx.font='700 10.5px Inter,system-ui,sans-serif';ctx.textBaseline='middle';
 var l1='Target '+fmtP(d.target)+' (+'+tPct.toFixed(2)+'%)';
 var l2='Stop '+fmtP(d.stop)+' (-'+sPct.toFixed(2)+'%)';
 ctx.fillStyle='#a7f3c9';ctx.fillText(l1,x1+6,Math.min(yE,yT)+10);
 ctx.fillStyle='#fecaca';ctx.fillText(l2,x1+6,Math.max(yE,yS)-10);
 var rw=ctx.measureText(rrTxt).width+12;ctx.fillStyle='rgba(13,11,7,.88)';rr(x1+4,yE-19,rw,16,4);ctx.fill();
 ctx.strokeStyle=hexA(dCol(d),.5);ctx.lineWidth=1;rr(x1+4,yE-19,rw,16,4);ctx.stroke();
 ctx.fillStyle=dCol(d);ctx.fillText(rrTxt,x1+10,yE-10.5);
 if(sel){var mx=(x1+x2)/2;handle(mx,yT);handle(mx,yS);handle(x1,yE);handle(x2,yE);}}
function drawMeasure(m){var A=ptXY(m.a),B=ptXY(m.b);if(!A||!B)return;
 var x=Math.min(A.x,B.x),y=Math.min(A.y,B.y),w=Math.abs(B.x-A.x),h=Math.abs(B.y-A.y);
 ctx.fillStyle='rgba(90,162,255,.10)';ctx.fillRect(x,y,w,h);
 ctx.strokeStyle=BLUE;ctx.lineWidth=1.4;ctx.strokeRect(x,y,w,h);
 var dp=m.b.p-m.a.p,pct=m.a.p?dp/m.a.p*100:0;
 var LA=timeToLogical(m.a.t),LB=timeToLogical(m.b.t);
 var bars=(LA!=null&&LB!=null)?Math.abs(Math.round(LB-LA)):0;
 var l1=(dp>=0?'+':'')+fmtP(dp)+' ('+fmtPct(pct)+')';
 var l2=bars+' bars · '+spanText(m.b.t-m.a.t);
 ctx.font='700 11px Inter,system-ui,sans-serif';
 var tw=Math.max(ctx.measureText(l1).width,ctx.measureText(l2).width)+16;
 var cx=Math.max(2,Math.min(W-tw-2,(A.x+B.x)/2-tw/2)),cy=Math.max(2,(A.y+B.y)/2-19);
 ctx.fillStyle='rgba(13,11,7,.92)';rr(cx,cy,tw,38,7);ctx.fill();
 ctx.strokeStyle='rgba(90,162,255,.65)';ctx.lineWidth=1;rr(cx,cy,tw,38,7);ctx.stroke();
 ctx.fillStyle='#dbeafe';ctx.textBaseline='middle';ctx.fillText(l1,cx+8,cy+10);ctx.fillText(l2,cx+8,cy+27);}
function drawOne(d,sel,draft){if(!d)return;
 switch(d.type){
  case 'trend':case 'ray':case 'extended':case 'fib':case 'arrow':case 'fibtz':drawTwoPt(d,sel,draft);break;
  case 'rect':case 'ellipse':drawShape(d,sel,draft);break;
  case 'hline':{var y=P2Y(d.p);if(y==null)break;styleLine(sel,false,d);seg(0,y,plotW(),y);axisTag(y,d.p,'rgba(13,11,7,.88)',dCol(d));ctx.setLineDash([]);break;}
  case 'hray':{var A=ptXY(d.a);if(!A)break;styleLine(sel,false,d);seg(A.x,A.y,plotW(),A.y);ctx.setLineDash([]);dot(A.x,A.y,3,dCol(d));axisTag(A.y,d.a.p,'rgba(13,11,7,.88)',dCol(d));break;}
  case 'vline':{var x=T2X(d.t);if(x==null)break;styleLine(sel,false,d);seg(x,0,x,plotH());ctx.setLineDash([]);break;}
  case 'brush':{ctx.strokeStyle=dCol(d);ctx.lineWidth=dWid(d,sel);ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
   var started=false;for(var i=0;i<d.pts.length;i++){var q=ptXY(d.pts[i]);if(!q)continue;
    if(!started){ctx.moveTo(q.x,q.y);started=true;}else ctx.lineTo(q.x,q.y);}ctx.stroke();break;}
  case 'text':{var A2=ptXY(d.a);if(!A2)break;ctx.font='700 12px Inter,system-ui,sans-serif';
   var twd=ctx.measureText(d.text||'').width;
   ctx.fillStyle=sel?'rgba(58,47,20,.95)':'rgba(13,11,7,.88)';rr(A2.x-3,A2.y-11,twd+14,22,6);ctx.fill();
   ctx.strokeStyle=sel?dCol(d):hexA(dCol(d),.55);ctx.lineWidth=1;rr(A2.x-3,A2.y-11,twd+14,22,6);ctx.stroke();
   ctx.fillStyle=dCol(d);ctx.textBaseline='middle';ctx.fillText(d.text||'',A2.x+4,A2.y+0.5);
   if(sel)handle(A2.x,A2.y);break;}
  case 'long':case 'short':drawPosBody(d,sel);break;
  case 'channel':drawChannelBody(d,sel,false);break;
  case 'fibchannel':drawChannelBody(d,sel,true);break;
  case 'pitchfork':drawPitchforkBody(d,sel);break;
  case 'fibext':drawFibextBody(d,sel);break;
  case 'curve':drawCurveBody(d,sel);break;
  case 'xabcd':drawXabcdBody(d,sel);break;
  case 'callout':drawCalloutBody(d,sel);break;
  case 'note':drawNoteBody(d,sel);break;
  case 'icon':drawIconBody(d,sel);break;
  case 'rrect':drawRrectBody(d,sel);break;
 }}
function draw(){ctx.clearRect(0,0,W,H);if(!ready()){syncEditBar();return;}
 if(!state.hidden){for(var i=0;i<state.drawings.length;i++)drawOne(state.drawings[i],i===state.selected,false);}
 if(state.draft){var dr=state.draft;
  if(dr.type==='long'||dr.type==='short')drawPosBody(dr,true);
  else if(dr.type==='brush')drawOne({type:'brush',pts:dr.pts},false,true);
  else if(dr.pts)drawOne(draftRenderObj(dr),false,true);
  else drawOne(dr,false,true);}
 if(state.measure)drawMeasure(state.measure);if(state.zoomRect)drawZoomRect();syncEditBar();}

/* ---------------- redraw loop (signature-checked, no flicker) ---------------- */
var lastSig='';
function sigNow(){if(!chart||!candleSeries)return 'x';
 var r=null;try{r=chart.timeScale().getVisibleLogicalRange();}catch(e){}
 var probe=0;try{if(candles.length)probe=candleSeries.priceToCoordinate(candles[candles.length-1].c)||0;}catch(e){}
 return [r?r.from.toFixed(2):0,r?r.to.toFixed(2):0,W,H,probe.toFixed(1),candles.length,
  candles.length?candles[candles.length-1].t:0,state.dirty,state.hidden,state.selected].join('|');}
(function loop(){if(!bar.isConnected)return;var s=sigNow();if(s!==lastSig){lastSig=s;fit();draw();}requestAnimationFrame(loop);})();

/* ---------------- toolbar ---------------- */
var slotBtns={},flyEls={},utilBtns={},trashBadge=null;
function mkBtn(tool,cls){var b=document.createElement('button');b.type='button';b.className='dt-btn '+(cls||'');
 b.innerHTML=ICONS[tool];b.title=NAMES[tool];b.setAttribute('aria-label',NAMES[tool]);b.dataset.tool=tool;return b;}
function closeFlyouts(){Object.keys(flyEls).forEach(function(k){flyEls[k].hidden=true;});}
function buildBar(){
 var bCursor=mkBtn('cursor');bCursor.addEventListener('click',function(){setTool('cursor');});bar.appendChild(bCursor);slotBtns.cursor=bCursor;
 function addGroup(g){
  var grp=document.createElement('div');grp.className='dt-grp';
  var wrap=document.createElement('div');wrap.className='dt-btnwrap';
  var main=mkBtn(state.groupTool[g.slot]);main.dataset.slot=g.slot;
  if(SLOT_ICON[g.slot])main.innerHTML=ICONS[SLOT_ICON[g.slot]];
  main.addEventListener('click',function(){setTool(state.groupTool[g.slot]);});
  var lpTimer=null;
  main.addEventListener('pointerdown',function(){lpTimer=setTimeout(function(){toggleFly(g.slot);},450);});
  ['pointerup','pointerleave','pointercancel'].forEach(function(ev){main.addEventListener(ev,function(){if(lpTimer)clearTimeout(lpTimer);});});
  var tri=document.createElement('span');tri.className='dt-tri';tri.title='More tools';tri.setAttribute('aria-label','More tools');
  tri.addEventListener('pointerdown',function(ev){ev.stopPropagation();});
  tri.addEventListener('click',function(ev){ev.stopPropagation();toggleFly(g.slot);});
  wrap.appendChild(main);wrap.appendChild(tri);grp.appendChild(wrap);
  var fly=document.createElement('div');fly.className='dt-fly';fly.hidden=true;
  g.tools.forEach(function(t){var it=mkBtn(t);it.innerHTML=ICONS[t]+'<span>'+NAMES[t]+'</span>';
   it.addEventListener('click',function(){state.groupTool[g.slot]=t;if(!SLOT_ICON[g.slot])main.innerHTML=ICONS[t];main.dataset.tool=t;main.title=NAMES[t];setTool(t);closeFlyouts();});
   fly.appendChild(it);});
  grp.appendChild(fly);bar.appendChild(grp);
  slotBtns[g.slot]=main;flyEls[g.slot]=fly;}
 addGroup(GROUPS[0]);
 addGroup(GROUPS[1]);
 addGroup(GROUPS[2]);
 addGroup(GROUPS[3]);
 addGroup(GROUPS[4]);
 addGroup(GROUPS[5]);
 var bFibtz=mkBtn('fibtz');bFibtz.addEventListener('click',function(){setTool('fibtz');});bar.appendChild(bFibtz);slotBtns.fibtz=bFibtz;
 var bMeas=mkBtn('measure');bMeas.addEventListener('click',function(){setTool('measure');});bar.appendChild(bMeas);slotBtns.measure=bMeas;
 var bZoom=mkBtn('zoom');bZoom.addEventListener('click',function(){setTool('zoom');});bar.appendChild(bZoom);slotBtns.zoom=bZoom;
 var sep=document.createElement('div');sep.className='dt-sep';bar.appendChild(sep);
 var bMag=mkBtn('magnet','util');bMag.addEventListener('click',function(){state.magnet=!state.magnet;saveDrawings();refreshBar();});bar.appendChild(bMag);utilBtns.magnet=bMag;
 var bStay=mkBtn('stay','util');bStay.addEventListener('click',function(){state.stay=!state.stay;saveDrawings();refreshBar();});bar.appendChild(bStay);utilBtns.stay=bStay;
 var bLock=mkBtn('lock','util');bLock.addEventListener('click',function(){state.locked=!state.locked;if(state.locked)state.selected=-1;refreshBar();state.dirty++;});bar.appendChild(bLock);utilBtns.lock=bLock;
 var bEye=mkBtn('eye','util');bEye.addEventListener('click',function(){state.hidden=!state.hidden;if(state.hidden)state.selected=-1;refreshBar();state.dirty++;});bar.appendChild(bEye);utilBtns.eye=bEye;
 var tw=document.createElement('div');tw.className='dt-btnwrap';
 var bTrash=mkBtn('trash','util');bTrash.addEventListener('click',function(){if(!state.drawings.length)return;state.drawings=[];state.selected=-1;saveDrawings();refreshBar();state.dirty++;});
 trashBadge=document.createElement('span');trashBadge.className='dt-count';trashBadge.style.display='none';
 tw.appendChild(bTrash);tw.appendChild(trashBadge);bar.appendChild(tw);utilBtns.trash=bTrash;
 document.addEventListener('pointerdown',function(e){if(!bar.contains(e.target))closeFlyouts();});
}
var SLOT_ICON={lines:'hlines',fib:'pitchfork',position:'longline'};

/* ---------------- v127: floating draggable favourite-tools bar ---------------- */
var floatEl=document.getElementById('dt-float');
var floatShowEl=document.getElementById('dt-float-show');
var floatBtns={},floatPos=null,floatHidden=false;
var FLOAT_TOOLS=['text','arrow','hline','curve','trend','channel','pitchfork','rect','callout','note','rrect','fibchannel','fibext','long','short'];
var FLOAT_ICONS={long:'longF',short:'shortF'};
function loadFloat(){try{var j=JSON.parse(localStorage.getItem('fxdadyFloatBarV1')||'null');
 if(j){if(isFinite(j.x)&&isFinite(j.y))floatPos={x:j.x,y:j.y};floatHidden=!!j.hidden;}}catch(e){}}
function saveFloat(){try{localStorage.setItem('fxdadyFloatBarV1',JSON.stringify({x:floatPos?floatPos.x:null,y:floatPos?floatPos.y:null,hidden:floatHidden}));}catch(e){}}
function buildFloatBar(){
 if(!floatEl)return;loadFloat();
 var grip=document.createElement('span');grip.className='dtf-grip';grip.title='Drag to move this bar';grip.setAttribute('aria-label','Drag to move this bar');
 grip.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="7" r="1.7"/><circle cx="15" cy="7" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="17" r="1.7"/><circle cx="15" cy="17" r="1.7"/></svg>';
 grip.addEventListener('pointerdown',startFloatDrag);
 floatEl.appendChild(grip);
 FLOAT_TOOLS.forEach(function(t){var b=document.createElement('button');b.type='button';b.className='dtf-btn';b.dataset.tool=t;
  b.title=NAMES[t];b.setAttribute('aria-label',NAMES[t]);b.innerHTML=ICONS[FLOAT_ICONS[t]||t];
  b.addEventListener('click',function(){setTool(t);});
  floatEl.appendChild(b);floatBtns[t]=b;});
 var xb=document.createElement('button');xb.type='button';xb.className='dtf-btn dtf-x';xb.title='Hide this bar';xb.setAttribute('aria-label','Hide this bar');
 xb.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
 xb.addEventListener('click',function(){floatHidden=true;saveFloat();layoutFloat();});
 floatEl.appendChild(xb);
 if(floatShowEl){floatShowEl.innerHTML=ICONS.stay;
  floatShowEl.addEventListener('click',function(){floatHidden=false;saveFloat();layoutFloat();});}
}
function layoutFloat(){
 if(!floatEl||!chartEl)return;
 if(floatHidden){floatEl.style.display='none';
  if(floatShowEl){floatShowEl.style.display='flex';floatShowEl.style.left=Math.max(52,chartEl.offsetLeft-40)+'px';floatShowEl.style.top=(chartEl.offsetTop+8)+'px';}
  return;}
 floatEl.style.display='flex';if(floatShowEl)floatShowEl.style.display='none';
 var bw=floatEl.offsetWidth,bh=floatEl.offsetHeight;if(!bw||!bh)return;
 if(!floatPos)floatPos={x:Math.round(chartEl.offsetLeft+Math.max(0,(W-bw)/2)),y:chartEl.offsetTop+10};
 var maxX=Math.max(52,chartEl.offsetLeft+plotW()-bw-2),maxY=Math.max(chartEl.offsetTop+2,chartEl.offsetTop+H-bh-2);
 floatPos.x=Math.max(chartEl.offsetLeft,Math.min(maxX,floatPos.x));
 floatPos.y=Math.max(chartEl.offsetTop+2,Math.min(maxY,floatPos.y));
 floatEl.style.left=floatPos.x+'px';floatEl.style.top=floatPos.y+'px';}
function startFloatDrag(e){
 if(e.button!==0&&e.pointerType==='mouse')return;
 e.preventDefault();
 if(!floatPos)layoutFloat();
 var sx=e.clientX,sy=e.clientY,ox=floatPos?floatPos.x:0,oy=floatPos?floatPos.y:0;
 function mv(ev){floatPos={x:ox+ev.clientX-sx,y:oy+ev.clientY-sy};layoutFloat();}
 function up(){window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);saveFloat();}
 window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);}

function toggleFly(slot){var f=flyEls[slot];if(!f)return;var willOpen=f.hidden;closeFlyouts();f.hidden=!willOpen;}
function refreshBar(){
 Object.keys(slotBtns).forEach(function(k){var b=slotBtns[k];if(!b)return;
  b.classList.toggle('on',state.tool===b.dataset.tool);});
 Object.keys(flyEls).forEach(function(slot){flyEls[slot].querySelectorAll('.dt-btn').forEach(function(b){
  b.classList.toggle('on',state.tool===b.dataset.tool);});});
 if(utilBtns.magnet)utilBtns.magnet.classList.toggle('on',state.magnet);
 if(utilBtns.lock){utilBtns.lock.classList.toggle('on',state.locked);utilBtns.lock.innerHTML=ICONS[state.locked?'lock':'unlock'];}
 if(utilBtns.eye){utilBtns.eye.classList.toggle('on',state.hidden);utilBtns.eye.innerHTML=ICONS[state.hidden?'eyeoff':'eye'];}
 if(utilBtns.trash)utilBtns.trash.title=NAMES.trash+(state.drawings.length?' ('+state.drawings.length+')':'');
 if(trashBadge){trashBadge.textContent=state.drawings.length;trashBadge.style.display=state.drawings.length?'block':'none';}
 if(utilBtns.stay)utilBtns.stay.classList.toggle('on',state.stay);
 Object.keys(floatBtns).forEach(function(k){floatBtns[k].classList.toggle('on',state.tool===k);});
}

/* ---------------- floating edit bar (selected drawing) ---------------- */
var editBarEl=document.getElementById('dt-editbar');
var ebSwatches={},ebWidths={},ebLockBtn=null,ebDelBtn=null;
function ebIcon(paths){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';}
var EB_LOCK='<rect x="5.5" y="10.5" width="13" height="9" rx="1.6"/><path d="M8.8 10.5V7.8a3.2 3.2 0 0 1 6.4 0v2.7"/><circle cx="12" cy="15" r="1.5" fill="currentColor" stroke="none"/>';
var EB_UNLOCK='<rect x="5.5" y="10.5" width="13" height="9" rx="1.6"/><path d="M8.8 10.5V7.8a3.2 3.2 0 0 1 6.3-1"/><circle cx="12" cy="15" r="1.5" fill="currentColor" stroke="none"/>';
var EB_TRASH='<path d="M4 6.8h16M9.2 6.8V4.8h5.6v2M6.4 6.8l.9 12.4h9.4l.9-12.4M10 10.8v5.4M14 10.8v5.4"/>';
function selDrawing(){return (state.selected>=0&&state.selected<state.drawings.length)?state.drawings[state.selected]:null;}
function applyStyle(patch){var d=selDrawing();if(!d||d.locked)return;
 if(patch.color){d.color=patch.color;state.defColor=patch.color;}
 if(patch.width){d.width=patch.width;state.defWidth=patch.width;}
 saveDrawings();state.dirty++;draw();}
function buildEditBar(){
 if(!editBarEl)return;
 PALETTE.forEach(function(c){var b=document.createElement('button');b.type='button';b.className='dt-sw';b.style.background=c;
  b.title='Line colour';b.setAttribute('aria-label','Line colour '+c);
  b.addEventListener('click',function(){applyStyle({color:c});});editBarEl.appendChild(b);ebSwatches[c]=b;});
 var s1=document.createElement('span');s1.className='dt-esep';editBarEl.appendChild(s1);
 [1,2,3,4].forEach(function(w){var b=document.createElement('button');b.type='button';b.className='dt-wbtn';
  b.title='Line width '+w;b.setAttribute('aria-label','Line width '+w);
  var sp=document.createElement('span');sp.style.height=w+'px';b.appendChild(sp);
  b.addEventListener('click',function(){applyStyle({width:w});});editBarEl.appendChild(b);ebWidths[w]=b;});
 var s2=document.createElement('span');s2.className='dt-esep';editBarEl.appendChild(s2);
 ebLockBtn=document.createElement('button');ebLockBtn.type='button';ebLockBtn.className='dt-ebtn';
 ebLockBtn.addEventListener('click',function(){var d=selDrawing();if(!d)return;d.locked=!d.locked;saveDrawings();state.dirty++;draw();});
 editBarEl.appendChild(ebLockBtn);
 ebDelBtn=document.createElement('button');ebDelBtn.type='button';ebDelBtn.className='dt-ebtn';
 ebDelBtn.title='Delete drawing';ebDelBtn.setAttribute('aria-label','Delete drawing');ebDelBtn.innerHTML=ebIcon(EB_TRASH);
 ebDelBtn.addEventListener('click',function(){var d=selDrawing();if(!d||d.locked||state.selected<0)return;
  state.drawings.splice(state.selected,1);state.selected=-1;saveDrawings();refreshBar();state.dirty++;draw();});
 editBarEl.appendChild(ebDelBtn);
 editBarEl.addEventListener('pointerdown',function(e){e.stopPropagation();});
}
function anchorFor(d){if(!d)return null;
 switch(d.type){
  case 'hline':{var y=P2Y(d.p);return y==null?null:{x:plotW()/2,y:y};}
  case 'vline':{var x=T2X(d.t);return x==null?null:{x:x,y:26};}
  case 'long':case 'short':{var x1=T2X(d.t1),x2=T2X(d.t2),yE=P2Y(d.entry);
   if(x1==null||x2==null||yE==null)return null;return {x:(x1+x2)/2,y:yE};}
  case 'brush':return (d.pts&&d.pts.length)?ptXY(d.pts[0]):null;
  case 'pitchfork':case 'fibext':case 'xabcd':case 'curve':return (d.pts&&d.pts.length)?ptXY(d.pts[0]):null;
  case 'callout':return ptXY(d.b);
  default:return ptXY(d.a);
 }}
function syncEditBar(){
 if(!editBarEl)return;
 var d=selDrawing();
 if(!d||state.hidden||state.locked||editing||state.draft||state.measure||state.tool!=='cursor'){editBarEl.hidden=true;return;}
 var a=anchorFor(d);if(!a){editBarEl.hidden=true;return;}
 var col=dCol(d),wid=(d&&d.width)||state.defWidth||2;
 Object.keys(ebSwatches).forEach(function(c){ebSwatches[c].classList.toggle('on',c===col);ebSwatches[c].disabled=!!d.locked;});
 Object.keys(ebWidths).forEach(function(w){ebWidths[w].classList.toggle('on',+w===wid);ebWidths[w].disabled=!!d.locked;});
 if(ebLockBtn){ebLockBtn.innerHTML=ebIcon(d.locked?EB_LOCK:EB_UNLOCK);
  ebLockBtn.classList.toggle('on',!!d.locked);ebLockBtn.title=d.locked?'Unlock drawing':'Lock drawing';}
 if(ebDelBtn)ebDelBtn.disabled=!!d.locked;
 editBarEl.hidden=false;
 var bw=editBarEl.offsetWidth,bh=editBarEl.offsetHeight;
 var left=chartEl.offsetLeft+a.x-bw/2,top=chartEl.offsetTop+a.y-bh-12;
 var maxL=chartEl.offsetLeft+Math.max(0,W-bw-2);
 left=Math.max(chartEl.offsetLeft+2,Math.min(maxL,left));
 if(top<chartEl.offsetTop+2)top=chartEl.offsetTop+a.y+14;
 editBarEl.style.left=left+'px';editBarEl.style.top=top+'px';}
function setChartLock(on){if(!chart)return;try{chart.applyOptions({
 handleScroll:{pressedMouseMove:!on,horzTouchDrag:!on},
 handleScale:{axisPressedMouseMove:{time:!on,price:!on}}});}catch(e){}}
function setTool(t){state.tool=t;state.draft=null;state.measure=null;state.zoomRect=null;closeFlyouts();
 var active=t!=='cursor';
 cv.style.pointerEvents=active?'auto':'none';
 cv.style.touchAction=active?'none':'';
 cv.style.cursor=active?(t==='zoom'?'zoom-in':'crosshair'):'default';
 setChartLock(active);
 refreshBar();state.dirty++;}
buildBar();buildEditBar();buildFloatBar();refreshBar();layoutFloat();

/* ---------------- pointer helpers ---------------- */
function evPos(e){var r=cv.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
function evPoint(e){var pos=evPos(e);var t=X2T(pos.x),p=Y2P(pos.y);if(t==null||p==null)return null;
 var sp=snapPoint(t,p);return {t:sp.t,p:sp.p,x:pos.x,y:pos.y};}
function distPtSeg(px,py,x1,y1,x2,y2){var dx=x2-x1,dy=y2-y1;var l2=dx*dx+dy*dy;
 var s=l2?((px-x1)*dx+(py-y1)*dy)/l2:0;s=Math.max(0,Math.min(1,s));
 var ex=x1+s*dx-px,ey=y1+s*dy-py;return Math.sqrt(ex*ex+ey*ey);}

/* ---------------- hit testing ---------------- */
function hitTest(x,y){
 if(!ready()||state.hidden||state.locked)return null;
 var i,d;
 if(state.selected>=0&&state.selected<state.drawings.length){
  var hd=hitDrawing(state.drawings[state.selected],x,y,true);
  if(hd)return {index:state.selected,part:hd};}
 for(i=state.drawings.length-1;i>=0;i--){if(i===state.selected)continue;
  var h=hitDrawing(state.drawings[i],x,y,false);
  if(h)return {index:i,part:h};}
 return null;}
function hitDrawing(d,x,y,sel){
 switch(d.type){
  case 'trend':case 'ray':case 'extended':case 'arrow':{var A=ptXY(d.a),B=ptXY(d.b);if(!A||!B)return null;
   if(sel){if(Math.hypot(x-A.x,y-A.y)<=8)return 'a';if(Math.hypot(x-B.x,y-B.y)<=8)return 'b';}
   var e1,e2;if(d.type==='trend'||d.type==='arrow'){e1=A;e2=B;}else if(d.type==='ray'){e1=A;e2=rayEnd(A,B);}else{e1=rayEnd(B,A);e2=rayEnd(A,B);}
   return distPtSeg(x,y,e1.x,e1.y,e2.x,e2.y)<=6?'body':null;}
  case 'fib':{var A2=ptXY(d.a),B2=ptXY(d.b);if(!A2||!B2)return null;
   if(sel){if(Math.hypot(x-A2.x,y-A2.y)<=8)return 'a';if(Math.hypot(x-B2.x,y-B2.y)<=8)return 'b';}
   for(var i=0;i<FIB_LEVELS.length;i++){var price=d.a.p+(d.b.p-d.a.p)*FIB_LEVELS[i];var ly=P2Y(price);
    if(ly!=null&&Math.abs(y-ly)<=5&&x>=Math.min(A2.x,B2.x)-4)return 'body';}return null;}
  case 'rect':case 'ellipse':{var A3=ptXY(d.a),B3=ptXY(d.b);if(!A3||!B3)return null;
   if(sel){if(Math.hypot(x-A3.x,y-A3.y)<=8)return 'a';if(Math.hypot(x-B3.x,y-B3.y)<=8)return 'b';}
   var rx=Math.min(A3.x,B3.x),ry=Math.min(A3.y,B3.y),rw=Math.abs(B3.x-A3.x),rh=Math.abs(B3.y-A3.y);
   if(d.type==='rect'){
    var nearE=Math.min(distPtSeg(x,y,rx,ry,rx+rw,ry),distPtSeg(x,y,rx+rw,ry,rx+rw,ry+rh),distPtSeg(x,y,rx+rw,ry+rh,rx,ry+rh),distPtSeg(x,y,rx,ry+rh,rx,ry));
    if(nearE<=6)return 'body';
    if(x>=rx&&x<=rx+rw&&y>=ry&&y<=ry+rh)return 'body';return null;}
   var cx=rr2(rx,rw),cy=rr2(ry,rh),ex=Math.max(rw/2,1),ey=Math.max(rh/2,1);
   var norm=Math.sqrt(Math.pow((x-cx)/ex,2)+Math.pow((y-cy)/ey,2));
   if(norm<=1.18&&norm>=0.72)return 'body';if(norm<0.72)return 'body';return null;}
  case 'hline':{var hy=P2Y(d.p);return (hy!=null&&Math.abs(y-hy)<=6)?'body':null;}
  case 'hray':{var A4=ptXY(d.a);if(!A4)return null;
   if(sel&&Math.hypot(x-A4.x,y-A4.y)<=8)return 'a';
   return (Math.abs(y-A4.y)<=6&&x>=A4.x-4)?'body':null;}
  case 'vline':{var vx=T2X(d.t);return (vx!=null&&Math.abs(x-vx)<=6)?'body':null;}
  case 'brush':{var best=Infinity;for(var j=0;j<d.pts.length-1;j++){var q1=ptXY(d.pts[j]),q2=ptXY(d.pts[j+1]);if(!q1||!q2)continue;
    best=Math.min(best,distPtSeg(x,y,q1.x,q1.y,q2.x,q2.y));}return best<=6?'body':null;}
  case 'text':{var A5=ptXY(d.a);if(!A5)return null;
   if(sel&&Math.hypot(x-A5.x,y-A5.y)<=8)return 'a';
   ctx.font='700 12px Inter,system-ui,sans-serif';var twd=ctx.measureText(d.text||'').width;
   return (x>=A5.x-3&&x<=A5.x+twd+11&&y>=A5.y-11&&y<=A5.y+11)?'body':null;}
  case 'long':case 'short':{var x1=T2X(d.t1),x2=T2X(d.t2);if(x1==null||x2==null)return null;
   if(x2<x1){var t0=x1;x1=x2;x2=t0;}
   var yE=P2Y(d.entry),yT=P2Y(d.target),yS=P2Y(d.stop);if(yE==null||yT==null||yS==null)return null;
   if(x<x1-4||x>x2+4)return null;
   var mx=(x1+x2)/2;
   if(sel){if(Math.abs(y-yT)<=7&&Math.abs(x-mx)<=14)return 'target';
    if(Math.abs(y-yS)<=7&&Math.abs(x-mx)<=14)return 'stop';
    if(Math.hypot(x-x1,y-yE)<=8)return 'edge-l';if(Math.hypot(x-x2,y-yE)<=8)return 'edge-r';}
   if(Math.abs(y-yT)<=6)return 'target';if(Math.abs(y-yS)<=6)return 'stop';
   if(Math.abs(y-yE)<=6)return 'entry';
   if(Math.abs(x-x1)<=5&&y>=Math.min(yT,yS)&&y<=Math.max(yT,yS))return 'edge-l';
   if(Math.abs(x-x2)<=5&&y>=Math.min(yT,yS)&&y<=Math.max(yT,yS))return 'edge-r';
   if(y>=Math.min(yT,yS)&&y<=Math.max(yT,yS))return 'body';return null;}
  case 'fibtz':{var ax2=T2X(d.a.t),bx2=T2X(d.b.t);if(ax2==null||bx2==null)return null;
   if(sel){if(Math.abs(x-ax2)<=8)return 'a';if(Math.abs(x-bx2)<=8)return 'b';}
   var un2=bx2-ax2;if(!un2)return null;var ks2=[0,1,2,3,5,8,13,21];
   for(var fi=0;fi<ks2.length;fi++){var fx=ax2+un2*ks2[fi];if(fx>plotW()+24)break;if(Math.abs(x-fx)<=6)return 'body';}return null;}
  case 'channel':case 'fibchannel':{var q0=chanScreen(d,0),q1=chanScreen(d,1);if(!q0[0]||!q0[1]||!q1[0]||!q1[1])return null;
   if(sel){if(Math.hypot(x-q0[0].x,y-q0[0].y)<=8)return 'a';if(Math.hypot(x-q0[1].x,y-q0[1].y)<=8)return 'b';
    if(Math.hypot(x-(q1[0].x+q1[1].x)/2,y-(q1[0].y+q1[1].y)/2)<=9)return 'off';}
   if(distPtSeg(x,y,q0[0].x,q0[0].y,q0[1].x,q0[1].y)<=6)return 'body';
   if(distPtSeg(x,y,q1[0].x,q1[0].y,q1[1].x,q1[1].y)<=6)return 'body';
   if(d.type==='fibchannel'){for(var li=0;li<FIB_LEVELS.length;li++){var ql=chanScreen(d,FIB_LEVELS[li]);if(ql[0]&&ql[1]&&distPtSeg(x,y,ql[0].x,ql[0].y,ql[1].x,ql[1].y)<=5)return 'body';}}
   if(x>=Math.min(q0[0].x,q0[1].x)-2&&x<=Math.max(q0[0].x,q0[1].x)+2&&y>=Math.min(q0[0].y,q0[1].y,q1[0].y,q1[1].y)-2&&y<=Math.max(q0[0].y,q0[1].y,q1[0].y,q1[1].y)+2)return 'body';
   return null;}
  case 'pitchfork':{if(!d.pts||d.pts.length<3)return null;var PA=ptXY(d.pts[0]),PB=ptXY(d.pts[1]),PC=ptXY(d.pts[2]);if(!PA||!PB||!PC)return null;
   if(sel){if(Math.hypot(x-PA.x,y-PA.y)<=8)return 'p0';if(Math.hypot(x-PB.x,y-PB.y)<=8)return 'p1';if(Math.hypot(x-PC.x,y-PC.y)<=8)return 'p2';}
   var PM={x:(PB.x+PC.x)/2,y:(PB.y+PC.y)/2},pd2={x:PM.x-PA.x,y:PM.y-PA.y},mE=rayEnd(PA,PM);
   if(distPtSeg(x,y,PA.x,PA.y,mE.x,mE.y)<=6)return 'body';
   var pb1=rayEnd(PB,{x:PB.x-pd2.x,y:PB.y-pd2.y}),pb2=rayEnd(PB,{x:PB.x+pd2.x,y:PB.y+pd2.y});
   if(distPtSeg(x,y,pb1.x,pb1.y,pb2.x,pb2.y)<=6)return 'body';
   var pc1=rayEnd(PC,{x:PC.x-pd2.x,y:PC.y-pd2.y}),pc2=rayEnd(PC,{x:PC.x+pd2.x,y:PC.y+pd2.y});
   if(distPtSeg(x,y,pc1.x,pc1.y,pc2.x,pc2.y)<=6)return 'body';
   if(distPtSeg(x,y,PB.x,PB.y,PC.x,PC.y)<=6)return 'body';return null;}
  case 'fibext':{if(!d.pts||d.pts.length<3)return null;var FA=ptXY(d.pts[0]),FB=ptXY(d.pts[1]),FC=ptXY(d.pts[2]);if(!FA||!FB||!FC)return null;
   if(sel){if(Math.hypot(x-FA.x,y-FA.y)<=8)return 'p0';if(Math.hypot(x-FB.x,y-FB.y)<=8)return 'p1';if(Math.hypot(x-FC.x,y-FC.y)<=8)return 'p2';}
   var frng=d.pts[1].p-d.pts[0].p,LV2=[0,0.236,0.382,0.5,0.618,0.786,1,1.272,1.414,1.618];
   for(var fj=0;fj<LV2.length;fj++){var fy=P2Y(d.pts[2].p+frng*LV2[fj]);if(fy!=null&&Math.abs(y-fy)<=5&&x>=FC.x-4)return 'body';}
   if(distPtSeg(x,y,FA.x,FA.y,FB.x,FB.y)<=6)return 'body';
   if(distPtSeg(x,y,FB.x,FB.y,FC.x,FC.y)<=6)return 'body';return null;}
  case 'curve':case 'xabcd':{if(!d.pts||d.pts.length<2)return null;var HP=[],hi2,hq;
   for(hi2=0;hi2<d.pts.length;hi2++){hq=ptXY(d.pts[hi2]);if(hq)HP.push(hq);}
   if(sel){for(var hj=0;hj<HP.length;hj++)if(Math.hypot(x-HP[hj].x,y-HP[hj].y)<=8)return 'p'+hj;}
   var bd=Infinity;for(var hk=0;hk<HP.length-1;hk++)bd=Math.min(bd,distPtSeg(x,y,HP[hk].x,HP[hk].y,HP[hk+1].x,HP[hk+1].y));
   return bd<=6?'body':null;}
  case 'callout':{var CA=ptXY(d.a),CB=ptXY(d.b);if(!CA||!CB)return null;var cg=calloutGeom(d);
   if(sel&&Math.hypot(x-CA.x,y-CA.y)<=8)return 'a';
   if(x>=CB.x-cg.bw/2&&x<=CB.x+cg.bw/2&&y>=CB.y-cg.bh/2&&y<=CB.y+cg.bh/2)return 'b';
   if(distPtSeg(x,y,CB.x,CB.y,CA.x,CA.y)<=6)return 'both';return null;}
  case 'note':{var ng=noteGeom(d);if(!ng)return null;
   if(x>=ng.bx-ng.bw/2&&x<=ng.bx+ng.bw/2&&y>=ng.by-ng.bh/2&&y<=ng.by+ng.bh/2)return 'body';
   if(Math.hypot(x-ng.A.x,y-ng.A.y)<=9)return 'body';return null;}
  case 'icon':{var IA=ptXY(d.a);if(!IA)return null;
   return (Math.abs(x-IA.x)<=15&&Math.abs(y-IA.y)<=15)?'body':null;}
  case 'rrect':{var RP=rrectCorners(d);if(RP.some(function(q){return !q;}))return null;
   if(sel){var rn=['a','b','c','d'];for(var ri=0;ri<4;ri++)if(Math.hypot(x-RP[ri].x,y-RP[ri].y)<=8)return rn[ri];}
   var rd=Infinity;for(var rj=0;rj<4;rj++){var rp1=RP[rj],rp2=RP[(rj+1)%4];rd=Math.min(rd,distPtSeg(x,y,rp1.x,rp1.y,rp2.x,rp2.y));}
   if(rd<=6)return 'body';if(pip(x,y,RP))return 'body';return null;}
 }
 return null;}
function rr2(a,s){return a+s/2;}

/* ---------------- drag existing drawings (cursor mode) ---------------- */
function deepCopy(o){return JSON.parse(JSON.stringify(o));}
function applyDrag(d,part,snap,cur,start){
 var dt=cur.t-start.t,dp=cur.p-start.p;
 var orig=deepCopy(snap);Object.keys(d).forEach(function(k){delete d[k];});Object.assign(d,orig);
 switch(d.type){
  case 'trend':case 'ray':case 'extended':case 'fib':case 'arrow':case 'rect':case 'ellipse':
   if(part==='a')d.a=snapPoint(cur.t,cur.p);
   else if(part==='b')d.b=snapPoint(cur.t,cur.p);
   else{d.a={t:snap.a.t+dt,p:snap.a.p+dp};d.b={t:snap.b.t+dt,p:snap.b.p+dp};}break;
  case 'hline':d.p=snap.p+dp;break;
  case 'hray':if(part==='a')d.a=snapPoint(cur.t,cur.p);else d.a={t:snap.a.t+dt,p:snap.a.p+dp};break;
  case 'vline':d.t=snapTime(snap.t+dt);break;
  case 'brush':d.pts=snap.pts.map(function(q){return {t:q.t+dt,p:q.p+dp};});break;
  case 'text':case 'note':case 'icon':d.a={t:snap.a.t+dt,p:snap.a.p+dp};break;
  case 'long':case 'short':
   if(part==='target')d.target=snapPoint(cur.t,cur.p).p;
   else if(part==='stop')d.stop=snapPoint(cur.t,cur.p).p;
   else if(part==='entry'){d.entry=snap.entry+dp;d.target=snap.target+dp;d.stop=snap.stop+dp;}
   else if(part==='edge-l')d.t1=snapTime(cur.t);
   else if(part==='edge-r')d.t2=snapTime(cur.t);
   else{d.t1=snapTime(snap.t1+dt);d.t2=snapTime(snap.t2+dt);d.entry=snap.entry+dp;d.target=snap.target+dp;d.stop=snap.stop+dp;}
   break;
  case 'fibtz':
   if(part==='a')d.a=snapPoint(cur.t,cur.p);
   else if(part==='b')d.b=snapPoint(cur.t,cur.p);
   else{d.a={t:snap.a.t+dt,p:snap.a.p};d.b={t:snap.b.t+dt,p:snap.b.p};}break;
  case 'channel':case 'fibchannel':
   if(part==='a')d.a=snapPoint(cur.t,cur.p);
   else if(part==='b')d.b=snapPoint(cur.t,cur.p);
   else if(part==='off'){var denom=(snap.b.t-snap.a.t)||1;var mp=snap.a.p+(snap.b.p-snap.a.p)*((cur.t-snap.a.t)/denom);d.off=snapPoint(cur.t,cur.p).p-mp;}
   else{d.a={t:snap.a.t+dt,p:snap.a.p+dp};d.b={t:snap.b.t+dt,p:snap.b.p+dp};}break;
  case 'pitchfork':case 'fibext':case 'xabcd':case 'curve':
   if(part.charAt(0)==='p'){var pi=parseInt(part.slice(1),10);if(d.pts[pi])d.pts[pi]=snapPoint(cur.t,cur.p);}
   else d.pts=snap.pts.map(function(q){return {t:q.t+dt,p:q.p+dp};});break;
  case 'callout':
   if(part==='a')d.a=snapPoint(cur.t,cur.p);
   else if(part==='b')d.b=snapPoint(cur.t,cur.p);
   else{d.a={t:snap.a.t+dt,p:snap.a.p+dp};d.b={t:snap.b.t+dt,p:snap.b.p+dp};}break;
  case 'rrect':
   if(part==='a')d.a=snapPoint(cur.t,cur.p);
   else if(part==='b')d.b=snapPoint(cur.t,cur.p);
   else if(part==='c'||part==='d')d.off={dt:snap.off.dt+dt,dp:snap.off.dp+dp};
   else{d.a={t:snap.a.t+dt,p:snap.a.p+dp};d.b={t:snap.b.t+dt,p:snap.b.p+dp};}break;
 }}
chartEl.addEventListener('pointerdown',function(e){
 if(state.tool!=='cursor'||state.locked||state.hidden)return;
 if(e.button!==0&&e.pointerType==='mouse')return;
 var pos=evPos(e);var hit=hitTest(pos.x,pos.y);
 if(!hit){if(state.selected>=0){state.selected=-1;state.dirty++;}return;}
 var pt=evPoint(e);if(!pt)return;
 e.stopPropagation();e.preventDefault();
 state.selected=hit.index;
 var d=state.drawings[hit.index];
 if(d.locked){state.dirty++;draw();return;}
 state.drag={part:hit.part,snap:deepCopy(d),start:{t:pt.t,p:pt.p}};
 setChartLock(true);
 window.addEventListener('pointermove',onDragMove);
 window.addEventListener('pointerup',onDragUp,{once:true});
 window.addEventListener('pointercancel',onDragUp,{once:true});
 state.dirty++;draw();
},true);
chartEl.addEventListener('mousedown',function(e){if(state.drag)e.stopPropagation();},true);
function onDragMove(e){if(!state.drag)return;var pt=evPoint(e);if(!pt)return;
 var d=state.drawings[state.selected];if(!d){onDragEnd();return;}
 applyDrag(d,state.drag.part,state.drag.snap,pt,state.drag.start);state.dirty++;draw();}
function onDragUp(){onDragEnd();}
function onDragEnd(){window.removeEventListener('pointermove',onDragMove);
 if(state.drag){saveDrawings();state.drag=null;}
 if(state.tool==='cursor')setChartLock(false);
 state.dirty++;draw();}
chartEl.addEventListener('dblclick',function(e){
 if(state.locked||state.hidden)return;
 if(state.tool==='curve'&&state.draft){finishCurve();return;}
 var pos=evPos(e);
 for(var i=state.drawings.length-1;i>=0;i--){var d=state.drawings[i];
  if(d.type==='text'&&!d.locked&&hitDrawing(d,pos.x,pos.y,false)){state.selected=i;openTextEditor(null,d);state.dirty++;break;}}
});

cv.addEventListener('dblclick',function(){if(state.tool==='curve'&&state.draft)finishCurve();});

/* ---------------- text editor ---------------- */
var editing=null;
function openTextEditor(pt,d,kind){
 editing={pt:pt,d:d,kind:kind||null};tin.value=d?d.text:'';
 var x,y;
 if(d){var A=ptXY(d.type==='callout'?d.b:d.a);if(!A)return;x=A.x;y=A.y;}else{x=pt.x;y=pt.y;}
 tin.style.left=(chartEl.offsetLeft+x-4)+'px';
 tin.style.top=(chartEl.offsetTop+y-14)+'px';
 tin.style.display='block';
 setTimeout(function(){try{tin.focus();tin.select();}catch(e){}},0);}
function closeTextEditor(commit){
 if(!editing)return;
 var val=tin.value.trim();
 if(commit){
  if(editing.d){if(val)editing.d.text=val;
   else if(editing.kind==='newcallout'){var ix=state.drawings.indexOf(editing.d);if(ix>=0){state.drawings.splice(ix,1);if(state.selected===ix)state.selected=-1;}}}
  else if(val&&editing.pt){var nd={id:nid(),type:editing.kind==='note'?'note':'text',a:{t:editing.pt.t,p:editing.pt.p},text:val,color:state.defColor,width:state.defWidth};
   state.drawings.push(nd);state.selected=state.drawings.length-1;
   if(!state.stay)setTool('cursor');}
  saveDrawings();refreshBar();}
 editing=null;tin.style.display='none';state.dirty++;draw();}
tin.addEventListener('keydown',function(e){
 if(e.key==='Enter'){e.preventDefault();closeTextEditor(true);}
 else if(e.key==='Escape'){e.preventDefault();closeTextEditor(false);}
 e.stopPropagation();});
tin.addEventListener('blur',function(){closeTextEditor(true);});

/* ---------------- creating drawings (tool gestures) ---------------- */
var gesture=null;
/* ---------------- v127: multi-point + curve + callout + zoom helpers ---------------- */
function multiClick(pt){
 var tool=state.tool;
 if(!state.draft||state.draft.type!==tool)state.draft={type:tool,pts:[],hover:{t:pt.t,p:pt.p}};
 state.draft.pts.push({t:pt.t,p:pt.p});
 if(state.draft.pts.length>=MULTI_NEED[tool])commitDraft();
 state.dirty++;draw();}
function curveClick(pt){
 if(!state.draft||state.draft.type!=='curve')state.draft={type:'curve',pts:[],hover:{t:pt.t,p:pt.p}};
 var ps=state.draft.pts,last=ps[ps.length-1];
 if(!last||last.t!==pt.t||last.p!==pt.p)ps.push({t:pt.t,p:pt.p});
 if(ps.length>=24)finishCurve();
 state.dirty++;draw();}
function finishCurve(){var dr=state.draft;if(!dr||dr.type!=='curve')return;
 dr.pts=dr.pts.filter(function(q,i){if(i===0)return true;var pv=dr.pts[i-1];return Math.abs(q.t-pv.t)>0.5||Math.abs(q.p-pv.p)>0.001;});
 if(dr.pts.length<2){state.draft=null;state.dirty++;draw();return;}
 commitDraft();}
function finishCallout(g){var cd=state.draft;if(!cd||cd.type!=='callout')return;state.draft=null;
 if(!g.moved){var bx=T2X(cd.a.t),by=P2Y(cd.a.p);
  if(bx!=null&&by!=null){var bt=X2T(bx+90),bp=Y2P(by-54);if(bt!=null&&bp!=null)cd.b={t:bt,p:bp};}}
 var nd={id:nid(),type:'callout',a:cd.a,b:cd.b,text:'',color:state.defColor,width:state.defWidth};
 state.drawings.push(nd);state.selected=state.drawings.length-1;saveDrawings();refreshBar();state.dirty++;
 openTextEditor(null,nd,'newcallout');}
function finishZoom(){var z=state.zoomRect;state.zoomRect=null;
 if(z&&chart){var x1=Math.min(z.x1,z.x2),x2=Math.max(z.x1,z.x2);
  if(x2-x1>12){try{var ts=chart.timeScale(),L1=ts.coordinateToLogical(x1),L2=ts.coordinateToLogical(x2);
   if(L1!=null&&L2!=null&&L2-L1>2)ts.setVisibleLogicalRange({from:L1,to:L2});
   try{candleSeries.priceScale().applyOptions({autoScale:true});}catch(e2){}
  }catch(e){}}}
 setTool('cursor');state.dirty++;draw();}
function commitDraft(){
 var dr=state.draft;if(!dr)return;state.draft=null;
 var nd=null;
 if(dr.type==='brush'){if(dr.pts.length<2)return;
  nd={id:nid(),type:'brush',pts:dr.pts,color:state.defColor,width:state.defWidth};}
 else if(dr.type==='long'||dr.type==='short'){
  if(Math.abs(dr.target-dr.entry)<1e-9&&Math.abs(dr.stop-dr.entry)<1e-9)return;
  nd={id:nid(),type:dr.type,t1:dr.t1,t2:dr.t2,entry:dr.entry,target:dr.target,stop:dr.stop,color:state.defColor,width:state.defWidth};}
 else if(dr.pts){if(!dr.pts.length)return;
  nd={id:nid(),type:dr.type,pts:dr.pts.slice(),color:state.defColor,width:state.defWidth};}
 else if(dr.type==='channel'||dr.type==='fibchannel'){
  nd={id:nid(),type:dr.type,a:dr.a,b:dr.b,off:dr.off,color:state.defColor,width:state.defWidth};}
 else if(dr.type==='rrect'){
  nd={id:nid(),type:'rrect',a:dr.a,b:dr.b,off:dr.off,color:state.defColor,width:state.defWidth};}
 else{nd={id:nid(),type:dr.type,a:dr.a,b:dr.b,color:state.defColor,width:state.defWidth};}
 state.drawings.push(nd);state.selected=state.drawings.length-1;saveDrawings();refreshBar();state.dirty++;
 if(!state.stay)setTool('cursor');}

function updatePosDraft(pt){var d=state.draft;if(!d)return;d.t2=pt.t;
 if(d.type==='long'){if(pt.p>=d.entry){d.target=pt.p;d.stop=d.entry-(pt.p-d.entry);}else{d.stop=pt.p;d.target=d.entry+(d.entry-pt.p);}}
 else{if(pt.p<=d.entry){d.target=pt.p;d.stop=d.entry+(pt.p-d.entry);}else{d.stop=pt.p;d.target=d.entry-(pt.p-d.entry);}}}
cv.addEventListener('pointerdown',function(e){
 if(state.tool==='cursor'||!ready())return;
 if(e.button!==0&&e.pointerType==='mouse')return;
 if(editing)closeTextEditor(true);
 var pt=evPoint(e);if(!pt)return;
 if(state.tool==='text'){openTextEditor(pt,null);return;}
 try{cv.setPointerCapture(e.pointerId);}catch(err){}
 var tool=state.tool;
 if(MULTI_NEED[tool]){multiClick(pt);return;}
 if(tool==='curve'){curveClick(pt);return;}
 if(tool==='note'){openTextEditor(pt,null,'note');return;}
 if(tool==='zoom'){state.zoomRect={x1:pt.x,y1:pt.y,x2:pt.x,y2:pt.y};gesture={mode:'zoom'};state.dirty++;draw();return;}
 if(tool==='callout'){state.draft={type:'callout',a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p},text:''};gesture={mode:'callout',x0:pt.x,y0:pt.y,moved:false};state.dirty++;draw();return;}
 if(TWO_PT[tool]){
  if(!state.draft){state.draft={type:tool,a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p}};gesture={mode:'draft',x0:pt.x,y0:pt.y,moved:false};}
  else{state.draft.b={t:pt.t,p:pt.p};commitDraft();gesture=null;}}
 else if(tool==='hline'){var d1={id:nid(),type:'hline',p:pt.p,color:state.defColor,width:state.defWidth};state.drawings.push(d1);state.selected=state.drawings.length-1;gesture={mode:'hline',d:d1};refreshBar();}
 else if(tool==='hray'){var d2={id:nid(),type:'hray',a:{t:pt.t,p:pt.p},color:state.defColor,width:state.defWidth};state.drawings.push(d2);state.selected=state.drawings.length-1;gesture={mode:'hray',d:d2};refreshBar();}
 else if(tool==='vline'){var d3={id:nid(),type:'vline',t:pt.t,color:state.defColor,width:state.defWidth};state.drawings.push(d3);state.selected=state.drawings.length-1;gesture={mode:'vline',d:d3};refreshBar();}
 else if(tool==='rect'||tool==='ellipse'){state.draft={type:tool,a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p}};gesture={mode:'shape',x0:pt.x,y0:pt.y};}
 else if(tool==='brush'){state.draft={type:'brush',pts:[{t:pt.t,p:pt.p}]};gesture={mode:'brush',lx:pt.x,ly:pt.y};}
 else if(tool==='long'||tool==='short'){state.draft={type:tool,t1:pt.t,t2:pt.t,entry:pt.p,target:pt.p,stop:pt.p};gesture={mode:'pos'};}
 else if(tool==='channel'||tool==='fibchannel'){state.draft={type:tool,a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p},off:0};gesture={mode:'chan'};}
 else if(tool==='rrect'){
  if(state.draft&&state.draft.type==='rrect'&&state.draft.phase===2){state.draft.off={dt:pt.t-state.draft.a.t,dp:pt.p-state.draft.a.p};commitDraft();}
  else{state.draft={type:'rrect',a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p},off:{dt:0,dp:0},phase:1};gesture={mode:'rrect1',x0:pt.x,y0:pt.y};}}
 else if(tool==='measure'){state.measure={a:{t:pt.t,p:pt.p},b:{t:pt.t,p:pt.p}};gesture={mode:'measure'};}
 state.dirty++;draw();});
cv.addEventListener('pointermove',function(e){
 var pt=evPoint(e);if(!pt)return;
 if(!gesture){if(state.draft&&TWO_PT[state.draft.type]){state.draft.b={t:pt.t,p:pt.p};state.dirty++;draw();}
  else if(state.draft&&state.draft.pts){state.draft.hover={t:pt.t,p:pt.p};state.dirty++;draw();}
  else if(state.draft&&state.draft.type==='rrect'&&state.draft.phase===2){state.draft.off={dt:pt.t-state.draft.a.t,dp:pt.p-state.draft.a.p};state.dirty++;draw();}return;}
 switch(gesture.mode){
  case 'draft':state.draft.b={t:pt.t,p:pt.p};
   if(Math.hypot(pt.x-gesture.x0,pt.y-gesture.y0)>5)gesture.moved=true;break;
  case 'shape':state.draft.b={t:pt.t,p:pt.p};break;
  case 'brush':if(Math.hypot(pt.x-gesture.lx,pt.y-gesture.ly)>2.5){state.draft.pts.push({t:pt.t,p:pt.p});if(state.draft.pts.length>600)state.draft.pts.shift();gesture.lx=pt.x;gesture.ly=pt.y;}break;
  case 'pos':updatePosDraft(pt);break;
  case 'measure':state.measure.b={t:pt.t,p:pt.p};break;
  case 'chan':if(state.draft)state.draft.b={t:pt.t,p:pt.p};break;
  case 'rrect1':if(state.draft)state.draft.b={t:pt.t,p:pt.p};break;
  case 'callout':if(state.draft){state.draft.b={t:pt.t,p:pt.p};if(Math.hypot(pt.x-gesture.x0,pt.y-gesture.y0)>4)gesture.moved=true;}break;
  case 'zoom':if(state.zoomRect){state.zoomRect.x2=pt.x;state.zoomRect.y2=pt.y;}break;
  case 'hline':gesture.d.p=pt.p;break;
  case 'hray':gesture.d.a={t:pt.t,p:pt.p};break;
  case 'vline':gesture.d.t=pt.t;break;
 }
 state.dirty++;draw();});
cv.addEventListener('pointerup',function(e){
 if(!gesture)return;var pt=evPoint(e);var g=gesture;gesture=null;
 if(pt){
  if(g.mode==='draft'&&g.moved&&state.draft){state.draft.b={t:pt.t,p:pt.p};commitDraft();}
  else if(g.mode==='shape'&&state.draft){
   if(Math.abs(pt.x-g.x0)>3||Math.abs(pt.y-g.y0)>3){state.draft.b={t:pt.t,p:pt.p};commitDraft();}
   else state.draft=null;}
  else if(g.mode==='brush')commitDraft();
  else if(g.mode==='pos'&&state.draft){updatePosDraft(pt);commitDraft();}
  else if(g.mode==='measure'&&state.measure)state.measure.b={t:pt.t,p:pt.p};
  else if(g.mode==='chan'&&state.draft){var cdr=state.draft;cdr.off=cdr.b.p-cdr.a.p;if(Math.abs(cdr.off)<Math.abs(cdr.a.p)*0.002+1e-9)cdr.off=(cdr.a.p||100)*0.01;commitDraft();}
  else if(g.mode==='rrect1'&&state.draft){state.draft.phase=2;}
  else if(g.mode==='callout'&&state.draft){finishCallout(g);}
  else if(g.mode==='zoom'){finishZoom();}
  else if(g.mode==='hline'||g.mode==='hray'||g.mode==='vline'){saveDrawings();if(!state.stay)setTool('cursor');}
 }
 state.dirty++;draw();});
cv.addEventListener('pointercancel',function(){gesture=null;state.zoomRect=null;state.dirty++;});
cv.addEventListener('wheel',function(e){
 if(state.tool==='cursor'||!ready())return;
 e.preventDefault();
 var pos=evPos(e);var tsx=chart.timeScale();
 var before=null;try{before=tsx.coordinateToLogical(pos.x);}catch(err){}
 var cur=8;try{cur=tsx.options().barSpacing||8;}catch(err){}
 var f=e.deltaY<0?1.18:1/1.18;
 var ns=Math.max(1.2,Math.min(60,cur*f));
 try{tsx.applyOptions({barSpacing:ns});}catch(err){}
 if(before!=null){var after=null;try{after=tsx.coordinateToLogical(pos.x);}catch(err){}
  if(after!=null){var r=null;try{r=tsx.getVisibleLogicalRange();}catch(err){}
   if(r){try{tsx.setVisibleLogicalRange({from:r.from+(before-after),to:r.to+(before-after)});}catch(err){}}}}
 state.dirty++;
},{passive:false});

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown',function(e){
 var tg=e.target;if(!tg)return;
 var tag=tg.tagName;
 if(tag==='INPUT'||tag==='TEXTAREA'||tg.isContentEditable)return;
 if(e.key==='Enter'&&state.draft&&state.draft.type==='curve'){finishCurve();e.preventDefault();return;}
 if(e.key==='Escape'){
  if(editing){closeTextEditor(false);return;}
  if(state.zoomRect){state.zoomRect=null;state.dirty++;draw();return;}
  if(state.draft){state.draft=null;state.dirty++;return;}
  if(state.measure){state.measure=null;state.dirty++;return;}
  if(state.selected>=0){state.selected=-1;state.dirty++;return;}
  if(state.tool!=='cursor')setTool('cursor');
  return;}
 if((e.key==='Delete'||e.key==='Backspace')&&state.selected>=0&&!state.locked&&!(state.drawings[state.selected]&&state.drawings[state.selected].locked)){
  state.drawings.splice(state.selected,1);state.selected=-1;
  saveDrawings();refreshBar();state.dirty++;e.preventDefault();}
});

/* ---------------- boot ---------------- */
fit();
window.__fxDrawTools={version:'fxdady-1',state:state,setTool:setTool,floatState:function(){return {hidden:floatHidden,pos:floatPos};},range:function(){try{var r=chart.timeScale().getVisibleLogicalRange();return r?{from:+r.from.toFixed(1),to:+r.toFixed(1)}:null;}catch(e){return null;}},
 setSymbol:function(sym){if(!sym)return;var key='fxdadyDrawingsV1:'+sym;if(key===LSKEY)return;LSKEY=key;state.drawings=[];state.selected=-1;state.draft=null;loadDrawings();refreshBar();state.dirty++;draw();},
 symbol:function(){return LSKEY.replace('fxdadyDrawingsV1:','');},
 addDrawing:function(d){if(validDrawing(d)){d.id=d.id||nid();normStyle(d);state.drawings.push(d);saveDrawings();refreshBar();state.dirty++;return d.id;}return null;}};
setTool('cursor');
})();
