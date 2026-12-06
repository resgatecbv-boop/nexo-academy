import { Alert } from "@/components/ui";

/** Espaço reservado: o texto jurídico definitivo deve ser redigido e revisado por advogado antes da produção. */
export function LegalPage({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="mt-6"><Alert>O texto definitivo deste documento ainda será publicado pela instituição, após revisão jurídica (LGPD e Código de Defesa do Consumidor).</Alert></div>
      <div className="mt-6 space-y-3 text-muted">
        <p>Enquanto isso, os dados coletados no cadastro são apenas nome, e-mail e senha (armazenada de forma irreversível). Dados adicionais são solicitados somente quando um curso ou certificado exigir.</p>
        <p>Você pode baixar uma cópia dos seus dados e alterar consentimentos de comunicação a qualquer momento em “Minha conta”.</p>
      </div>
    </div>
  );
}
