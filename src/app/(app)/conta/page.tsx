import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/current";
import { listMySessions } from "@/server/auth";
import { formatDateTime } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { revokeSessionAction } from "@/app/actions/auth";
import { MfaSection, PasswordForm, ProfileForm } from "./forms";

export const metadata = { title: "Minha conta" };

function device(ua: string | null) {
  if (!ua) return "Dispositivo desconhecido";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Outro sistema";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${br} · ${os}`;
}

export default async function AccountPage() {
  const ctx = await requireAuth();
  const [u, sessions, marketing] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: ctx.userId } }),
    listMySessions(ctx),
    db.consent.findFirst({ where: { userId: ctx.userId, type: "MARKETING_EMAIL", revokedAt: null } }),
  ]);
  return (
    <>
      <PageHeader title="Minha conta" description={u.email} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <h2 className="mb-4 font-semibold">Perfil</h2>
          <ProfileForm u={{ name: u.name, cpf: u.cpf, birthDate: u.birthDate, phone: u.phone, whatsapp: u.whatsapp, city: u.city, state: u.state, education: u.education, profession: u.profession, jobTitle: u.jobTitle }} marketing={!!marketing} />
        </Card>
        <Card><h2 className="mb-4 font-semibold">Alterar senha</h2><PasswordForm /></Card>
        <Card><h2 className="mb-1 font-semibold">Verificação em duas etapas</h2><MfaSection enabled={u.mfaEnabled} remainingCodes={u.mfaRecoveryHashes.length} /></Card>
        <Card className="lg:col-span-2">
          <h2 className="mb-4 font-semibold">Sessões ativas</h2>
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{device(s.userAgent)} {s.id === ctx.sessionId && <span className="ml-1 text-xs text-brand">(esta sessão)</span>}</p>
                  <p className="text-xs text-muted">IP {s.ip ?? "—"} · último uso {formatDateTime(s.lastSeenAt)}</p>
                </div>
                {s.id !== ctx.sessionId && (
                  <form action={revokeSessionAction}><input type="hidden" name="sessionId" value={s.id} /><button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">Encerrar</button></form>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold">Privacidade e dados pessoais</h2>
          <p className="mt-1 text-sm text-muted">Baixe uma cópia dos dados pessoais que a plataforma guarda sobre você (LGPD, art. 18). Para pedir correção ou exclusão definitiva, fale com o suporte da instituição.</p>
          <a href="/api/conta/exportar" className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface-2">Baixar meus dados (JSON)</a>
        </Card>
      </div>
    </>
  );
}
