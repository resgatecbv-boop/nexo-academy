import Link from "next/link";
import { db } from "@/lib/db";
import { headers } from "next/headers";
import { resolvePublicCompany, showPlatformBrand } from "@/server/tenant";
import { BrandLogo, BrandStyle, PlatformMark } from "@/components/brand";
import { getAuth } from "@/lib/auth/current";
import { cartCount } from "@/server/commerce";
import { PublicNav } from "./public-nav";
import { DemoBanner } from "@/components/demo-banner";
import { TrackingPixels } from "@/components/tracking-pixels";
import { trackingFor } from "@/server/tracking";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  const b = company?.branding ?? null;
  const ctx = await getAuth();
  const cart = ctx ? await cartCount(ctx) : 0;
  const platformBrand = await showPlatformBrand(company?.id);
  const pixels = await trackingFor(company?.id);
  const hasPlans = company ? (await db.subscriptionPlan.count({ where: { companyId: company.id, active: true } })) > 0 : false;
  return (
    <div className="dark flex min-h-dvh flex-col bg-bg text-ink">
      <BrandStyle branding={b} />
      <DemoBanner />
      <header className="border-b border-surface-2">
        <div className="mx-auto flex max-w-7xl items-center gap-x-8 gap-y-1 px-4 py-3 sm:px-8">
          <Link href="/" aria-label="Página inicial" className="min-w-0 shrink overflow-hidden"><BrandLogo branding={b} className="h-10 sm:h-12" /></Link>
          <PublicNav plans={hasPlans} className="hidden flex-1 md:flex" />
          <nav className="ml-auto flex shrink-0 items-center gap-1 text-[15px] sm:gap-3" aria-label="Conta">
            {ctx ? (
              <>
                <Link href="/carrinho" className="rounded-lg px-2 py-2 font-medium hover:bg-surface-2 sm:px-3" aria-label={`Carrinho com ${cart} item(ns)`}><span className="hidden sm:inline">Carrinho</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline size-5 sm:hidden" aria-hidden><path d="M3 4h2l2.4 11h10.2L20 8H6.2" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></svg>{cart ? <span className="ml-1 rounded-full bg-brand px-1.5 text-xs text-brand-fg">{cart}</span> : null}</Link>
                <Link href="/painel" className="cut inline-flex min-h-11 items-center whitespace-nowrap bg-brand px-5 font-bold text-brand-fg hover:bg-brand-strong">Painel</Link>
              </>
            ) : (
              <>
                <Link href="/entrar" className="inline-flex min-h-11 items-center border border-muted/70 px-4 font-bold hover:bg-surface-2 sm:px-5">Entrar</Link>
                <Link href="/cadastro" className="cut hidden min-h-11 items-center bg-brand px-5 font-bold text-brand-fg hover:bg-brand-strong sm:inline-flex">Criar conta</Link>
              </>
            )}
          </nav>
        </div>
        <PublicNav plans={hasPlans} className="mx-auto flex max-w-7xl overflow-x-auto px-4 md:hidden" />
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-surface-2 py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-8">
          <span>© {new Date().getFullYear()} {company?.name ?? "Nexo Academy"}</span>
          <div className="flex items-center gap-4">
            <Link href="/termos" className="hover:text-ink">Termos de uso</Link>
            <Link href="/privacidade" className="hover:text-ink">Privacidade</Link>
            {platformBrand && <span className="flex items-center gap-2">Plataforma <PlatformMark className="h-5" /></span>}
          </div>
        </div>
      </footer>
      <TrackingPixels ids={pixels} />
    </div>
  );
}
