"use client";
import { useState } from "react";
import Link from "next/link";
type Slide={title:string;subtitle:string;image:string|null;href:string;label:string};
export function CampaignCarousel({slides}:{slides:Slide[]}){
 const [index,setIndex]=useState(0);
 const i=Math.min(index,slides.length-1);
 const s=slides[i];
 if(!s)return null;
 return <section aria-label="Campanhas em destaque" className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-orange-950 via-zinc-900 to-black p-6 sm:p-10">
 {s.image&&<img src={s.image} alt="" className="absolute inset-0 -z-20 size-full object-cover opacity-50"/>}
 <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/60 to-transparent"/>
 <p className="text-xs font-bold uppercase tracking-widest text-orange-300">Nexo Academy · Área de membros</p><h1 className="mt-3 max-w-xl text-3xl font-black sm:text-5xl">{s.title}</h1><p className="mt-4 max-w-lg text-zinc-200">{s.subtitle}</p>
 <div className="mt-6 flex flex-wrap gap-3"><Link href={s.href} className="rounded-lg bg-orange-600 px-5 py-3 text-sm font-bold text-white">{s.label}</Link><Link href="/aprender" className="rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold">Meus cursos</Link></div>
 {slides.length>1&&<div className="mt-6 flex flex-wrap gap-2" aria-label="Selecionar campanha">{slides.map((x,n)=><button key={n} type="button" onClick={()=>setIndex(n)} aria-label={x.title} aria-pressed={n===i} className={n===i?"rounded-full bg-orange-500 px-3 py-1 text-sm font-bold":"rounded-full bg-white/15 px-3 py-1 text-sm"}>{n+1}</button>)}</div>}
 </section>;
}
