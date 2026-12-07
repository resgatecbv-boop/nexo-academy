/* eslint-disable @next/next/no-img-element */
import { headers } from "next/headers";
import { brandCss, THEME_COOKIE, type BrandColors } from "@/lib/theme";
import { logoUrl, PLATFORM_BRAND } from "@/server/branding";

type B = BrandColors & { companyId: string; displayName: string; logoKey: string | null; logoVersion: number; defaultTheme: string };

/** Injeta as cores da empresa e aplica o tema padrão dela quando o usuário não escolheu outro. */
export async function BrandStyle({ branding }: { branding: B | null }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const css = brandCss(branding ?? PLATFORM_BRAND);
  const def = branding?.defaultTheme ?? "SYSTEM";
  const script = `(function(){try{var r=document.documentElement;r.dataset.default='${def}';if(!/(?:^|; )${THEME_COOKIE}=/.test(document.cookie)){var d='${def}'==='DARK'||('${def}'==='SYSTEM'&&matchMedia('(prefers-color-scheme: dark)').matches);r.classList.toggle('dark',d);}}catch(e){}})();`;
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: script }} />
    </>
  );
}

/** Logotipo da empresa; sem logo próprio, mostra o nome. A marca Nexo Academy aparece como plataforma. */
export function BrandLogo({ branding, className = "h-9" }: { branding: B | null; className?: string }) {
  const url = branding ? logoUrl(branding) : PLATFORM_BRAND.logo;
  if (url) return <img src={url} alt={branding?.displayName ?? PLATFORM_BRAND.name} className={`${className} w-auto max-w-[200px] object-contain logo-on-dark`} />;
  return <span className="whitespace-nowrap text-lg font-extrabold tracking-tight text-brand">{branding?.displayName}</span>;
}

export function PlatformMark({ className = "h-6" }: { className?: string }) {
  return <img src={PLATFORM_BRAND.logo} alt="Nexo Academy" className={`${className} w-auto logo-on-dark`} />;
}

/** Emblema compacto da plataforma, sem fundo. */
export function PlatformIcon({ className = "h-8" }: { className?: string }) {
  return <img src={PLATFORM_BRAND.icon} alt="Nexo Academy" className={`${className} w-auto object-contain`} />;
}
