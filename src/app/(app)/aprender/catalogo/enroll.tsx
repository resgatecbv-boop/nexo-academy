"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { selfEnrollAction } from "@/app/actions/courses";

export function EnrollButton({ courseId }: { courseId: string }) {
  return (
    <ActionForm action={selfEnrollAction} className="space-y-2">
      {() => <><input type="hidden" name="courseId" value={courseId} /><SubmitButton pendingText="Matriculando…">Começar agora</SubmitButton></>}
    </ActionForm>
  );
}
