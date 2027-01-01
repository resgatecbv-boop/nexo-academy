"use client";
/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import { ButtonLink, cx } from "@/components/ui";

/** `poster` é a capa vertical do curso: já traz o título, então aparece inteira ao lado do texto. */
type Slide = { title: string; subtitle: string; image: string; poster: string | null; href: string; label: string };

export function CampaignCarousel({ slides }: { slides: Slide[] }) {
  const [index, setIndex] = useState(0);
  const i = Math.min(index, slides.length - 1), s = slides[i];
  if (!s) return null;
  const arrow = "grid size-11 place-items-center border border-white/40 text-xl hover:bg-white/10";
  return (
    <section aria-label="Campanhas em destaque" className="cut cut-lg relative isolate flex min-h-[380px] items-center justify-between gap-8 overflow-hidden bg-surface px-6 py-10 sm:min-h-[440px] sm:px-12">
      {!s.poster && <><img src={s.image} alt="" className="absolute inset-0 -z-20 size-full object-cover object-[80%_30%]" /><div className="absolute inset-0 -z-10 bg-black/55 sm:bg-transparent sm:bg-[linear-gradient(90deg,#0B0B0C_30%,rgb(11_11_12/.25)_80%)]" /></>}
      <div className="max-w-xl">
        <h1 className="text-3xl font-extrabold sm:text-5xl">{s.title}</h1>
        <p className="mt-4 max-w-[46ch] text-lg text-white/85">{s.subtitle}</p>
        <div className="mt-7 flex flex-wrap gap-3"><ButtonLink href={s.href}>{s.label}</ButtonLink><ButtonLink href="/aprender" variant="secondary">Meus cursos</ButtonLink></div>
        {slides.length > 1 && (
          <div className="mt-8 flex items-center gap-3">
            <button type="button" aria-label="Campanha anterior" onClick={() => setIndex((i + slides.length - 1) % slides.length)} className={arrow}>‹</button>
            {slides.map((x, n) => <button key={n} type="button" onClick={() => setIndex(n)} aria-label={x.title} aria-pressed={n === i} className={cx("h-2", n === i ? "w-10 bg-attention" : "w-4 bg-white/40")} />)}
            <button type="button" aria-label="Próxima campanha" onClick={() => setIndex((i + 1) % slides.length)} className={arrow}>›</button>
          </div>
        )}
      </div>
      {s.poster && <img src={s.poster} alt="" className="hidden w-64 shrink-0 md:block" />}
    </section>
  );
}
