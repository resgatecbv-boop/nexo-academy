export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return <div className="mx-auto grid w-full max-w-5xl overflow-hidden px-4 py-8 sm:py-14 lg:grid-cols-2">
    <section className="relative hidden min-h-[480px] flex-col justify-between overflow-hidden rounded-l-3xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-orange-950 p-10 text-white lg:flex">
      <img src="/brand/banner-login.webp" alt="" className="absolute inset-0 size-full object-cover object-left"/><div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/20"/>
      <img src="/brand/nexo-academy-oficial.webp" alt="Nexo Academy" className="relative w-52 object-contain"/>
      <div className="relative"><h2 className="text-4xl font-black tracking-tight">Aprenda. Evolua. Transforme.</h2><p className="mt-5 max-w-sm text-zinc-300">Sua jornada de formação profissional, cursos e mentorias em um só ambiente.</p></div>
      <p className="relative text-sm text-zinc-400">Educação que conecta conhecimento e prática.</p>
    </section>
    <div className="nexo-panel flex min-w-0 flex-col justify-center rounded-3xl border border-line bg-surface p-6 sm:p-10 lg:rounded-l-none">
      <p className="mb-3 text-xs font-bold uppercase tracking-widest text-brand">Área de acesso</p>
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      {subtitle&&<p className="mt-2 text-sm text-muted">{subtitle}</p>}
      <div className="mt-7">{children}</div>
    </div>
  </div>;
}
