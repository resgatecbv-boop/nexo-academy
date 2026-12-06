"use client";

import { Children, useRef, type ReactNode } from "react";

/** Carrossel de capas com rolagem por toque (celular) e setas (computador). */
export function HeroCarousel({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Children.count(children);
  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth, behavior: "smooth" });
  return (
    <div className="relative">
      <div ref={ref} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {Children.map(children, (c) => <div className="w-full shrink-0 snap-start">{c}</div>)}
      </div>
      {count > 1 && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="Anterior" className="absolute right-14 top-4 grid size-9 lg:left-2 lg:right-auto lg:top-1/2 lg:-translate-y-1/2 place-items-center rounded bg-brand text-xl font-bold text-brand-fg shadow">‹</button>
          <button type="button" onClick={() => go(1)} aria-label="Próximo" className="absolute right-3 top-4 grid size-9 lg:top-1/2 lg:-translate-y-1/2 place-items-center rounded bg-brand text-xl font-bold text-brand-fg shadow">›</button>
        </>
      )}
    </div>
  );
}
