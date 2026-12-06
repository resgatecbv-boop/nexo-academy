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
      <PageHeader title="Modelo do certificado" description="O logotipo e a cor vêm da identidade visual da empresa. As mudanças valem para os próximos certificados emitidos." />
      <Card className="max-w-2xl"><SettingsForm values={{ signerName: s?.signerName ?? "", signerTitle: s?.signerTitle ?? "", bodyText: s?.bodyText ?? "", footerText: s?.footerText ?? "" }} /></Card>
    </>
  );
}
