import { AuthCard } from "../../auth-card";
import { NewPasswordForm } from "../../new-password-form";
import { peekToken } from "@/lib/auth/tokens";
import { Alert } from "@/components/ui";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await peekToken(token, ["INVITE", "PASSWORD_RESET"]);
  return (
    <AuthCard title="Boas-vindas!" subtitle={t ? `Crie a senha de acesso para ${t.user.email}.` : undefined}>
      {t ? <NewPasswordForm token={token} cta="Criar senha e continuar" /> : <Alert tone="error">Este convite é inválido ou expirou. Peça ao administrador para reenviar.</Alert>}
    </AuthCard>
  );
}
