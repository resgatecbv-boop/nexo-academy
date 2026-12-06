import { BR_STATES } from "@/lib/format";
import { Field, Input, Select } from "@/components/ui";

type C = { name?: string; slug?: string; legalName?: string | null; cnpj?: string | null; email?: string | null; phone?: string | null; city?: string | null; state?: string | null; customDomain?: string | null };

export function CompanyFields({ c = {}, errors, platform }: { c?: C; errors?: Record<string, string[]>; platform: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Nome" name="name" error={errors?.name}><Input name="name" defaultValue={c.name} required /></Field>
      {platform && <Field label="Identificador (slug)" name="slug" error={errors?.slug} hint="Letras minúsculas, números e hífens."><Input name="slug" defaultValue={c.slug} required /></Field>}
      <Field label="Razão social" name="legalName" error={errors?.legalName}><Input name="legalName" defaultValue={c.legalName ?? ""} /></Field>
      <Field label="CNPJ" name="cnpj" error={errors?.cnpj}><Input name="cnpj" defaultValue={c.cnpj ?? ""} inputMode="numeric" placeholder="00.000.000/0000-00" /></Field>
      <Field label="E-mail de contato" name="email" error={errors?.email}><Input name="email" type="email" defaultValue={c.email ?? ""} /></Field>
      <Field label="Telefone" name="phone" error={errors?.phone}><Input name="phone" type="tel" defaultValue={c.phone ?? ""} /></Field>
      <Field label="Município" name="city" error={errors?.city}><Input name="city" defaultValue={c.city ?? ""} /></Field>
      <Field label="Estado" name="state" error={errors?.state}><Select name="state" defaultValue={c.state ?? ""}><option value="">—</option>{BR_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      {platform && <div className="sm:col-span-2"><Field label="Domínio personalizado (opcional)" name="customDomain" error={errors?.customDomain} hint="Definido aqui pela plataforma, sem verificação. O caminho recomendado é a empresa cadastrar em Domínios, com verificação por DNS."><Input name="customDomain" defaultValue={c.customDomain ?? ""} /></Field></div>}
    </div>
  );
}
