"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Textarea } from "@/components/ui";
import { certificateSettingsAction } from "@/app/actions/assessments";

export function SettingsForm({ values }: { values: { signerName: string; signerTitle: string; secondSignerName: string; secondSignerTitle: string; bodyText: string; footerText: string } }) {
  return (
    <ActionForm action={certificateSettingsAction}>
      {() => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome de quem assina" name="signerName"><Input id="signerName" name="signerName" defaultValue={values.signerName} /></Field>
            <Field label="Cargo / registro" name="signerTitle" hint="Ex.: Responsável técnico — CREA 000000"><Input id="signerTitle" name="signerTitle" defaultValue={values.signerTitle} /></Field>
            <Field label="Segunda assinatura (opcional)" name="secondSignerName"><Input id="secondSignerName" name="secondSignerName" defaultValue={values.secondSignerName} /></Field>
            <Field label="Cargo da segunda assinatura" name="secondSignerTitle" hint="Ex.: Diretora Geral"><Input id="secondSignerTitle" name="secondSignerTitle" defaultValue={values.secondSignerTitle} /></Field>
          </div>
          <Field label="Texto do certificado" name="bodyText" hint="Use {aluno}, {curso}, {modalidade}, {carga} e {data}. Vazio = texto padrão.">
            <Textarea id="bodyText" name="bodyText" rows={4} defaultValue={values.bodyText} placeholder="Certificamos que {aluno} concluiu com aproveitamento o treinamento {curso}, na modalidade {modalidade}, com carga horária de {carga}, em {data}." />
          </Field>
          <Field label="Observações" name="footerText" hint="Sai em letra menor, abaixo do texto. Ex.: base legal (NR), CNPJ, endereço."><Textarea id="footerText" name="footerText" rows={2} defaultValue={values.footerText} /></Field>
          <SubmitButton>Salvar modelo</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
