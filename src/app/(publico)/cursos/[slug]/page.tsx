import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { companyBaseUrl, resolvePublicCompany } from "@/server/tenant";
import { coursePrice, hasAccess, hasCompleted, salesPage } from "@/server/commerce";
import { LEVELS, MODALITIES } from "@/server/courses";
import { getAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { parseEmbedUrl } from "@/lib/embed";
import { paymentsAvailable } from "@/lib/payments";
import { Alert, ButtonLink, SectionTitle } from "@/components/ui";
import { PriceTag } from "@/components/course-card";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { AccentLink, HighlightCircle, SalesHero, SalesPrice, SalesTheme, WhatsAppButton, whatsappLink } from "@/components/sales";
import { academyCover } from "@/lib/academy-art";
import { BuyButtons } from "../buy";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ adicionado?: string }> };

async function load(slug: string) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  if (!company) return null;
  try { return await salesPage(company.id, slug); } catch (e) { if (e instanceof AppError) return null; throw e; }
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await load((await params).slug);
  if (!c) return { title: "Curso não encontrado" };
  const meta = { title: c.title, description: c.subtitle ?? undefined };
  const banner = imageUrl("curso-banner", c.id, c.bannerKey, c.bannerVersion);
  const company = banner && (await resolvePublicCompany((await headers()).get("host")));
  // Prévia do link no WhatsApp e nas redes: precisa do endereço completo da imagem.
  return company ? { ...meta, openGraph: { ...meta, type: "website", images: [{ url: companyBaseUrl(company) + banner }] }, twitter: { card: "summary_large_image" } } : meta;
}

function Section({ title, text }: { title: string; text: string | null }) {
  if (!text) return null;
  return <section className="mt-12"><SectionTitle title={title} className="mb-4" /><p className="whitespace-pre-line leading-relaxed">{text}</p></section>;
}

export default async function SalesPage({ params, searchParams }: P) {
  const { slug } = await params;
  const sp = await searchParams;
  const course = await load(slug);
  if (!course) return <div className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">Curso não encontrado</h1><Link href="/cursos" className="mt-4 inline-block text-brand hover:underline">Ver todos os cursos</Link></div>;
  const ctx = await getAuth();
  const owned = ctx ? await hasAccess(ctx.userId, course.id) : false;
  const completed = ctx ? await hasCompleted(ctx.userId, course.id) : false;
  const price = coursePrice(course);
  const closed = !!course.closeAt && course.closeAt < new Date();
  const video = course.introVideoUrl ? parseEmbedUrl(course.introVideoUrl) : null;
  const lessons = course.modules.reduce((s, m) => s + m.lessons.length, 0);
  const team = [course.owner.name, ...course.instructors.map((i) => i.user.name)].filter((v, i, a) => a.indexOf(v) === i);
  const cfg = await salesConfig(course.companyId);
  const cover = imageUrl("curso", course.id, course.coverKey, course.coverVersion) ?? academyCover(course.title);
  const wa = whatsappLink(cfg, `o curso ${course.title}`);
  return (
    <SalesTheme cfg={cfg}>
      <SalesHero
        poster={cover}
        eyebrow={course.category?.name ?? MODALITIES[course.modality]}
        title={course.title}
        price={<SalesPrice price={course.priceCents} promo={course.promoPriceCents} className="text-2xl text-white" />}
        subtitle={course.subtitle}
        offerEnd={closed || owned ? null : course.offerEndsAt ?? cfg.offerEndsAt} offerLabel={cfg.offerLabel}
        actions={<>
          {owned ? <AccentLink href={`/aprender/${course.id}`}>Ir para o curso</AccentLink> : <a href="#inscricao" className="cut inline-flex min-h-11 items-center bg-brand px-5 text-[15px] font-bold text-brand-fg hover:bg-brand-strong">Quero me inscrever</a>}
          <WhatsAppButton href={wa} />
        </>}
      />
    <div className="paper bg-bg text-ink"><div className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_380px] lg:py-16">
      <div className="min-w-0">
        <Link href="/cursos" className="text-sm font-semibold text-brand hover:underline">← Todos os cursos</Link>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <HighlightCircle icon="star" title={MODALITIES[course.modality]} text={`Nível ${LEVELS[course.level].toLowerCase()}`} />
          <HighlightCircle icon="clock" title={course.workloadMinutes > 0 ? `${Math.round(course.workloadMinutes / 60)} h de conteúdo` : `${lessons} aula${lessons === 1 ? "" : "s"}`} text={course.accessDays ? `Acesso por ${course.accessDays} dias` : "Acesso sem prazo de expiração"} />
          <HighlightCircle icon="shield" title={course.certificateEnabled ? "Certificado" : "Conteúdo prático"} text={course.certificateEnabled ? "Emitido ao concluir, com código de validação." : "Aulas objetivas para aplicar no dia a dia."} />
          <HighlightCircle icon="users" title={team.length > 1 ? "Professores" : "Professor"} text={team.join(", ")} />
        </div>
        {video && <div className="mt-10 aspect-video overflow-hidden rounded-2xl bg-black"><iframe src={video.embed} title="Vídeo de apresentação" className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>}
        <Section title="Sobre o curso" text={course.description} />
        <Section title="O que você vai aprender" text={course.objectives} />
        <Section title="Para quem é" text={course.targetAudience} />
        <Section title="Pré-requisitos" text={course.prerequisitesText} />
        <section className="mt-12">
          <SectionTitle title="Conteúdo do curso" text={`${course.modules.length} módulo(s), ${lessons} aula(s)`} className="mb-4" />
          <div className=" space-y-3">
            {course.modules.filter((m) => m.lessons.length).map((m) => (
              <details key={m.id} className="rounded-xl border border-line bg-surface" open={m.position === 1}>
                <summary className="cursor-pointer px-4 py-3 font-semibold">Módulo {m.position}: {m.title} <span className="text-sm font-normal text-muted">({m.lessons.length} aula(s))</span></summary>
                <ol className="divide-y divide-line border-t border-line">
                  {m.lessons.map((l) => <li key={l.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span>{l.title}</span><span className="shrink-0 text-muted">{l.isPreview ? "Demonstração · " : ""}{l.durationMinutes ? `${l.durationMinutes} min` : ""}</span></li>)}
                </ol>
              </details>
            ))}
          </div>
        </section>
        <Section title="Conteúdo programático" text={course.syllabus} />
      </div>

      <aside id="inscricao" className="scroll-mt-6 lg:sticky lg:top-6 lg:self-start">
        <div className="dark cut cut-lg bg-bg p-7 text-ink">
          <PriceTag price={course.priceCents} promo={course.promoPriceCents} className="display text-4xl font-extrabold" />
          {sp.adicionado && <div className="mt-3"><Alert tone="success">Curso adicionado ao carrinho. <Link href="/carrinho" className="font-semibold underline">Ver carrinho</Link></Alert></div>}
          <div className="mt-4">
            {owned && <ButtonLink href={`/aprender/${course.id}`} className="w-full">Ir para o curso</ButtonLink>}
            {completed && !closed && price !== null && <p className="my-3 text-sm text-muted">Você já concluiu este curso. Se quiser refazer, uma nova edição começa do zero e gera outro certificado. O certificado anterior continua guardado.</p>}
            {owned && !completed ? null
              : closed ? <Alert>As matrículas deste curso estão encerradas.</Alert>
              : price === null ? <Alert>O preço deste curso ainda será definido. Fale com a escola para saber mais.</Alert>
              : <BuyButtons courseId={course.id} back={`/cursos/${course.slug}`} free={price <= 0} renew={completed} paymentsOn={paymentsAvailable()} />}
            <WhatsAppButton href={wa} className="mt-2 w-full" />
          </div>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted">Modalidade</dt><dd>{MODALITIES[course.modality]}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Nível</dt><dd>{LEVELS[course.level]}</dd></div>
            {course.workloadMinutes > 0 && <div className="flex justify-between gap-2"><dt className="text-muted">Carga horária</dt><dd>{Math.round(course.workloadMinutes / 60)} h</dd></div>}
            <div className="flex justify-between gap-2"><dt className="text-muted">Acesso</dt><dd>{course.accessDays ? `${course.accessDays} dias` : "Sem prazo de expiração"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">{team.length > 1 ? "Professores" : "Professor"}</dt><dd className="text-right">{team.join(", ")}</dd></div>
            {course.certificateEnabled && <div className="flex justify-between gap-2"><dt className="text-muted">Certificado</dt><dd>Sim, ao concluir</dd></div>}
          </dl>
          {price !== null && price > 0 && <p className="mt-4 text-xs text-muted">Pagamento por Pix ou cartão na página segura do provedor. Os dados do cartão não passam pela plataforma.</p>}
        </div>
      </aside>
    </div></div>
    </SalesTheme>
  );
}
