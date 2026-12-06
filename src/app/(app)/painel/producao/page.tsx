import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { db } from "@/lib/db";
import { checkConfig } from "@/lib/config-check";
import { Alert, Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Prontidão para produção" };

const TONE = { ok: "green", aviso: "amber", erro: "red" } as const;
const LABEL = { ok: "OK", aviso: "Atenção", erro: "Pendente" } as const;

/** Mesma conferência do comando `npm run verificar:producao`, sem mostrar valores de segredos. */
export default async function ProductionPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.owner")) redirect("/sem-permissao");
  const checks = await checkConfig({ db: async () => { await db.$queryRaw`SELECT 1`; } });
  const errors = checks.filter((c) => c.level === "erro").length;
  const warns = checks.filter((c) => c.level === "aviso").length;
  return (
    <>
      <PageHeader title="Prontidão para produção" description="Conferência da configuração desta instalação. Valores de senhas e chaves nunca são exibidos." />
      <div className="mb-4">
        {errors ? <Alert tone="error">{errors} item(ns) pendente(s) e {warns} ponto(s) de atenção. A plataforma ainda não deve ser considerada pronta para produção.</Alert>
          : <Alert tone="success">Nenhuma pendência de configuração. Ainda é preciso homologar os fluxos críticos com os serviços reais (pagamento, e-mail, IA) antes de abrir ao público.</Alert>}
      </div>
      <Card>
        <Table>
          <thead><tr><Th>Área</Th><Th>Item</Th><Th>Situação</Th><Th>Detalhe</Th></tr></thead>
          <tbody>{checks.map((c, i) => <tr key={i}><Td>{c.area}</Td><Td><code className="text-xs">{c.item}</code></Td><Td><Badge tone={TONE[c.level]}>{LABEL[c.level]}</Badge></Td><Td>{c.message}</Td></tr>)}</tbody>
        </Table>
      </Card>
    </>
  );
}
