/* eslint-disable @next/next/no-img-element */
import { Slashes } from "@/components/ui";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-6xl px-4 py-8 sm:py-14 lg:grid-cols-2">
      <section className="relative isolate hidden min-h-[520px] flex-col justify-end overflow-hidden p-10 lg:flex" aria-hidden>
        <img src="/brand/equipe.webp" alt="" className="absolute inset-0 -z-20 size-full object-cover object-[60%_20%]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#0B0B0C_12%,transparent_65%)]" />
        <Slashes />
        <p className="display mt-4 text-3xl font-extrabold">Aprenda. Evolua. Transforme.</p>
        <p className="mt-3 max-w-sm text-white/85">Cursos, mentorias e certificados em um só lugar.</p>
      </section>
      <div className="flex min-w-0 flex-col justify-center bg-surface p-6 sm:p-10">
        <h1 className="text-3xl font-extrabold">{title}</h1>
        {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
        <div className="mt-7">{children}</div>
      </div>
    </div>
  );
}
