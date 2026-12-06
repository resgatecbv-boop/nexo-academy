import { redirect } from "next/navigation";
import { AuthCard } from "../auth-card";
import { getAuth } from "@/lib/auth/current";
import { MfaForm } from "./mfa-form";

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const ctx = await getAuth();
  if (!ctx) redirect("/entrar");
  if (!ctx.mfaEnabled || ctx.mfaVerified) redirect("/painel");
  const { next } = await searchParams;
  return (
    <AuthCard title="Verificação em duas etapas" subtitle="Digite o código de 6 dígitos do seu aplicativo autenticador ou um código de recuperação.">
      <MfaForm next={next} />
    </AuthCard>
  );
}
