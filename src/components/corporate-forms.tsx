"use client";

import { useActionState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Alert, Field, Input, Select, Table, Td, Th, Textarea } from "@/components/ui";
import * as A from "@/app/actions/corporate";

type Opt = { id: string; name: string };
type CourseOpt = { id: string; title: string };
const Hidden = ({ v }: { v: Record<string, string> }) => <>{Object.entries(v).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}</>;
const Options = ({ list, empty }: { list: Opt[]; empty: string }) => <><option value="">{empty}</option>{list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</>;

// ───────────── empresa cliente

type OrgV = { id: string; name: string; cnpj: string | null; contactEmail: string | null; alertDays: number[]; warnDays: number } | null;

export function OrgForm({ org, admin }: { org: OrgV; admin: boolean }) {
  return (
    <ActionForm action={org ? A.saveOrgAction : A.createOrgAction}>
      {(s) => (
        <>
          {org && <Hidden v={{ orgId: org.id }} />}
          {(admin || !org) ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Razão social ou nome" name="name" error={s?.fieldErrors?.name}><Input id="name" name="name" defaultValue={org?.name} maxLength={160} /></Field>
              <Field label="CNPJ" name="cnpj" error={s?.fieldErrors?.cnpj}><Input id="cnpj" name="cnpj" defaultValue={org?.cnpj ?? ""} inputMode="numeric" /></Field>
            </div>
          ) : <Hidden v={{ name: org.name, cnpj: org.cnpj ?? "" }} />}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="E-mail de contato" name="contactEmail" error={s?.fieldErrors?.contactEmail}><Input id="contactEmail" name="contactEmail" type="email" defaultValue={org?.contactEmail ?? ""} /></Field>
            <Field label="Avisos de vencimento (dias antes)" name="alertDays" error={s?.fieldErrors?.alertDays} hint="0 = no dia do vencimento."><Input id="alertDays" name="alertDays" defaultValue={(org?.alertDays ?? [90, 60, 30, 15, 7, 0]).join(", ")} /></Field>
            <Field label="“Próximo do vencimento” a partir de (dias)" name="warnDays" error={s?.fieldErrors?.warnDays}><Input id="warnDays" name="warnDays" type="number" min={1} max={365} defaultValue={org?.warnDays ?? 60} /></Field>
          </div>
          <SubmitButton>{org ? "Salvar" : "Cadastrar empresa cliente"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function OrgStatusButton({ orgId, active }: { orgId: string; active: boolean }) {
  return (
    <ActionForm action={A.orgStatusAction}>
      {() => (<><Hidden v={{ orgId, status: active ? "INACTIVE" : "ACTIVE" }} />
        {active ? <ConfirmButton variant="secondary" message="Desativar esta empresa cliente? Os responsáveis perdem o acesso ao portal e os avisos param.">Desativar</ConfirmButton> : <SubmitButton variant="secondary">Reativar</SubmitButton>}</>)}
    </ActionForm>
  );
}

// ───────────── licenças

export function BuyLicensesForm({ orgId, courses }: { orgId: string; courses: (CourseOpt & { price: string })[] }) {
  return (
    <ActionForm action={A.buyLicensesAction}>
      {(s) => (
        <>
          <Hidden v={{ orgId }} />
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Field label="Curso" name="courseId" error={s?.fieldErrors?.courseId}><Select id="buy-courseId" name="courseId"><option value="">Escolha…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title} · {c.price} por licença</option>)}</Select></Field>
            <Field label="Quantidade" name="quantity" error={s?.fieldErrors?.quantity}><Input id="buy-quantity" name="quantity" type="number" min={1} max={5000} defaultValue={10} /></Field>
          </div>
          <SubmitButton pendingText="Gerando pedido…">Comprar licenças</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function GrantLicensesForm({ orgId, courses }: { orgId: string; courses: CourseOpt[] }) {
  return (
    <ActionForm action={A.grantLicensesAction} resetOnSuccess>
      {(s) => (
        <>
          <Hidden v={{ orgId }} />
          <Field label="Curso" name="courseId" error={s?.fieldErrors?.courseId}><Select id="grant-courseId" name="courseId"><option value="">Escolha…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quantidade" name="quantity" error={s?.fieldErrors?.quantity}><Input id="grant-quantity" name="quantity" type="number" min={1} defaultValue={10} /></Field>
            <Field label="Válidas até (opcional)" name="expiresAt"><Input id="grant-expiresAt" name="expiresAt" type="date" /></Field>
          </div>
          <Field label="Contrato ou justificativa" name="note" error={s?.fieldErrors?.note} hint="Fica registrado na auditoria."><Input id="grant-note" name="note" placeholder="Ex.: Contrato 2026/014, pagamento por boleto" /></Field>
          <SubmitButton>Conceder licenças</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

// ───────────── estrutura e matriz

export function UnitForm({ orgId }: { orgId: string }) {
  return (
    <ActionForm action={A.addUnitAction} resetOnSuccess>
      {(s) => (<><Hidden v={{ orgId }} />
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_5rem]">
          <Field label="Unidade" name="name" error={s?.fieldErrors?.name}><Input id="unit-name" name="name" placeholder="Ex.: Matriz" /></Field>
          <Field label="Cidade" name="city"><Input id="unit-city" name="city" /></Field>
          <Field label="UF" name="state"><Input id="unit-state" name="state" maxLength={2} /></Field>
        </div>
        <SubmitButton variant="secondary">Adicionar unidade</SubmitButton></>)}
    </ActionForm>
  );
}

export function DepartmentForm({ orgId, units }: { orgId: string; units: Opt[] }) {
  return (
    <ActionForm action={A.addDepartmentAction} resetOnSuccess>
      {(s) => (<><Hidden v={{ orgId }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Setor" name="name" error={s?.fieldErrors?.name}><Input id="dept-name" name="name" placeholder="Ex.: Manutenção" /></Field>
          <Field label="Unidade (opcional)" name="unitId"><Select id="dept-unitId" name="unitId"><Options list={units} empty="Todas" /></Select></Field>
        </div>
        <SubmitButton variant="secondary">Adicionar setor</SubmitButton></>)}
    </ActionForm>
  );
}

export function JobRoleForm({ orgId, role }: { orgId: string; role?: { id: string; name: string; description: string | null; risks: string | null } }) {
  return (
    <ActionForm action={A.saveJobRoleAction} resetOnSuccess={!role}>
      {(s) => (<><Hidden v={{ orgId, id: role?.id ?? "" }} />
        <Field label="Função ou cargo" name="name" error={s?.fieldErrors?.name}><Input id={`jr-name-${role?.id ?? "new"}`} name="name" defaultValue={role?.name} placeholder="Ex.: Eletricista de manutenção" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Atividades" name="description"><Textarea id={`jr-desc-${role?.id ?? "new"}`} name="description" rows={2} defaultValue={role?.description ?? ""} /></Field>
          <Field label="Riscos da função" name="risks"><Textarea id={`jr-risks-${role?.id ?? "new"}`} name="risks" rows={2} defaultValue={role?.risks ?? ""} placeholder="Ex.: eletricidade, trabalho em altura" /></Field>
        </div>
        <SubmitButton variant="secondary">{role ? "Salvar função" : "Adicionar função"}</SubmitButton></>)}
    </ActionForm>
  );
}

export function RemoveButton({ action, fields, message, label = "Remover" }: { action: "structure" | "requirement" | "manager"; fields: Record<string, string>; message: string; label?: string }) {
  const fn = action === "structure" ? A.removeStructureAction : action === "requirement" ? A.removeRequirementAction : A.removeManagerAction;
  return <ActionForm action={fn}>{() => (<><Hidden v={fields} /><ConfirmButton variant="secondary" message={message}>{label}</ConfirmButton></>)}</ActionForm>;
}

export function RequirementForm({ orgId, jobRoleId, courses }: { orgId: string; jobRoleId: string; courses: CourseOpt[] }) {
  return (
    <ActionForm action={A.addRequirementAction} resetOnSuccess>
      {(s) => (<><Hidden v={{ orgId, jobRoleId }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Treinamento obrigatório" name="courseId" error={s?.fieldErrors?.courseId}><Select id={`rq-course-${jobRoleId}`} name="courseId"><option value="">Escolha…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
          <Field label="Curso de reciclagem (opcional)" name="recycleCourseId" hint="Usado para renovar depois da primeira realização."><Select id={`rq-recycle-${jobRoleId}`} name="recycleCourseId"><option value="">Refazer o mesmo curso</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <Field label="Periodicidade (meses)" name="validityMonths" error={s?.fieldErrors?.validityMonths} hint="Vazio = validade do certificado."><Input id={`rq-months-${jobRoleId}`} name="validityMonths" type="number" min={1} max={120} /></Field>
          <Field label="Referência normativa" name="normRef" hint="Informada pela empresa; a plataforma não valida a norma."><Input id={`rq-norm-${jobRoleId}`} name="normRef" placeholder="Ex.: NR-10, item 10.8.8" /></Field>
        </div>
        <SubmitButton variant="secondary">Incluir na matriz</SubmitButton></>)}
    </ActionForm>
  );
}

export function ApplyMatrixButton({ orgId }: { orgId: string }) {
  return <ActionForm action={A.applyMatrixAction}>{() => (<><Hidden v={{ orgId }} /><ConfirmButton variant="primary" message="Matricular os colaboradores ativos nos treinamentos pendentes ou vencidos da matriz, consumindo licenças?">Aplicar matriz agora</ConfirmButton></>)}</ActionForm>;
}

// ───────────── colaboradores

type Struct = { units: Opt[]; departments: Opt[]; jobRoles: Opt[] };

export function EmployeeForm({ orgId, st, employee }: { orgId: string; st: Struct; employee?: { id: string; registration: string | null; unitId: string | null; departmentId: string | null; jobRoleId: string | null } }) {
  const k = employee?.id ?? "new";
  return (
    <ActionForm action={employee ? A.updateEmployeeAction : A.addEmployeeAction} resetOnSuccess={!employee}>
      {(s) => (<><Hidden v={{ orgId, employeeId: employee?.id ?? "" }} />
        {!employee && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome completo" name="name" error={s?.fieldErrors?.name}><Input id="emp-name" name="name" autoComplete="off" /></Field>
            <Field label="E-mail" name="email" error={s?.fieldErrors?.email}><Input id="emp-email" name="email" type="email" autoComplete="off" /></Field>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Matrícula" name="registration"><Input id={`emp-reg-${k}`} name="registration" defaultValue={employee?.registration ?? ""} /></Field>
          <Field label="Unidade" name="unitId"><Select id={`emp-unit-${k}`} name="unitId" defaultValue={employee?.unitId ?? ""}><Options list={st.units} empty="—" /></Select></Field>
          <Field label="Setor" name="departmentId"><Select id={`emp-dept-${k}`} name="departmentId" defaultValue={employee?.departmentId ?? ""}><Options list={st.departments} empty="—" /></Select></Field>
          <Field label="Função" name="jobRoleId" error={s?.fieldErrors?.jobRoleId}><Select id={`emp-job-${k}`} name="jobRoleId" defaultValue={employee?.jobRoleId ?? ""}><Options list={st.jobRoles} empty="Sem função" /></Select></Field>
        </div>
        <SubmitButton>{employee ? "Salvar" : "Cadastrar colaborador"}</SubmitButton></>)}
    </ActionForm>
  );
}

export function EmployeeStatusButton({ orgId, employeeId, active }: { orgId: string; employeeId: string; active: boolean }) {
  return (
    <ActionForm action={A.employeeStatusAction}>
      {() => (<><Hidden v={{ orgId, employeeId, status: active ? "INACTIVE" : "ACTIVE" }} />
        {active ? <ConfirmButton variant="secondary" message="Desligar este colaborador? Ele sai dos relatórios e dos avisos; o histórico e os certificados são mantidos.">Desligar</ConfirmButton> : <SubmitButton variant="secondary">Reativar</SubmitButton>}</>)}
    </ActionForm>
  );
}

export function AssignLicenseForm({ orgId, employeeId, courses }: { orgId: string; employeeId: string; courses: (CourseOpt & { free: number })[] }) {
  const avail = courses.filter((c) => c.free > 0);
  if (!avail.length) return <p className="text-sm text-muted">Sem licenças disponíveis no saldo da empresa.</p>;
  return (
    <ActionForm action={A.assignLicenseAction}>
      {() => (<><Hidden v={{ orgId, employeeId }} />
        <Field label="Curso" name="courseId"><Select id="assign-courseId" name="courseId">{avail.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.free} disponíveis)</option>)}</Select></Field>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="renew" className="mt-0.5 size-4 accent-[var(--brand)]" />Se já concluiu este curso, abrir nova edição (usa uma licença e gera novo certificado)</label>
        <SubmitButton variant="secondary">Distribuir licença</SubmitButton></>)}
    </ActionForm>
  );
}

export function ImportForm({ orgId }: { orgId: string }) {
  const [s, action] = useActionState(A.importEmployeesAction, undefined);
  return (
    <form action={action} className="space-y-3" noValidate>
      {s?.error && <Alert tone="error">{s.error}</Alert>}
      {s?.ok && s.message && <Alert tone="success">{s.message}</Alert>}
      <Hidden v={{ orgId }} />
      <Field label="Arquivo CSV" name="file" hint="Colunas: nome; e-mail; matrícula; unidade; setor; função. Separador ; ou ,. Até 500 linhas."><Input id="import-file" name="file" type="file" accept=".csv,text/csv" /></Field>
      <Field label="Ou cole as linhas" name="csv"><Textarea id="import-csv" name="csv" rows={4} placeholder={"nome;email;matrícula;unidade;setor;função\nMaria Silva;maria@empresa.com.br;1023;Matriz;Manutenção;Eletricista"} /></Field>
      <SubmitButton pendingText="Importando…">Importar colaboradores</SubmitButton>
      {s?.report && s.report.length > 0 && (
        <Table>
          <thead><tr><Th>Linha</Th><Th>E-mail</Th><Th>Resultado</Th></tr></thead>
          <tbody>{s.report.map((r) => <tr key={r.line}><Td>{r.line}</Td><Td>{r.email}</Td><Td><span className={r.ok ? "text-green-700" : "text-red-700"}>{r.message}</span></Td></tr>)}</tbody>
        </Table>
      )}
    </form>
  );
}

// ───────────── responsáveis

export function ManagerForm({ orgId, st }: { orgId: string; st: Pick<Struct, "units" | "departments"> }) {
  return (
    <ActionForm action={A.addManagerAction} resetOnSuccess>
      {(s) => (<><Hidden v={{ orgId }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome completo" name="name" error={s?.fieldErrors?.name}><Input id="mgr-name" name="name" autoComplete="off" /></Field>
          <Field label="E-mail" name="email" error={s?.fieldErrors?.email}><Input id="mgr-email" name="email" type="email" autoComplete="off" /></Field>
          <Field label="Limitar à unidade" name="unitId"><Select id="mgr-unit" name="unitId"><Options list={st.units} empty="Toda a empresa" /></Select></Field>
          <Field label="Limitar ao setor" name="departmentId"><Select id="mgr-dept" name="departmentId"><Options list={st.departments} empty="Todos os setores" /></Select></Field>
        </div>
        <SubmitButton>Adicionar responsável</SubmitButton></>)}
    </ActionForm>
  );
}
