"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input } from "@/components/ui";
import { readableOn } from "@/lib/color";
import { updateSalesSettingsAction } from "@/app/actions/sales";

type V = { salesHighlight: string; salesBackground: string; salesWhatsapp: string; salesWhatsappText: string; offerEndsAt: string; offerLabel: string };

const PRESETS = [
  { name: "Nexo (laranja)", hl: "#FF8A00", bg: "#0B0B0C" },
  { name: "Amarelo segurança", hl: "#FFD60A", bg: "#0E0E0B" },
  { name: "Vermelho resgate", hl: "#FF3B3B", bg: "#110909" },
  { name: "Azul elétrico", hl: "#38BDF8", bg: "#07101A" },
];

/** Visual das páginas de venda, contador regressivo e WhatsApp do botão "Tirar dúvidas". */
export function SalesSettings({ v }: { v: V }) {
  const [hl, setHl] = useState(v.salesHighlight);
  const [bg, setBg] = useState(v.salesBackground);
  const ok = (c: string) => /^#[0-9a-fA-F]{6}$/.test(c);
  return (
    <Card>
      <ActionForm action={updateSalesSettingsAction}>
        {(s) => (
          <>
            <div>
              <h2 className="font-semibold">Páginas de venda</h2>
              <p className="mt-1 text-sm text-muted">Vitrine de cursos, página do curso e páginas de mentoria: fundo escuro com fotos reais, cor de destaque, contador e botão de WhatsApp.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button type="button" key={p.name} onClick={() => { setHl(p.hl); setBg(p.bg); }} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">
                  <span className="flex size-5 items-center justify-center rounded-full" style={{ background: p.bg }}><span className="size-2.5 rounded-full" style={{ background: p.hl }} /></span>{p.name}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cor de destaque" name="salesHighlight" error={s?.fieldErrors?.salesHighlight}>
                <div className="flex gap-2"><input type="color" aria-label="Cor de destaque (seletor)" value={ok(hl) ? hl : "#000000"} onChange={(e) => setHl(e.target.value.toUpperCase())} className="h-11 w-14 rounded-lg border border-line" /><Input name="salesHighlight" value={hl} onChange={(e) => setHl(e.target.value)} maxLength={7} className="font-mono" /></div>
              </Field>
              <Field label="Cor de fundo" name="salesBackground" error={s?.fieldErrors?.salesBackground}>
                <div className="flex gap-2"><input type="color" aria-label="Cor de fundo (seletor)" value={ok(bg) ? bg : "#000000"} onChange={(e) => setBg(e.target.value.toUpperCase())} className="h-11 w-14 rounded-lg border border-line" /><Input name="salesBackground" value={bg} onChange={(e) => setBg(e.target.value)} maxLength={7} className="font-mono" /></div>
              </Field>
            </div>
            <div className="rounded-xl p-4" style={{ background: ok(bg) ? bg : "#000" }}>
              <p className="text-lg font-extrabold" style={{ color: ok(hl) ? hl : "#fff" }}>Prévia do título em destaque</p>
              <span className="mt-2 inline-block rounded-lg px-3 py-2 text-sm font-bold" style={{ background: ok(hl) ? hl : "#fff", color: ok(hl) ? readableOn(hl) : "#0B0B0C" }}>Mais detalhes</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="WhatsApp do botão “Tirar dúvidas”" name="salesWhatsapp" error={s?.fieldErrors?.salesWhatsapp} hint="Com DDI e DDD. Vazio = botão escondido.">
                <Input name="salesWhatsapp" defaultValue={v.salesWhatsapp} inputMode="tel" placeholder="55 11 99999-0000" />
              </Field>
              <Field label="Mensagem inicial" name="salesWhatsappText" hint="{item} vira o nome do curso ou da mentoria.">
                <Input name="salesWhatsappText" defaultValue={v.salesWhatsappText} maxLength={300} placeholder="Olá! Tenho uma dúvida sobre {item}." />
              </Field>
              <Field label="Contador regressivo: fim da oferta" name="offerEndsAt" hint="Vale para todas as páginas de venda. Cada curso pode ter o próprio prazo. Vazio = sem contador.">
                <Input name="offerEndsAt" type="datetime-local" defaultValue={v.offerEndsAt} />
              </Field>
              <Field label="Texto acima do contador" name="offerLabel">
                <Input name="offerLabel" defaultValue={v.offerLabel} maxLength={40} />
              </Field>
            </div>
            <SubmitButton>Salvar páginas de venda</SubmitButton>
          </>
        )}
      </ActionForm>
    </Card>
  );
}
