import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { getCompany } from "@/server/companies";
import { BUSINESS_MODES } from "@/lib/business-modes";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { getVideoSettings } from "@/server/video-protection";
import { SettingsForm } from "./form";
import { VideoSettingsForm } from "./video-form";
import { getTrackingSettings } from "@/server/tracking";
import { TrackingSettingsForm } from "./tracking-form";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const ctx = await requirePermission("company.settings");
  if (!ctx.companyId) return <EmptyState title="Nenhuma empresa ativa" />;
  const c = await getCompany(ctx, ctx.companyId);
  const platform = can(ctx, "platform.companies.manage");
  const video = await getVideoSettings(ctx);
  const tracking = await getTrackingSettings(ctx);
  return (
    <>
      <PageHeader title="Configurações gerais" description={`Dados da empresa ativa: ${c.name}`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card><SettingsForm company={c} platform={platform} /></Card>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">Vídeo protegido (Panda Vídeo)</h2>
              <Badge tone={video.broken ? "red" : video.hasSecret ? "green" : "gray"}>{video.broken ? "Chave ilegível" : video.hasSecret ? "Ligado" : "Desligado"}</Badge>
            </div>
            <p className="text-sm text-muted">
              Aulas com vídeo do Panda Vídeo passam a mostrar uma marca d'água com o nome e o e-mail de cada aluno, o que desencoraja
              gravar a tela e compartilhar. Vídeos do YouTube e do Vimeo não têm essa proteção.
            </p>
            {video.broken && <Alert tone="error">A chave salva não pode ser lida com a chave de criptografia atual do servidor. Os vídeos do Panda ficam bloqueados até você salvar a chave secreta de novo.</Alert>}
            <VideoSettingsForm groupId={video.groupId} hasSecret={video.hasSecret} />
          </Card>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">Pixels de anúncios (Facebook e Google)</h2>
              <Badge tone={tracking.metaPixelId || tracking.googleTagId || tracking.googleAdsConversion ? "green" : "gray"}>{tracking.metaPixelId || tracking.googleTagId || tracking.googleAdsConversion ? "Ligado" : "Desligado"}</Badge>
            </div>
            <p className="text-sm text-muted">
              Mede visitas às páginas de venda e compras aprovadas (com valor) para as suas campanhas. O visitante vê um aviso
              de cookies e os pixels só carregam depois que ele aceita, como pede a LGPD. Deixe em branco para desligar.
            </p>
            <TrackingSettingsForm metaPixelId={tracking.metaPixelId} googleTagId={tracking.googleTagId} googleAdsConversion={tracking.googleAdsConversion} />
          </Card>
        </div>
        <Card className="h-fit text-sm">
          <h2 className="font-semibold">Regionalização</h2>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between"><dt className="text-muted">Idioma</dt><dd>Português (Brasil)</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Moeda</dt><dd>Real (R$)</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Fuso horário</dt><dd>Brasília</dd></div>
          </dl>
          <h2 className="mt-6 font-semibold">Modalidades habilitadas</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {c.enabledModes.length ? c.enabledModes.map((m) => <Badge key={m} tone="brand">{BUSINESS_MODES[m as keyof typeof BUSINESS_MODES] ?? m}</Badge>) : <span className="text-muted">Nenhuma</span>}
          </div>
          {!platform && <p className="mt-3 text-xs text-muted">As modalidades são definidas pelo proprietário da plataforma.</p>}
        </Card>
      </div>
    </>
  );
}
