import Link from "next/link";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/current";
import { can, effectivePermissions } from "@/lib/rbac/context";
import { BrandLogo, BrandStyle, PlatformMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { logoutAction, switchCompanyAction } from "@/app/actions/auth";
import { myCompanies } from "@/server/companies";
import { showPlatformBrand } from "@/server/tenant";
import { InstallPrompt } from "@/components/pwa";
import { NAV } from "./nav";
import { unreadCount } from "@/server/notifications";
import { DemoBanner } from "@/components/demo-banner";
import { BottomNav, SideNav } from "./shell-nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAuth();
  const perms = effectivePermissions(ctx);
  const items = NAV.filter((i) =>
    i.platform ? can(ctx, "platform.companies.manage")
    : i.anyPerm ? i.anyPerm.some((p) => perms.has(p))
    : !i.perm || perms.has(i.perm))
    .map(({ href, label, icon, mobile, short, section }) => ({ href, label, icon, mobile, short, section }));
  const [branding, companies, platformBrand, sub, unread] = await Promise.all([
    ctx.companyId ? db.branding.findUnique({ where: { companyId: ctx.companyId } }) : null,
    myCompanies(ctx),
    showPlatformBrand(ctx.companyId),
    ctx.companyId && can(ctx, "company.settings") ? db.companySubscription.findUnique({ where: { companyId: ctx.companyId }, select: { status: true } }) : null,
    unreadCount(ctx),
  ]);
  const bell = (
    <Link href="/avisos" aria-label={unread ? `Avisos: ${unread} não lido(s)` : "Avisos"} className="relative grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-surface-2">
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-brand-fg">{unread > 99 ? "99+" : unread}</span>}
    </Link>
  );
  const current = companies.find((c) => c.id === ctx.companyId);
  const roleLabel = ctx.platform?.roleName ?? ctx.membership?.roleName ?? "Sem cargo";

  return (
    <div className="nexo-shell min-h-dvh lg:grid lg:grid-cols-[270px_1fr]">
      <BrandStyle branding={branding} />
      <aside className="nexo-sidebar sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface p-4 lg:flex shadow-sm">
        <Link href="/painel" className="mb-6 flex items-center justify-center px-2 pt-2"><BrandLogo branding={branding} className="h-10" /></Link>
        <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2"><SideNav items={items} /></div>
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          <div className="px-2 text-sm">
            <p className="truncate font-semibold">{ctx.name}</p>
            <p className="truncate text-xs text-muted">{roleLabel}</p>
          </div>
          <div className="flex items-center justify-between">
            <form action={logoutAction}><button className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-ink">Sair</button></form>
            <ThemeToggle />
          </div>
          {platformBrand && <div className="flex items-center gap-2 px-2 text-[11px] text-muted">Plataforma <PlatformMark className="h-4" /></div>}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col overflow-x-clip">
        <DemoBanner />
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:px-6">
          <Link href="/painel" className="lg:hidden"><BrandLogo branding={branding} className="h-8" /></Link>
          {companies.length > 1 ? (
            <form action={switchCompanyAction} className="flex items-center gap-2">
              <label htmlFor="companyId" className="sr-only">Empresa ativa</label>
              <select id="companyId" name="companyId" defaultValue={ctx.companyId ?? ""} className="max-w-[48vw] rounded-lg border border-line bg-surface px-2 py-2 text-sm sm:max-w-xs">
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status === "SUSPENDED" ? " (suspensa)" : ""}</option>)}
              </select>
              <button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">Trocar</button>
            </form>
          ) : (
            <span className="hidden truncate text-sm font-medium text-muted lg:inline">{current?.name ?? "Sem empresa vinculada"}</span>
          )}
          <div className="hidden items-center gap-3 lg:flex">{bell}<Link href="/conta" className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-2"><span className="grid size-9 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-strong">{ctx.name.slice(0,1).toUpperCase()}</span><span className="max-w-40 truncate text-sm font-semibold">{ctx.name}</span></Link></div>
          <div className="flex items-center gap-1 lg:hidden">
            {bell}
            <ThemeToggle />
            <form action={logoutAction}><button className="min-h-11 rounded-lg px-3 text-sm text-muted">Sair</button></form>
          </div>
        </header>
        {(sub?.status === "PAST_DUE" || sub?.status === "CANCELLED") && (
          <div role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            {sub.status === "PAST_DUE" ? "A fatura da plataforma está em atraso." : "A assinatura da plataforma está cancelada; novos cadastros estão bloqueados."} <Link href="/painel/meu-plano" className="font-semibold underline">Ver meu plano</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 pb-24 lg:pb-10 fade-in"><InstallPrompt name={branding?.displayName ?? "Nexo Academy"} />{children}</main>
      </div>
      <BottomNav items={items} />
    </div>
  );
}
