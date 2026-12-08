"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { saveTrackingSettingsAction } from "@/app/actions/tracking";

export function TrackingSettingsForm({ metaPixelId, googleTagId, googleAdsConversion }: { metaPixelId: string; googleTagId: string; googleAdsConversion: string }) {
  return (
    <ActionForm action={saveTrackingSettingsAction}>
      {(s) => (
        <>
          <Field label="ID do Pixel do Facebook (Meta)" name="metaPixelId" error={s?.fieldErrors?.metaPixelId} hint="No Gerenciador de Eventos da Meta: Fontes de dados › seu pixel. Só números.">
            <Input name="metaPixelId" defaultValue={metaPixelId} inputMode="numeric" autoComplete="off" placeholder="123456789012345" />
          </Field>
          <Field label="ID da tag do Google (Analytics ou Ads)" name="googleTagId" error={s?.fieldErrors?.googleTagId} hint="Google Analytics: G-XXXXXXX. Google Ads: AW-XXXXXXXXX.">
            <Input name="googleTagId" defaultValue={googleTagId} autoComplete="off" placeholder="G-ABC123XYZ" />
          </Field>
          <Field label="Conversão de compra do Google Ads (opcional)" name="googleAdsConversion" error={s?.fieldErrors?.googleAdsConversion} hint="No Google Ads: Metas › Conversões › sua ação de compra › Configuração da tag › valor de send_to.">
            <Input name="googleAdsConversion" defaultValue={googleAdsConversion} autoComplete="off" placeholder="AW-123456789/AbCdEfGhIj" />
          </Field>
          <SubmitButton>Salvar pixels</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
