"use client";
import {useState} from "react";
import {ActionForm,SubmitButton} from "@/components/form";
import {Card,Field,Input,Select} from "@/components/ui";
import {updateLearningBrandAction} from "@/app/actions/admin";
type Settings={title:string;subtitle:string;featuredId:string;groupByCategory:boolean;courses:{id:string;title:string;image:string|null}[]};
export function LearningEditor({v}:{v:Settings}){
 const [title,setTitle]=useState(v.title),[subtitle,setSubtitle]=useState(v.subtitle),[featured,setFeatured]=useState(v.featuredId),[group,setGroup]=useState(v.groupByCategory);
 const image=v.courses.find(c=>c.id===featured)?.image;
 return <Card><h2 className="mb-2 text-xl font-bold">Editor de banners e vitrines</h2><p className="mb-4 text-sm text-muted">Personalize a biblioteca dos alunos desta empresa.</p><div className="grid gap-5 lg:grid-cols-2"><ActionForm action={updateLearningBrandAction}>{()=> <>
 <Field label="Título do banner" name="learningTitle"><Input name="learningTitle" value={title} maxLength={100} required onChange={e=>setTitle(e.target.value)}/></Field>
 <Field label="Descrição" name="learningSubtitle"><textarea name="learningSubtitle" value={subtitle} onChange={e=>setSubtitle(e.target.value)} maxLength={300} className="w-full rounded-lg border border-line bg-surface p-3 text-sm" rows={3}/></Field>
 <Field label="Imagem do banner (capa de curso)" name="learningFeaturedCourseId"><Select name="learningFeaturedCourseId" value={featured} onChange={e=>setFeatured(e.target.value)}><option value="">Degradê padrão</option>{v.courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
 <label className="flex gap-2 text-sm"><input name="learningGroupByCategory" type="checkbox" checked={group} onChange={e=>setGroup(e.target.checked)}/> Agrupar catálogo por categorias</label><SubmitButton>Salvar vitrine</SubmitButton></>}</ActionForm>
 <div><p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Prévia em tempo real</p><div className="relative isolate overflow-hidden rounded-2xl bg-[#161315] p-6 text-white">{image&&<img src={image} alt="" className="absolute inset-0 -z-20 size-full object-cover"/>}<div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/95 to-black/40"/><p className="text-xs font-bold text-orange-300">Minha jornada</p><h3 className="mt-2 text-2xl font-black">{title}</h3><p className="mt-3 text-sm text-white/80">{subtitle}</p><span className="mt-4 inline-block rounded-lg bg-brand px-3 py-2 text-sm font-bold text-brand-fg">Explorar catálogo</span></div><p className="mt-3 text-xs text-muted">{group?"Vitrines separadas por categoria":"Vitrine única de cursos"}</p></div></div></Card>;
}
