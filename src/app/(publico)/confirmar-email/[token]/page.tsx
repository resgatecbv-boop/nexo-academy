import Link from "next/link";
import { AuthCard } from "../../auth-card";
import { peekToken } from "@/lib/auth/tokens";
import { Alert } from "@/components/ui";
import { ConfirmEmailButton } from "./confirm-button";

/**
 * A confirmação exige um clique (POST): leitores de link de e-mail que abrem
 * URLs automaticamente não consomem o token.
 */
export default async function ConfirmEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await peekToken(token, ["EMAIL_VERIFY"]);
  return (
    <AuthCard title="Confirmar e-mail">
      {t ? (
        <>
          <p className="mb-4 text-sm text-muted">Confirme que <strong className="text-ink">{t.user.email}</strong> é o seu e-mail.</p>
          <ConfirmEmailButton token={token} />
        </>
      ) : (
        <>
          <Alert tone="error">Este link é inválido, já foi usado ou expirou.</Alert>
          <p className="mt-4 text-sm"><Link href="/entrar" className="text-brand hover:underline">Ir para o login</Link></p>
        </>
      )}
    </AuthCard>
  );
}
