"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import type { ActionState } from "@/lib/errors";

export type CourseFormValues = {
  id?: string; title?: string; code?: string; subtitle?: string | null; description?: string | null; objectives?: string | null;
  targetAudience?: string | null; prerequisitesText?: string | null; syllabus?: string | null; workloadMinutes?: number; modality?: string; level?: string;
  categoryId?: string | null; ownerId?: string; introVideoUrl?: string | null; priceCents?: number | null; promoPriceCents?: number | null; accessDays?: number | null;
  publishAt?: Date | null; closeAt?: Date | null; offerEndsAt?: Date | null; minGrade?: number | null; minAttendance?: number | null; requiresPractical?: boolean; certificateEnabled?: boolean; certificateValidityMonths?: number | null; isTemplate?: boolean;
  instructorIds?: string[];
};

type Opt = { id: string; name: string };

const money = (c?: number | null) => (c === null || c === undefined ? "" : (c / 100).toFixed(2).replace(".", ","));
/** Data no formato do campo datetime-local, no fuso da empresa (o servidor lê o campo nesse mesmo fuso). */
const dtIn = (tz: string) => (d?: Date | null) => (d ? new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d)).replace(" ", "T") : "");

export function CourseForm({ action, values = {}, categories, teachers, modalities, levels, canChooseOwner, submitLabel, tz = "America/Sao_Paulo" }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  values?: CourseFormValues; categories: Opt[]; teachers: Opt[]; modalities: Record<string, string>; levels: Record<string, string>;
  canChooseOwner: boolean; submitLabel: string; tz?: string;
}) {
  const v = values;
  const dt = dtIn(tz);
  return (
    <ActionForm action={action}>
      {(s) => {
        const e = s?.fieldErrors;
        return (
          <>
            {v.id && <input type="hidden" name="courseId" value={v.id} />}
            <Section title="Identificação">
              <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
                <Field label="Nome do curso" name="title" error={e?.title}><Input name="title" defaultValue={v.title} required /></Field>
                <Field label="Código" name="code" error={e?.code} hint="Ex.: NR35-01"><Input name="code" defaultValue={v.code} required className="uppercase" /></Field>
              </div>
              <Field label="Subtítulo" name="subtitle" error={e?.subtitle}><Input name="subtitle" defaultValue={v.subtitle ?? ""} /></Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Categoria" name="categoryId"><Select name="categoryId" defaultValue={v.categoryId ?? ""}><option value="">Sem categoria</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
                <Field label="Modalidade" name="modality"><Select name="modality" defaultValue={v.modality ?? "ONLINE"}>{Object.entries(modalities).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Nível" name="level"><Select name="level" defaultValue={v.level ?? "INICIANTE"}>{Object.entries(levels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              </div>
            </Section>

            <Section title="Equipe">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Professor responsável" name="ownerId" hint={canChooseOwner ? undefined : "Você é o responsável pelos cursos que cria."}>
                  <Select name="ownerId" defaultValue={v.ownerId ?? ""} disabled={!canChooseOwner}>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
                </Field>
                {v.id && (
                  <Field label="Instrutores adicionais" name="instructors" hint="Segure Ctrl (ou Cmd) para escolher vários.">
                    <Select name="instructors" multiple defaultValue={v.instructorIds ?? []} className="min-h-24">{teachers.filter((t) => t.id !== v.ownerId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
                  </Field>
                )}
              </div>
            </Section>

            <Section title="Apresentação">
              <Field label="Descrição" name="description"><Textarea name="description" rows={4} defaultValue={v.description ?? ""} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Objetivos" name="objectives"><Textarea name="objectives" rows={3} defaultValue={v.objectives ?? ""} /></Field>
                <Field label="Público-alvo" name="targetAudience"><Textarea name="targetAudience" rows={3} defaultValue={v.targetAudience ?? ""} /></Field>
              </div>
              <Field label="Pré-requisitos" name="prerequisitesText"><Textarea name="prerequisitesText" rows={2} defaultValue={v.prerequisitesText ?? ""} /></Field>
              <Field label="Conteúdo programático" name="syllabus" hint="Usado na página do curso e, na Etapa 4, no verso do certificado."><Textarea name="syllabus" rows={5} defaultValue={v.syllabus ?? ""} /></Field>
              <Field label="Vídeo de apresentação (link)" name="introVideoUrl" error={e?.introVideoUrl}><Input name="introVideoUrl" type="url" placeholder="https://www.youtube.com/watch?v=…" defaultValue={v.introVideoUrl ?? ""} /></Field>
            </Section>

            <Section title="Carga horária, acesso e preço">
              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Carga horária (h)" name="workloadHours" error={e?.workloadHours}><Input name="workloadHours" inputMode="decimal" defaultValue={v.workloadMinutes ? String(v.workloadMinutes / 60).replace(".", ",") : ""} /></Field>
                <Field label="Validade do acesso (dias)" name="accessDays" error={e?.accessDays} hint="Vazio = sem prazo"><Input name="accessDays" inputMode="numeric" defaultValue={v.accessDays ?? ""} /></Field>
                <Field label="Preço (R$)" name="price" error={e?.price} hint="Vazio = a definir (não vende). Para oferecer de graça, digite 0."><Input name="price" inputMode="decimal" defaultValue={money(v.priceCents)} /></Field>
                <Field label="Preço promocional (R$)" name="promoPrice" error={e?.promoPrice}><Input name="promoPrice" inputMode="decimal" defaultValue={money(v.promoPriceCents)} /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Data de publicação" name="publishAt" error={e?.publishAt}><Input name="publishAt" type="datetime-local" defaultValue={dt(v.publishAt)} /></Field>
                <Field label="Encerramento das matrículas" name="closeAt" error={e?.closeAt}><Input name="closeAt" type="datetime-local" defaultValue={dt(v.closeAt)} /></Field>
              </div>
              <div className="sm:max-w-sm"><Field label="Fim da oferta (contador da página de venda)" name="offerEndsAt" error={e?.offerEndsAt} hint="Vazio = usa o contador geral de Identidade visual › Páginas de venda."><Input name="offerEndsAt" type="datetime-local" defaultValue={dt(v.offerEndsAt)} /></Field></div>
            </Section>

            <Section title="Critérios de conclusão">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nota mínima (0 a 100)" name="minGrade" error={e?.minGrade} hint="Nas provas finais, quando a prova não define a sua. Padrão: 70."><Input name="minGrade" inputMode="numeric" defaultValue={v.minGrade ?? ""} /></Field>
                <Field label="Frequência mínima (%)" name="minAttendance" error={e?.minAttendance} hint="Obrigatória para publicar curso presencial ou híbrido. Sem a frequência registrada, o certificado não sai."><Input name="minAttendance" inputMode="numeric" defaultValue={v.minAttendance ?? ""} /></Field>
              </div>
              <Check name="requiresPractical" checked={v.requiresPractical} label="Exige avaliação prática registrada por instrutor" />
              <Check name="certificateEnabled" checked={v.certificateEnabled} label="Emite certificado automaticamente ao concluir" />
              <div className="sm:max-w-xs"><Field label="Validade do certificado (meses)" name="certificateValidityMonths" error={e?.certificateValidityMonths} hint="Vazio = sem vencimento. Ex.: 12 para reciclagem anual."><Input name="certificateValidityMonths" inputMode="numeric" defaultValue={v.certificateValidityMonths ?? ""} /></Field></div>
              <Check name="isTemplate" checked={v.isTemplate} label="Usar como modelo reutilizável (não aparece no catálogo)" />
            </Section>
            <SubmitButton>{submitLabel}</SubmitButton>
          </>
        );
      }}
    </ActionForm>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset className="space-y-4 rounded-xl border border-line p-4"><legend className="px-1 text-sm font-semibold">{title}</legend>{children}</fieldset>;
}
function Check({ name, label, checked }: { name: string; label: string; checked?: boolean }) {
  return <label className="flex items-center gap-3 text-sm"><input type="checkbox" name={name} defaultChecked={checked} className="size-4 accent-[var(--brand)]" />{label}</label>;
}
