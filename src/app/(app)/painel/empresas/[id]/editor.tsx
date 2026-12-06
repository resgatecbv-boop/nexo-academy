"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { BUSINESS_MODES } from "@/lib/business-modes";
import { businessModesAction, companyStatusAction, updateCompanyAction } from "@/app/actions/admin";
import { CompanyFields } from "../company-fields";

type C = Parameters<typeof CompanyFields>[0]["c"] & { id: string; status: string; enabledModes: string[] };

export function CompanyEditor({ company, isActive }: { company: C; isActive: boolean }) {
  const hidden = <input type="hidden" name="companyId" value={company.id} />;
  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 font-semibold">Dados cadastrais</h2>
        <ActionForm action={updateCompanyAction}>
          {(s) => (<>{hidden}<CompanyFields c={company} errors={s?.fieldErrors} platform /><SubmitButton>Salvar dados</SubmitButton></>)}
        </ActionForm>
      </section>
      <section>
        <ModesForm companyId={company.id} enabled={company.enabledModes} />
      </section>
      <section className="border-t border-line pt-6">
        <h2 className="mb-2 font-semibold">Situação</h2>
        <ActionForm action={companyStatusAction}>
          {() => (<>{hidden}<input type="hidden" name="status" value={company.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"} />
            {company.status === "SUSPENDED"
              ? <SubmitButton variant="secondary">Reativar empresa</SubmitButton>
              : isActive ? <p className="text-sm text-muted">Para suspender esta empresa, selecione outra como empresa ativa.</p>
              : <ConfirmButton message="Suspender esta empresa? Os usuários dela perdem o acesso até a reativação.">Suspender empresa</ConfirmButton>}</>)}
        </ActionForm>
      </section>
    </div>
  );
}

export function ModesForm({ companyId, enabled }: { companyId: string; enabled: string[] }) {
  return (
    <ActionForm action={businessModesAction}>
      {() => (
        <>
          <input type="hidden" name="companyId" value={companyId} />
          <h2 className="font-semibold">Modalidades de negócio</h2>
          <p className="text-sm text-muted">Habilite as formas de uso da plataforma por esta empresa. Os módulos correspondentes são liberados conforme as etapas forem implantadas.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(BUSINESS_MODES).map(([k, label]) => (
              <label key={k} className="flex items-center gap-3 rounded-lg border border-line p-3 text-sm hover:bg-surface-2">
                <input type="checkbox" name="modes" value={k} defaultChecked={enabled.includes(k)} className="size-4 accent-[var(--brand)]" />{label}
              </label>
            ))}
          </div>
          <SubmitButton variant="secondary">Salvar modalidades</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
