"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { cancelEnrollmentAction, enrollAction } from "@/app/actions/courses";
import { attendanceAction, practicalAction } from "@/app/actions/assessments";

export function EnrollForm({ courseId }: { courseId: string }) {
  return (
    <ActionForm action={enrollAction} resetOnSuccess>
      {(s) => (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <input type="hidden" name="courseId" value={courseId} />
          <Field label="E-mail do aluno" name="email" error={s?.fieldErrors?.email}>
            <Input id="email" name="email" type="email" required autoComplete="off" />
          </Field>
          <SubmitButton pendingText="Matriculando…">Matricular</SubmitButton>
          <label className="flex items-center gap-3 text-sm sm:col-span-2"><input type="checkbox" name="renew" className="size-4 accent-[var(--brand)]" />Se já concluiu, abrir nova edição do curso (começa do zero e gera novo certificado)</label>
        </div>
      )}
    </ActionForm>
  );
}

export function CancelEnrollment({ courseId, enrollmentId }: { courseId: string; enrollmentId: string }) {
  return (
    <ActionForm action={cancelEnrollmentAction}>
      {() => (
        <>
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="enrollmentId" value={enrollmentId} />
          <ConfirmButton variant="secondary" message="Cancelar esta matrícula? O aluno perde o acesso ao curso, mas o histórico de progresso é mantido.">Cancelar</ConfirmButton>
        </>
      )}
    </ActionForm>
  );
}

export function PracticalForm({ courseId, enrollmentId }: { courseId: string; enrollmentId: string }) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs font-medium text-brand">Registrar avaliação</summary>
      <ActionForm action={practicalAction} className="mt-2 w-64 !space-y-2">
        {() => (
          <>
            <input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="enrollmentId" value={enrollmentId} />
            <Select name="result" aria-label="Resultado" defaultValue="PASSED"><option value="PASSED">Apto</option><option value="FAILED">Não apto</option></Select>
            <Input name="score" inputMode="numeric" placeholder="Nota 0 a 100 (opcional)" aria-label="Nota" />
            <Input name="location" placeholder="Local (opcional)" aria-label="Local" />
            <Textarea name="notes" rows={2} placeholder="Observações" aria-label="Observações" />
            <SubmitButton>Registrar</SubmitButton>
          </>
        )}
      </ActionForm>
    </details>
  );
}

export function AttendanceForm({ courseId, enrollmentId }: { courseId: string; enrollmentId: string }) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs font-medium text-brand">Registrar frequência</summary>
      <ActionForm action={attendanceAction} className="mt-2 w-64 !space-y-2">
        {(s) => (
          <>
            <input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="enrollmentId" value={enrollmentId} />
            <Input name="percent" inputMode="numeric" placeholder="Frequência total no curso (0 a 100%)" aria-label="Frequência total no curso, em %" />
            {s?.fieldErrors?.percent && <p className="text-xs text-red-600">{s.fieldErrors.percent}</p>}
            <Input name="location" placeholder="Local (opcional)" aria-label="Local" />
            <Textarea name="notes" rows={2} placeholder="Datas e observações" aria-label="Datas e observações" />
            <SubmitButton>Registrar</SubmitButton>
          </>
        )}
      </ActionForm>
    </details>
  );
}
