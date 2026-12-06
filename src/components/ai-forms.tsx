"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { applyCourseDraftAction, applyQuestionsAction, generateCourseAction, generateQuestionsAction, reindexCourseAction } from "@/app/actions/ai";

export function ReindexForm({ courseId }: { courseId: string }) {
  return (
    <ActionForm action={reindexCourseAction}>
      {() => <><input type="hidden" name="courseId" value={courseId} /><SubmitButton variant="secondary" pendingText="Indexando…">Atualizar base de conhecimento</SubmitButton></>}
    </ActionForm>
  );
}

export function GenerateQuestionsForm({ courseId, lessons }: { courseId: string; lessons: { id: string; label: string }[] }) {
  return (
    <ActionForm action={generateQuestionsAction}>
      {(s) => (
        <>
          <input type="hidden" name="courseId" value={courseId} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantidade" name="quantity" error={s?.fieldErrors?.quantity}><Input id="quantity" name="quantity" type="number" min={1} max={15} defaultValue={5} /></Field>
            <Field label="Dificuldade" name="difficulty"><Select id="difficulty" name="difficulty" defaultValue="2"><option value="1">Fácil</option><option value="2">Média</option><option value="3">Difícil</option></Select></Field>
          </div>
          <Field label="Tipo" name="type"><Select id="type" name="type" defaultValue="SINGLE"><option value="SINGLE">Uma correta</option><option value="MULTIPLE">Várias corretas</option><option value="TRUE_FALSE">Verdadeiro ou falso</option><option value="MIXED">Misturar tipos</option></Select></Field>
          <Field label="Aula de origem" name="lessonId"><Select id="lessonId" name="lessonId" defaultValue=""><option value="">Todo o curso</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</Select></Field>
          <Field label="Foco (opcional)" name="focus" hint="Ex.: classes de incêndio e agentes extintores"><Input id="focus" name="focus" maxLength={500} /></Field>
          <SubmitButton pendingText="Gerando questões… (pode levar até 1 minuto)">Gerar questões para revisão</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function GenerateCourseForm({ levels }: { levels: Record<string, string> }) {
  return (
    <ActionForm action={generateCourseAction}>
      {(s) => (
        <>
          <Field label="Tema do curso" name="topic" error={s?.fieldErrors?.topic}><Input id="topic" name="topic" required maxLength={200} placeholder="Ex.: Primeiros socorros para brigadistas" /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Carga horária (h)" name="workloadHours" error={s?.fieldErrors?.workloadHours}><Input id="workloadHours" name="workloadHours" type="number" min={1} max={400} defaultValue={8} /></Field>
            <Field label="Módulos" name="modules" error={s?.fieldErrors?.modules}><Input id="modules" name="modules" type="number" min={1} max={10} defaultValue={4} /></Field>
            <Field label="Nível" name="level"><Select id="level" name="level" defaultValue="INICIANTE">{Object.entries(levels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
          <Field label="Público-alvo" name="audience"><Input id="audience" name="audience" maxLength={500} placeholder="Ex.: colaboradores sem experiência prévia" /></Field>
          <Field label="Objetivos" name="goals"><Textarea id="goals" name="goals" rows={3} maxLength={1500} /></Field>
          <Field label="Observações para a IA" name="notes" hint="Ex.: incluir estudos de caso; linguagem simples."><Textarea id="notes" name="notes" rows={2} maxLength={1500} /></Field>
          <SubmitButton pendingText="Gerando a proposta… (pode levar alguns minutos)">Gerar proposta de curso</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ApplyCourseForm({ draftId, suggestedCode }: { draftId: string; suggestedCode: string }) {
  return (
    <ActionForm action={applyCourseDraftAction}>
      {(s) => (
        <>
          <input type="hidden" name="draftId" value={draftId} />
          <Field label="Código do novo curso" name="code" error={s?.fieldErrors?.code} hint="2 a 20 caracteres: letras, números e hífen."><Input id="code" name="code" defaultValue={suggestedCode} maxLength={20} required /></Field>
          <SubmitButton pendingText="Criando…">Criar curso em rascunho</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ApplyQuestionsForm({ draftId, children }: { draftId: string; children: React.ReactNode }) {
  return (
    <ActionForm action={applyQuestionsAction}>
      {() => (
        <>
          <input type="hidden" name="draftId" value={draftId} />
          {children}
          <SubmitButton pendingText="Adicionando…">Adicionar selecionadas ao banco</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
