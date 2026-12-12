import { verifyOptOut } from "@/server/automations";
import { OptOutForm } from "@/components/automation-forms";
import { AuthCard } from "../auth-card";

export const metadata = { title: "Deixar de receber mensagens", robots: { index: false } };

/** Descadastro das mensagens automáticas: link assinado no rodapé de cada e-mail, com confirmação por botão. */
export default async function OptOutPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { c = "", u = "", s = "" } = await searchParams;
  const ok = verifyOptOut(c, u, s);
  return (
    <AuthCard title="Mensagens automáticas" subtitle={ok ? "Confirme para não receber mais os e-mails e avisos automáticos desta escola. Avisos de compra e de acesso continuam aparecendo na sua área." : "Este link não é válido. Use o link do e-mail mais recente."}>
      {ok && <OptOutForm c={c} u={u} s={s} />}
    </AuthCard>
  );
}
