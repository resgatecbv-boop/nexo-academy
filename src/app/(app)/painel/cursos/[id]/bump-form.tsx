"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select } from "@/components/ui";
import { setCourseBumpAction } from "@/app/actions/commerce";

export function BumpForm({ courseId, courses, bumpCourseId, bumpPrice }: { courseId: string; courses: { id: string; title: string; price: string }[]; bumpCourseId: string; bumpPrice: string }) {
  return (
    <ActionForm action={setCourseBumpAction} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end sm:space-y-0">
      {(s) => (
        <>
          <input type="hidden" name="courseId" value={courseId} />
          <Field label="Curso oferecido" name="bumpCourseId" error={s?.fieldErrors?.bumpCourseId}>
            <Select name="bumpCourseId" defaultValue={bumpCourseId}>
              <option value="">Sem oferta extra</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.price})</option>)}
            </Select>
          </Field>
          <Field label="Preço especial (R$)" name="bumpPrice" error={s?.fieldErrors?.bumpPrice}>
            <Input name="bumpPrice" inputMode="decimal" defaultValue={bumpPrice} placeholder="49,90" />
          </Field>
          <SubmitButton>Salvar oferta</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
