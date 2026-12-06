"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { cancelEnrollmentAction, enrollAction } from "@/app/actions/courses";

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
