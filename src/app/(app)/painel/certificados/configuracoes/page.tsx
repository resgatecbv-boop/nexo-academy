import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getSettings } from "@/server/certificates";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm } from "./form";

export const metadata = { title: "Modelo do certificado" };

export default async function CertificateSettingsPage() {
  const ctx = await requireAuth();
  const s = await getSettings(ctx);
  return (
    <>
      <Link href="/painel/certificados" className="text-sm text-brand hover:underline">← Certificados</Link>
      <PageHeader title="Modelo do certificado" description="O logotipo e a cor vêm da identidade visual da empresa. Nome e cargo do responsável são registrados na emissão; textos e identidade visual são aplicados ao gerar o PDF." />
      <div className="mb-5 rounded-xl border border-line bg-surface p-5"><h2 className="font-semibold">Padrão de emissão</h2><p className="mt-2 text-sm text-muted">A4 horizontal, identificação da empresa, nome do aluno, carga horária, responsável, código individual, QR Code e páginas complementares com conteúdo programático. Use logo PNG ou JPEG para exibição no PDF.</p><p className="mt-2 text-sm text-muted">O nome do responsável não equivale a assinatura digital certificada.</p></div><Card className="max-w-2xl"><SettingsForm values={{ signerName: s?.signerName ?? "", signerTitle: s?.signerTitle ?? "", bodyText: s?.bodyText ?? "", footerText: s?.footerText ?? "" }} /></Card>
    </>
  );
}
