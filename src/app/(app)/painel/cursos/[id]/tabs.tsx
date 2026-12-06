"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { ButtonLink, cx } from "@/components/ui";
import { courseStatusAction, deleteCourseAction, duplicateCourseAction } from "@/app/actions/courses";

export function CourseTabs({ courseId }: { courseId: string }) {
  const path = usePathname();
  const base = `/painel/cursos/${courseId}`;
  const tabs = [
    { href: base, label: "Dados do curso", match: (p: string) => p === base },
    { href: `${base}/conteudo`, label: "Módulos e aulas", match: (p: string) => p.startsWith(`${base}/conteudo`) || p.startsWith(`${base}/aulas`) },
    { href: `${base}/avaliacoes`, label: "Avaliações", match: (p: string) => p.startsWith(`${base}/avaliacoes`) },
    { href: `${base}/alunos`, label: "Alunos", match: (p: string) => p.startsWith(`${base}/alunos`) },
  ];
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-line" aria-label="Seções do curso">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.match(path) ? "page" : undefined}
          className={cx("whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium", t.match(path) ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function CourseStatusBar({ courseId, status }: { courseId: string; status: string }) {
  const hidden = <input type="hidden" name="courseId" value={courseId} />;
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ButtonLink variant="secondary" href={`/aprender/${courseId}`}>Pré-visualizar</ButtonLink>
      <ActionForm action={duplicateCourseAction}>{() => <>{hidden}<SubmitButton variant="secondary" pendingText="Duplicando…">Duplicar</SubmitButton></>}</ActionForm>
      {status !== "PUBLISHED" && (
        <ActionForm action={courseStatusAction}>{() => <>{hidden}<input type="hidden" name="status" value="PUBLISHED" /><SubmitButton pendingText="Publicando…">Publicar</SubmitButton></>}</ActionForm>
      )}
      {status === "PUBLISHED" && (
        <ActionForm action={courseStatusAction}>{() => <>{hidden}<input type="hidden" name="status" value="DRAFT" /><SubmitButton variant="secondary">Voltar para rascunho</SubmitButton></>}</ActionForm>
      )}
      {status !== "ARCHIVED" && (
        <ActionForm action={courseStatusAction}>{() => <>{hidden}<input type="hidden" name="status" value="ARCHIVED" /><ConfirmButton variant="secondary" message="Arquivar o curso? Ele sai do catálogo, mas os alunos matriculados mantêm o histórico.">Arquivar</ConfirmButton></>}</ActionForm>
      )}
      {status !== "PUBLISHED" && (
        <ActionForm action={deleteCourseAction}>{() => <>{hidden}<ConfirmButton message="Excluir este curso definitivamente? Só é possível se não houver matrículas.">Excluir</ConfirmButton></>}</ActionForm>
      )}
    </div>
  );
}
