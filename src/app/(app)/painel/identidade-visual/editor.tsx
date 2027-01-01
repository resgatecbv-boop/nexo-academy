"use client";
/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, Field, Input, Select } from "@/components/ui";
import { removeLogoAction, updateBrandingAction, uploadLogoAction } from "@/app/actions/admin";
import { contrastRatio, readableOn } from "@/lib/color";

type B = { displayName: string; tagline: string; primaryColor: string; secondaryColor: string; accentColor: string; defaultTheme: string; logo: string | null; hidePlatformBrand: boolean; whiteLabel: boolean };

const PRESETS = [
  { name: "Nexo (laranja)", primary: "#FF8A00", secondary: "#0B0B0C", accent: "#FFC21A" },
  { name: "Resgate (vermelho)", primary: "#B91C1C", secondary: "#111827", accent: "#F59E0B" },
  { name: "Azul institucional", primary: "#1D4ED8", secondary: "#0F172A", accent: "#38BDF8" },
  { name: "Verde", primary: "#15803D", secondary: "#14211A", accent: "#84CC16" },
];

function ColorField({ name, label, value, onChange }: { name: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} name={name}>
      <div className="flex gap-2">
        <input type="color" aria-label={`${label} (seletor)`} value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-surface" />
        <Input name={name} value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} className="font-mono" />
      </div>
    </Field>
  );
}

export function BrandingEditor({ b }: { b: B }) {
  const [primary, setPrimary] = useState(b.primaryColor);
  const [secondary, setSecondary] = useState(b.secondaryColor);
  const [accent, setAccent] = useState(b.accentColor);
  const [name, setName] = useState(b.displayName);
  const valid = /^#[0-9a-fA-F]{6}$/.test(primary);
  const fg = valid ? readableOn(primary) : "#FFFFFF";
  const ratio = valid ? contrastRatio(primary, fg) : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <Card>
          <h2 className="mb-4 font-semibold">Logotipo</h2>
          <div className="mb-4 flex h-24 items-center justify-center rounded-xl border border-line bg-[#0B0B0C] p-3">
            {b.logo ? <img src={b.logo} alt="Logotipo atual" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-white/80">Sem logotipo: o nome da empresa é exibido.</span>}
          </div>
          <ActionForm action={uploadLogoAction} encType="multipart/form-data" resetOnSuccess>
            {() => (
              <>
                <Field label="Enviar novo logotipo" name="logo" hint="PNG, JPEG ou WebP, até 1 MB. Use fundo transparente, formato horizontal e uma versão clara: o site e o menu têm fundo preto."><Input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></Field>
                <SubmitButton variant="secondary" pendingText="Enviando…">Enviar logotipo</SubmitButton>
              </>
            )}
          </ActionForm>
          {b.logo && <ActionForm action={removeLogoAction} className="mt-3">{() => <SubmitButton variant="ghost">Remover logotipo</SubmitButton>}</ActionForm>}
        </Card>

        <Card>
          <ActionForm action={updateBrandingAction}>
            {(s) => (
              <>
                <h2 className="font-semibold">Nome, cores e tema</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nome exibido" name="displayName" error={s?.fieldErrors?.displayName}><Input name="displayName" value={name} onChange={(e) => setName(e.target.value)} /></Field>
                  <Field label="Frase de apresentação" name="tagline"><Input name="tagline" defaultValue={b.tagline} /></Field>
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Paletas prontas</p>
                  <div className="flex flex-wrap gap-2">
                    {PRESETS.map((p) => (
                      <button type="button" key={p.name} onClick={() => { setPrimary(p.primary); setSecondary(p.secondary); setAccent(p.accent); }}
                        className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">
                        <span className="size-4 rounded-full" style={{ background: p.primary }} />{p.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <ColorField name="primaryColor" label="Cor primária" value={primary} onChange={setPrimary} />
                  <ColorField name="secondaryColor" label="Cor secundária" value={secondary} onChange={setSecondary} />
                  <ColorField name="accentColor" label="Cor de destaque" value={accent} onChange={setAccent} />
                </div>
                {s?.fieldErrors && (s.fieldErrors.primaryColor || s.fieldErrors.secondaryColor || s.fieldErrors.accentColor) && <p className="text-sm text-red-600">Use cores no formato #RRGGBB.</p>}
                <Field label="Tema padrão" name="defaultTheme" hint="Cada usuário ainda pode trocar o tema no próprio dispositivo.">
                  <Select name="defaultTheme" defaultValue={b.defaultTheme}><option value="SYSTEM">Seguir o sistema</option><option value="LIGHT">Claro</option><option value="DARK">Escuro</option></Select>
                </Field>
                {b.whiteLabel ? (
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="hidePlatformBrand" defaultChecked={b.hidePlatformBrand} className="mt-0.5 size-4 accent-[var(--brand)]" /> <span><span className="font-medium">White-label:</span> ocultar a marca da plataforma no rodapé do site e do painel.</span></label>
                ) : <p className="text-xs text-muted">Ocultar a marca da plataforma (white-label) depende de um plano que inclua esse recurso.</p>}
                <SubmitButton>Salvar identidade visual</SubmitButton>
              </>
            )}
          </ActionForm>
        </Card>
      </div>

      <Card className="h-fit lg:sticky lg:top-20">
        <h2 className="mb-4 font-semibold">Pré-visualização</h2>
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="flex items-center justify-between px-4 py-3" style={{ background: valid ? secondary : undefined, color: "#fff" }}>
            <span className="font-bold">{name || "Sua empresa"}</span><span className="text-xs opacity-80">Menu</span>
          </div>
          <div className="space-y-3 bg-surface p-4">
            <p className="text-sm font-semibold">Curso de exemplo</p>
            <div className="h-2 rounded-full bg-surface-2"><div className="h-2 w-2/3 rounded-full" style={{ background: primary }} /></div>
            <button type="button" className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold" style={{ background: primary, color: fg }}>Continuar estudando</button>
            <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: accent, color: valid ? readableOn(accent) : "#000" }}>Destaque</span>
          </div>
        </div>
        <p className={`mt-3 text-xs ${ratio >= 4.5 ? "text-muted" : "text-amber-700 dark:text-amber-400"}`}>
          Contraste do texto no botão: {ratio.toFixed(1)}:1 {ratio >= 4.5 ? "(adequado, WCAG AA)" : "(abaixo do recomendado 4,5:1; considere uma cor mais escura)"}
        </p>
      </Card>
    </div>
  );
}
