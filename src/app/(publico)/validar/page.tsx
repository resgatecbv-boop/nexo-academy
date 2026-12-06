import type { Metadata } from "next";
import { validateCodeAction } from "@/app/actions/assessments";
import { Alert } from "@/components/ui";

export const metadata: Metadata = { title: "Validar certificado" };

export default async function ValidatePage({ searchParams }: { searchParams: Promise<{ invalido?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-3xl font-extrabold tracking-tight">Validar certificado</h1>
      <p className="mt-2 text-muted">Digite o código impresso no certificado (ex.: ABCD-EF23-GH45) ou leia o QR Code.</p>
      {sp.invalido && <div className="mt-4"><Alert tone="error">Código em formato inválido. Ele tem 12 letras e números.</Alert></div>}
      <form action={validateCodeAction} className="mt-6 flex gap-2">
        <input name="code" required placeholder="XXXX-XXXX-XXXX" aria-label="Código do certificado" className="min-h-11 flex-1 rounded-lg border border-line bg-surface px-3 font-mono uppercase" />
        <button className="min-h-11 rounded-lg bg-brand px-4 font-semibold text-brand-fg hover:bg-brand-strong">Validar</button>
      </form>
    </div>
  );
}
