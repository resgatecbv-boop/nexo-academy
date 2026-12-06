import Link from "next/link";
import { headers } from "next/headers";
import { resolvePublicCompany } from "@/server/tenant";
import { BrandLogo, BrandStyle, PlatformMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  const b = company?.branding ?? null;
  return (
    <div className="flex min-h-dvh flex-col">
      <BrandStyle branding={b} />
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" aria-label="Página inicial"><BrandLogo branding={b} /></Link>
          <nav className="flex items-center gap-1 text-sm">
            <ThemeToggle />
            <Link href="/entrar" className="rounded-lg px-3 py-2 font-medium hover:bg-surface-2">Entrar</Link>
            <Link href="/cadastro" className="hidden rounded-lg bg-brand px-3 py-2 font-semibold text-brand-fg hover:bg-brand-strong sm:inline-block">Criar conta</Link>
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
            <span className="flex items-center gap-2">Plataforma <PlatformMark className="h-5" /></span>
          </div>
        </div>
      </footer>
    </div>
  );
}
