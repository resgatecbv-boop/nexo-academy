import Link from "next/link";
import { headers } from "next/headers";
import { resolvePublicCompany } from "@/server/tenant";
import { ButtonLink } from "@/components/ui";
import { getAuth } from "@/lib/auth/current";

export default async function Home() {
  const [company, ctx] = await Promise.all([resolvePublicCompany((await headers()).get("host")), getAuth()]);
  const name = company?.branding?.displayName ?? company?.name ?? "Nexo Academy";
  return (
    <section className="relative overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-brand-soft via-bg to-bg" aria-hidden />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-2 lg:items-center">
        <div className="fade-in">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand">{company?.branding?.tagline ?? "Cursos, mentorias e treinamentos"}</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{name}</h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Ambiente de aprendizagem com cursos, trilhas, mentorias e certificação, acessível pelo computador e pelo celular.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {ctx ? (
              <ButtonLink href="/painel">Ir para o meu painel</ButtonLink>
            ) : (
              <>
                <ButtonLink href="/cadastro">Criar minha conta</ButtonLink>
                <ButtonLink href="/entrar" variant="secondary">Já tenho conta</ButtonLink>
              </>
            )}
          </div>
          <p className="mt-6"><Link href="/cursos" className="font-semibold text-brand hover:underline">Ver todos os cursos →</Link></p>
        </div>
        <div className="hidden lg:block" aria-hidden>
          <div className="grid grid-cols-2 gap-4">
            {["Cursos e trilhas", "Mentorias", "Certificados verificáveis", "Treinamentos corporativos"].map((t) => (
              <div key={t} className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
                <div className="mb-4 h-2 w-10 rounded-full bg-brand" />
                <p className="font-semibold">{t}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
