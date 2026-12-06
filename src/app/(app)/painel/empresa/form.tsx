"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { updateCompanyAction } from "@/app/actions/admin";
import { CompanyFields } from "../empresas/company-fields";
import { ModesForm } from "../empresas/[id]/editor";

type C = Parameters<typeof CompanyFields>[0]["c"] & { id: string; enabledModes: string[] };

export function SettingsForm({ company, platform }: { company: C; platform: boolean }) {
  return (
    <div className="space-y-8">
      <ActionForm action={updateCompanyAction}>
        {(s) => (<><input type="hidden" name="companyId" value={company.id} /><CompanyFields c={company} errors={s?.fieldErrors} platform={platform} /><SubmitButton>Salvar</SubmitButton></>)}
      </ActionForm>
      {platform && <ModesForm companyId={company.id} enabled={company.enabledModes} />}
    </div>
  );
}
