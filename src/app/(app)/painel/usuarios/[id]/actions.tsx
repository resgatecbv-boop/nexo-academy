"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Card, Field, Select } from "@/components/ui";
import { ProfileFields } from "@/components/profile-fields";
import {
  changeRoleAction, globalStatusAction, membershipStatusAction, platformRoleAction,
  removeMembershipAction, resendInviteAction, updateUserAction,
} from "@/app/actions/admin";

type Props = {
  userId: string;
  perms: { update: boolean; role: boolean; suspend: boolean; invite: boolean; platform: boolean; owner: boolean };
  profile: Parameters<typeof ProfileFields>[0]["u"];
  roles: { id: string; name: string }[];
  currentRoleId: string;
  membershipStatus: string;
  userStatus: string;
  platformRole: string;
};

export function UserActions(p: Props) {
  const hidden = <input type="hidden" name="userId" value={p.userId} />;
  return (
    <>
      <Card>
        <h2 className="mb-4 font-semibold">Dados cadastrais</h2>
        {p.perms.update ? (
          <ActionForm action={updateUserAction}>
            {(s) => (<>{hidden}<ProfileFields u={p.profile} errors={s?.fieldErrors} /><SubmitButton>Salvar dados</SubmitButton></>)}
          </ActionForm>
        ) : <p className="text-sm text-muted">Você pode consultar, mas não alterar os dados deste usuário.</p>}
      </Card>

      {p.perms.role && (
        <Card>
          <h2 className="mb-4 font-semibold">Cargo nesta empresa</h2>
          <ActionForm action={changeRoleAction} className="sm:flex sm:items-end sm:gap-3 sm:space-y-0">
            {() => (<>{hidden}
              <div className="flex-1"><Field label="Cargo" name="roleId"><Select name="roleId" defaultValue={p.currentRoleId}>{p.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field></div>
              <SubmitButton variant="secondary">Alterar cargo</SubmitButton></>)}
          </ActionForm>
        </Card>
      )}

      {(p.perms.suspend || p.perms.invite) && (
        <Card>
          <h2 className="mb-4 font-semibold">Acesso</h2>
          <div className="flex flex-wrap gap-3">
            {p.perms.invite && (
              <ActionForm action={resendInviteAction}>{() => (<>{hidden}<SubmitButton variant="secondary" pendingText="Enviando…">Reenviar convite</SubmitButton></>)}</ActionForm>
            )}
            {p.perms.suspend && (
              <ActionForm action={membershipStatusAction}>
                {() => (<>{hidden}<input type="hidden" name="status" value={p.membershipStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"} />
                  {p.membershipStatus === "SUSPENDED"
                    ? <SubmitButton variant="secondary">Reativar acesso</SubmitButton>
                    : <ConfirmButton message="Suspender o acesso deste usuário a esta empresa?">Suspender nesta empresa</ConfirmButton>}</>)}
              </ActionForm>
            )}
            {p.perms.suspend && (
              <ActionForm action={removeMembershipAction}>
                {() => (<>{hidden}<ConfirmButton variant="secondary" message="Remover o vínculo deste usuário com a empresa? A conta dele continua existindo.">Remover da empresa</ConfirmButton></>)}
              </ActionForm>
            )}
          </div>
        </Card>
      )}

      {p.perms.platform && (
        <Card className="border-brand/40">
          <h2 className="mb-1 font-semibold">Administração da plataforma</h2>
          <p className="mb-4 text-sm text-muted">Estas ações valem para todas as empresas.</p>
          <div className="space-y-4">
            {p.perms.owner && (
              <ActionForm action={platformRoleAction} className="sm:flex sm:items-end sm:gap-3 sm:space-y-0">
                {() => (<>{hidden}
                  <div className="flex-1"><Field label="Cargo de plataforma" name="platformRole">
                    <Select name="platformRole" defaultValue={p.platformRole}>
                      <option value="">Nenhum</option><option value="superadmin">Superadministrador</option><option value="owner">Proprietário da plataforma</option>
                    </Select></Field></div>
                  <SubmitButton variant="secondary">Salvar</SubmitButton></>)}
              </ActionForm>
            )}
            <ActionForm action={globalStatusAction}>
              {() => (<>{hidden}<input type="hidden" name="status" value={p.userStatus === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"} />
                {p.userStatus === "SUSPENDED"
                  ? <SubmitButton variant="secondary">Desbloquear conta</SubmitButton>
                  : <ConfirmButton message="Bloquear esta conta em toda a plataforma e encerrar todas as sessões?">Bloquear conta em toda a plataforma</ConfirmButton>}</>)}
            </ActionForm>
          </div>
        </Card>
      )}
    </>
  );
}
