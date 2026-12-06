import { BR_STATES } from "@/lib/format";
import { Field, Input, Select } from "@/components/ui";

type U = {
  name: string; cpf: string | null; birthDate: Date | null; phone: string | null; whatsapp: string | null;
  city: string | null; state: string | null; education: string | null; profession: string | null; jobTitle: string | null;
};

/** Campos de perfil. Somente o nome é obrigatório; os demais são coletados quando necessários. */
export function ProfileFields({ u, errors }: { u: U; errors?: Record<string, string[]> }) {
  const bd = u.birthDate ? new Date(u.birthDate).toISOString().slice(0, 10) : "";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><Field label="Nome completo" name="name" error={errors?.name}><Input name="name" defaultValue={u.name} required /></Field></div>
      <Field label="CPF (opcional)" name="cpf" error={errors?.cpf} hint="Necessário apenas para certificados que o exijam."><Input name="cpf" defaultValue={u.cpf ?? ""} inputMode="numeric" placeholder="000.000.000-00" /></Field>
      <Field label="Data de nascimento (opcional)" name="birthDate" error={errors?.birthDate}><Input name="birthDate" type="date" defaultValue={bd} /></Field>
      <Field label="Telefone" name="phone" error={errors?.phone}><Input name="phone" type="tel" defaultValue={u.phone ?? ""} placeholder="(00) 00000-0000" /></Field>
      <Field label="WhatsApp" name="whatsapp" error={errors?.whatsapp}><Input name="whatsapp" type="tel" defaultValue={u.whatsapp ?? ""} /></Field>
      <Field label="Município" name="city" error={errors?.city}><Input name="city" defaultValue={u.city ?? ""} /></Field>
      <Field label="Estado" name="state" error={errors?.state}>
        <Select name="state" defaultValue={u.state ?? ""}><option value="">—</option>{BR_STATES.map((s) => <option key={s}>{s}</option>)}</Select>
      </Field>
      <Field label="Escolaridade" name="education" error={errors?.education}>
        <Select name="education" defaultValue={u.education ?? ""}>
          <option value="">—</option>
          {["Ensino fundamental", "Ensino médio", "Ensino técnico", "Ensino superior", "Pós-graduação", "Mestrado", "Doutorado"].map((e) => <option key={e}>{e}</option>)}
        </Select>
      </Field>
      <Field label="Profissão" name="profession" error={errors?.profession}><Input name="profession" defaultValue={u.profession ?? ""} /></Field>
      <Field label="Cargo profissional" name="jobTitle" error={errors?.jobTitle}><Input name="jobTitle" defaultValue={u.jobTitle ?? ""} /></Field>
    </div>
  );
}
