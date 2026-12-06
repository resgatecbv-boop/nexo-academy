import { requirePermission } from "@/lib/auth/current";
import { getMyMentorProfile } from "@/server/mentorship/mentors";
import { togglePackageAction } from "@/app/actions/mentorship";
import { formatCurrency } from "@/lib/format";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { PackageForm } from "@/components/mentorship-forms";
import { MentorTabs } from "../tabs";
import { ImageUpload } from "@/components/image-upload";
import { imageUrl } from "@/server/sales-images";

export const metadata = { title: "Pacotes de mentoria" };

export default async function PackagesPage() {
  const ctx = await requirePermission("mentorships.manage_own");
  const p = await getMyMentorProfile(ctx);
  return (
    <>
      <PageHeader title="Pacotes" description="O que o aluno compra: quantidade de sessões, preço e validade. Preço 0 cria uma sessão gratuita, que cada aluno resgata uma vez." />
      <MentorTabs active="/painel/mentoria/pacotes" />
      {!p ? <Alert>Crie seu perfil de mentor primeiro.</Alert> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-3">
            {p.packages.length === 0 && <Card><p className="text-sm text-muted">Nenhum pacote criado.</p></Card>}
            {p.packages.map((k) => (
              <Card key={k.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{k.title} <Badge tone={k.active ? "green" : "gray"}>{k.active ? "À venda" : "Pausado"}</Badge></p>
                    <p className="text-sm text-muted">{k.sessions} {k.sessions === 1 ? "sessão" : "sessões"} · {k.priceCents === 0 ? "Grátis" : formatCurrency(k.priceCents)}{k.validityDays ? ` · ${k.validityDays} dias` : ""}</p>
                  </div>
                  <form action={togglePackageAction}>
                    <input type="hidden" name="id" value={k.id} /><input type="hidden" name="active" value={k.active ? "0" : "1"} />
                    <button className="min-h-9 rounded-lg border border-line px-3 text-sm hover:bg-surface-2">{k.active ? "Pausar vendas" : "Retomar vendas"}</button>
                  </form>
                </div>
                <details><summary className="cursor-pointer text-sm text-muted">Editar</summary><div className="mt-3 space-y-4"><PackageForm p={k} /><ImageUpload kind="pacote" id={k.id} current={imageUrl("pacote", k.id, k.coverKey, k.coverVersion)} label="Foto do card" hint="Opcional. Sem foto, o card usa a foto de fundo do seu perfil." /></div></details>
              </Card>
            ))}
          </div>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Novo pacote</h2>
            <PackageForm />
          </Card>
        </div>
      )}
    </>
  );
}
