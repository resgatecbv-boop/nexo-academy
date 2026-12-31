"use client";

import { ActionForm, ConfirmButton } from "@/components/form";
import { selfEnrollAction } from "@/app/actions/courses";

export function RestartButton({ courseId }: { courseId: string }) {
  return (
    <ActionForm action={selfEnrollAction} className="space-y-2">
      {() => <><input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="renew" value="on" /><ConfirmButton variant="secondary" message="Refazer o curso desde o início? Seu certificado atual continua guardado e, ao concluir de novo, você recebe outro.">Refazer curso</ConfirmButton></>}
    </ActionForm>
  );
}
