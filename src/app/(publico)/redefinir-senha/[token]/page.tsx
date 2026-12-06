import Link from "next/link";
import { AuthCard } from "../../auth-card";
import { NewPasswordForm } from "../../new-password-form";
import { peekToken } from "@/lib/auth/tokens";
import { Alert } from "@/components/ui";

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await peekToken(token, ["PASSWORD_RESET"]);
  return (
    <AuthCard title="Criar nova senha">
      {t ? <NewPasswordForm token={token} cta="Salvar nova senha" /> : (
        <><Alert tone="error">Este link é inválido ou expirou.</Alert>
        <p className="mt-4 text-sm"><Link href="/recuperar-senha" className="text-brand hover:underline">Solicitar um novo link</Link></p></>
      )}
    </AuthCard>
  );
}
