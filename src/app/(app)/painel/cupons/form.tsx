"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select } from "@/components/ui";
import { createCouponAction } from "@/app/actions/commerce";

export function CouponForm() {
  const [type, setType] = useState("PERCENT");
  return (
    <ActionForm action={createCouponAction} resetOnSuccess>
      {(s) => (
        <>
          <Field label="Código" name="code" error={s?.fieldErrors?.code} hint="Ex.: BRIGADA10"><Input id="code" name="code" required className="uppercase" maxLength={30} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo" name="type"><Select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)}><option value="PERCENT">Percentual</option><option value="FIXED">Valor fixo</option></Select></Field>
            <Field label={type === "PERCENT" ? "Percentual (%)" : "Valor (R$)"} name="value" error={s?.fieldErrors?.value}><Input id="value" name="value" inputMode="decimal" required /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Compra mínima (R$)" name="minSubtotal"><Input id="minSubtotal" name="minSubtotal" inputMode="decimal" /></Field>
            <Field label="Limite de usos" name="maxUses" error={s?.fieldErrors?.maxUses}><Input id="maxUses" name="maxUses" type="number" min={1} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Válido a partir de" name="validFrom"><Input id="validFrom" name="validFrom" type="datetime-local" /></Field>
            <Field label="Válido até" name="validUntil"><Input id="validUntil" name="validUntil" type="datetime-local" /></Field>
          </div>
          <SubmitButton pendingText="Criando…">Criar cupom</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
