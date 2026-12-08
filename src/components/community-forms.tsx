"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Select, Textarea } from "@/components/ui";
import { communityPostAction } from "@/app/actions/community";

export function CommunityPostForm({ courseId, parentId, moderator }: { courseId?: string | null; parentId?: string; moderator?: boolean }) {
  const id = `community-${parentId ?? "novo"}`;
  return (
    <ActionForm action={communityPostAction} resetOnSuccess className="space-y-3">
      {(s) => (
        <>
          {courseId && <input type="hidden" name="courseId" value={courseId} />}
          {parentId && <input type="hidden" name="parentId" value={parentId} />}
          <label className="sr-only" htmlFor={id}>{parentId ? "Comentar" : "Nova publicação"}</label>
          <Textarea id={id} name="body" rows={parentId ? 2 : 3} maxLength={5000} required
            placeholder={parentId ? "Escreva um comentário…" : "Compartilhe uma conquista, uma dúvida ou uma dica com a turma…"} />
          {s?.fieldErrors?.body && <p className="text-sm text-red-700">{s.fieldErrors.body[0]}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {!parentId && (
              <Select name="kind" defaultValue="POST" className="w-52" aria-label="Tipo de publicação">
                <option value="POST">Publicação</option>
                <option value="QUESTION">Pergunta</option>
                {moderator && <option value="ANNOUNCEMENT">Comunicado (fica fixado)</option>}
              </Select>
            )}
            <SubmitButton variant={parentId ? "secondary" : "primary"} pendingText="Enviando…">{parentId ? "Comentar" : "Publicar"}</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
