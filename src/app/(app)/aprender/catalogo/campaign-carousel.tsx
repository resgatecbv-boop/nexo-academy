"use client";
import { TrainingArt } from "@/components/training-art";
import { useState } from "react";
import Link from "next/link";
type Slide={title:string;subtitle:string;image:string|null;href:string;label:string};
export function CampaignCarousel({slides}:{slides:Slide[]}){
 const [index,setIndex]=useState(0);
 const i=Math.min(index,slides.length-1), s=slides[i];
 if(!s)return null;
 return <section aria-label="Campanhas em destaque" className="relative isolate flex min-h-[420px] flex-col justify-end overflow-hidden rounded-2xl bg-[#151515] px-6 pb-12 pt-24 sm:min-h-[500px] sm:px-12">
 {s.image?<img src={s.image} alt="" className="absolute inset-0 -z-20 size-full object-cover object-center"/>:<TrainingArt title={s.title} className="absolute inset-y-0 right-0 -z-20 h-full w-3/5 opacity-90"/>}
 <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black via-black/75 to-black/10"/>
 <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#101114] via-transparent to-transparent"/>
 <div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-black/40 px-3 py-1 text-[11px] font-bold uppercase tracking-[.22em] text-orange-300"><span className="size-2 rounded-full bg-orange-500"/>Formação em destaque</span>
 <h1 className="mt-5 text-4xl font-black leading-[1.03] tracking-tight text-white sm:text-6xl">{s.title}</h1><p className="mt-5 max-w-lg text-base leading-relaxed text-zinc-200">{s.subtitle}</p>
 <div className="mt-7 flex flex-wrap gap-3"><Link href={s.href} className="rounded-md bg-orange-600 px-6 py-3.5 font-bold text-white hover:bg-orange-500">▶ &nbsp;{s.label}</Link><Link href="/aprender" className="rounded-md border border-white/30 bg-black/30 px-6 py-3.5 font-semibold text-white hover:bg-white/10">Meus cursos</Link></div></div>
 {slides.length>1&&<div className="mt-8 flex items-center gap-3"><button aria-label="Campanha anterior" onClick={()=>setIndex((i+slides.length-1)%slides.length)} className="size-10 rounded-full border border-white/30 text-white">‹</button>{slides.map((x,n)=><button key={n} type="button" onClick={()=>setIndex(n)} aria-label={x.title} aria-pressed={n===i} className={n===i?"h-2 w-10 rounded-full bg-orange-500":"size-2 rounded-full bg-white/40"}/>)}<button aria-label="Próxima campanha" onClick={()=>setIndex((i+1)%slides.length)} className="size-10 rounded-full border border-white/30 text-white">›</button></div>}
 </section>;
}
