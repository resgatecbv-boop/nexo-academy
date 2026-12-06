import Link from "next/link";
import { headers } from "next/headers";
import { resolvePublicCompany, showPlatformBrand } from "@/server/tenant";
import { BrandLogo, BrandStyle, PlatformMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAuth } from "@/lib/auth/current";
import { cartCount } from "@/server/commerce";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  const b = company?.branding ?? null;
  const ctx = await getAuth();
  const cart = ctx ? await cartCount(ctx) : 0;
  const platformBrand = await showPlatformBrand(company?.id);
  return (
    <div className="flex min-h-dvh flex-col">
      <BrandStyle branding={b} />
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" aria-label="Página inicial"><BrandLogo branding={b} /></Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/cursos" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-2">Cursos</Link>
            <ThemeToggle />
            {ctx ? (
              <>
                <Link href="/carrinho" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-2" aria-label={`Carrinho com ${cart} item(ns)`}>Carrinho{cart ? <span className="ml-1 rounded-full bg-brand px-1.5 text-xs text-brand-fg">{cart}</span> : null}</Link>
                <Link href="/painel" className="rounded-lg bg-brand px-3 py-2 font-semibold text-brand-fg hover:bg-brand-strong">Meu painel</Link>
              </>
            ) : (
              <>
                <Link href="/entrar" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-2">Entrar</Link>
                <Link href="/cadastro" className="hidden rounded-lg bg-brand px-3 py-2 font-semibold text-brand-fg hover:bg-brand-strong sm:inline-block">Criar conta</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line py-6 text-sm text-muted">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row">
          <span>© {new Date().getFullYear()} {company?.name ?? "Nexo Academy"}</span>
          <div className="flex items-center gap-4">
            <Link href="/termos" className="hover:text-ink">Termos de uso</Link>
            <Link href="/privacidade" className="hover:text-ink">Privacidade</Link>
            {platformBrand && <span className="flex items-center gap-2">Plataforma <PlatformMark className="h-5" /></span>}
          </div>
        </div>
      </footer>
    </div>
  );
}
