"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { aiSettingsAction } from "@/app/actions/ai";

type S = { enabled: boolean; tutorEnabled: boolean; authoringEnabled: boolean; adminEnabled: boolean; marketingEnabled: boolean; monthlyTokenLimit: number; userDailyMessages: number };

export function AiSettingsForm({ values }: { values: S }) {
  const box = (name: keyof S, label: string, hint: string) => (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={!!values[name]} className="mt-1 size-4 accent-[var(--brand)]" />
      <span><span className="font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
    </label>
  );
  return (
    <ActionForm action={aiSettingsAction}>
      {(s) => (
        <>
          <div className="space-y-3">
            {box("enabled", "IA ativada na empresa", "Desligar interrompe todos os recursos de IA.")}
            {box("tutorEnabled", "Tutor do aluno", "Responde com base no material das aulas liberadas para cada aluno.")}
            {box("authoringEnabled", "Criação de cursos e questões", "Gera rascunhos que o professor revisa antes de usar.")}
            {box("adminEnabled", "Assistente administrativo", "Consultas somente leitura, limitadas ao cargo de quem pergunta.")}
            {box("marketingEnabled", "Agente espião e redes sociais", "Pesquisa na internet o que mais vende e escreve conteúdo para Facebook, Instagram e TikTok. Gasta mais tokens por causa das buscas.")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Limite mensal de tokens da empresa" name="monthlyTokenLimit" error={s?.fieldErrors?.monthlyTokenLimit} hint="Entrada + saída. Ao atingir, a IA fica indisponível até o próximo mês.">
              <Input id="monthlyTokenLimit" name="monthlyTokenLimit" type="number" min={0} step={1000} defaultValue={values.monthlyTokenLimit} />
            </Field>
            <Field label="Solicitações por usuário a cada 24 h" name="userDailyMessages" error={s?.fieldErrors?.userDailyMessages}>
              <Input id="userDailyMessages" name="userDailyMessages" type="number" min={1} defaultValue={values.userDailyMessages} />
            </Field>
          </div>
          <SubmitButton>Salvar configurações</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
