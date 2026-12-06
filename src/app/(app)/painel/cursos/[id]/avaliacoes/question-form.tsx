"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { createQuestionAction, updateQuestionAction } from "@/app/actions/assessments";

type Q = { id: string; type: string; statement: string; explanation: string | null; difficulty: number; tags: string[]; options: { text: string; correct: boolean }[] };

export function QuestionForm({ courseId, question }: { courseId: string; question?: Q }) {
  const [type, setType] = useState(question?.type ?? "SINGLE");
  const initial = question && question.type !== "TRUE_FALSE" ? question.options : [{ text: "", correct: false }, { text: "", correct: false }, { text: "", correct: false }, { text: "", correct: false }];
  const [count, setCount] = useState(Math.max(initial.length, 2));
  const tf = question?.type === "TRUE_FALSE" ? (question.options.find((o) => o.correct)?.text === "Verdadeiro" ? "true" : "false") : undefined;
  return (
    <ActionForm action={question ? updateQuestionAction : createQuestionAction} resetOnSuccess={!question}>
      {(s) => (
        <>
          <input type="hidden" name="courseId" value={courseId} />
          {question && <input type="hidden" name="questionId" value={question.id} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo" name="type"><Select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="SINGLE">Uma alternativa correta</option><option value="MULTIPLE">Várias alternativas corretas</option><option value="TRUE_FALSE">Verdadeiro ou falso</option>
            </Select></Field>
            <Field label="Dificuldade" name="difficulty"><Select id="difficulty" name="difficulty" defaultValue={String(question?.difficulty ?? 2)}><option value="1">Fácil</option><option value="2">Média</option><option value="3">Difícil</option></Select></Field>
          </div>
          <Field label={type === "TRUE_FALSE" ? "Afirmação" : "Enunciado"} name="statement" error={s?.fieldErrors?.statement}><Textarea id="statement" name="statement" rows={3} defaultValue={question?.statement} required /></Field>
          {type === "TRUE_FALSE" ? (
            <fieldset className="flex gap-6 text-sm">
              <legend className="mb-2 font-medium">Gabarito</legend>
              <label className="flex items-center gap-2"><input type="radio" name="tfAnswer" value="true" defaultChecked={tf === "true"} className="size-4 accent-[var(--brand)]" /> Verdadeira</label>
              <label className="flex items-center gap-2"><input type="radio" name="tfAnswer" value="false" defaultChecked={tf === "false"} className="size-4 accent-[var(--brand)]" /> Falsa</label>
            </fieldset>
          ) : (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Alternativas <span className="font-normal text-muted">(marque {type === "SINGLE" ? "a correta" : "as corretas"})</span></legend>
              {Array.from({ length: count }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  {type === "SINGLE"
                    ? <input type="radio" name="correct" value={String(i)} defaultChecked={initial[i]?.correct} aria-label={`Alternativa ${i + 1} correta`} className="size-5 shrink-0 accent-[var(--brand)]" />
                    : <input type="checkbox" name={`correct${i}`} defaultChecked={initial[i]?.correct} aria-label={`Alternativa ${i + 1} correta`} className="size-5 shrink-0 accent-[var(--brand)]" />}
                  <Input name={`opt${i}`} defaultValue={initial[i]?.text} placeholder={`Alternativa ${String.fromCharCode(65 + i)}`} aria-label={`Texto da alternativa ${i + 1}`} />
                </div>
              ))}
              {count < 8 && <Button type="button" variant="ghost" onClick={() => setCount(count + 1)}>+ Alternativa</Button>}
            </fieldset>
          )}
          <Field label="Comentário do gabarito (opcional)" name="explanation"><Textarea id="explanation" name="explanation" rows={2} defaultValue={question?.explanation ?? ""} /></Field>
          <Field label="Etiquetas (separadas por vírgula)" name="tags" hint="Ex.: extintores, classes de fogo"><Input id="tags" name="tags" defaultValue={question?.tags.join(", ")} /></Field>
          <SubmitButton>{question ? "Salvar questão" : "Adicionar ao banco"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
