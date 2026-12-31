"use client";
import { useState } from "react";
import { YOUTUBE_INTRO_VIDEO_ID } from "../../lib/seo";
export default function IntroVideo({className="",fill=false,videoId=YOUTUBE_INTRO_VIDEO_ID,title="FXDADY introduction — free gold and forex signals"}:{className?:string;videoId?:string;title?:string;fill?:boolean}){
 const [play,setPlay]=useState(false);
 return <div className={`relative w-full overflow-hidden bg-black ${fill?"h-full":"aspect-video"} ${className}`}>
 {play?<iframe title={title} src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&autoplay=1`} className="absolute inset-0 h-full w-full" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>:
 <button type="button" onClick={()=>setPlay(true)} aria-label={`Play ${title}`} className="group absolute inset-0 h-full w-full">
  {/* eslint-disable-next-line @next/next/no-img-element */}
  <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover opacity-90"/>
  <span className="absolute inset-0 grid place-items-center"><span className="grid h-16 w-16 place-items-center rounded-full bg-amber-400 text-2xl font-black text-black shadow-2xl group-hover:scale-105">▶</span></span>
 </button>}
 </div>;
}
