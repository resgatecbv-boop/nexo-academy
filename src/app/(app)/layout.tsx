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
import { BottomNav, SideNav, TopNav } from "./shell-nav";
import { Area } from "./area";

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
    <Link href="/avisos" aria-label={unread ? `Avisos: ${unread} não lido(s)` : "Avisos"} className="relative grid min-h-11 min-w-11 place-items-center rounded-lg hover:opacity-80">
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      {unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-brand-fg">{unread > 99 ? "99+" : unread}</span>}
    </Link>
  );
  const current = companies.find((c) => c.id === ctx.companyId);
  const roleLabel = ctx.platform?.roleName ?? ctx.membership?.roleName ?? "Sem cargo";

  // Quem só estuda não vê a barra lateral de gestão: o menu fica no topo.
  const student = !items.some((i) => i.href.startsWith("/painel/"));
  const initial = <span aria-hidden className="grid size-10 place-items-center bg-attention font-extrabold text-[#0B0B0C]">{ctx.name.slice(0, 1).toUpperCase()}</span>;

  return (
    <div className={`nexo-shell min-h-dvh ${student ? "" : "lg:grid lg:grid-cols-[264px_1fr]"}`}>
      <BrandStyle branding={branding} />
      {!student && <aside className="nexo-sidebar dark sticky top-0 hidden h-dvh flex-col border-r border-surface-2 bg-bg p-4 text-ink lg:flex">
        <Link href="/painel" className="mb-6 flex items-center px-2 pt-2"><BrandLogo branding={branding} className="h-11" /></Link>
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
      </aside>}

      <Area student={student} className="flex min-h-dvh min-w-0 flex-col overflow-x-clip">
        <DemoBanner />
        <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-x-6 border-b border-line bg-surface px-4 py-2 max-lg:border-[#232529] max-lg:bg-[#0B0B0C] max-lg:text-white sm:px-6">
          <Link href="/painel" className={student ? "" : "lg:hidden"}><BrandLogo branding={branding} className="h-9 lg:h-11" /></Link>
          {student && <TopNav items={items} />}
          {companies.length > 1 ? (
            <form action={switchCompanyAction} className="flex items-center gap-2">
              <label htmlFor="companyId" className="sr-only">Empresa ativa</label>
              <select id="companyId" name="companyId" defaultValue={ctx.companyId ?? ""} className="max-w-[48vw] rounded-lg border border-line bg-surface px-2 py-2 text-sm sm:max-w-xs">
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status === "SUSPENDED" ? " (suspensa)" : ""}</option>)}
              </select>
              <button className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">Trocar</button>
            </form>
          ) : (
            <span className={`hidden truncate text-sm font-medium text-muted ${student ? "" : "lg:inline"}`}>{current?.name ?? "Sem empresa vinculada"}</span>
          )}
          <div className="hidden items-center gap-3 lg:flex">{bell}<Link href="/conta" className="flex items-center gap-2.5 px-1 py-1 hover:text-brand">{initial}<span className="max-w-40 truncate text-sm font-semibold">{student ? ctx.name.split(" ")[0] : ctx.name}</span></Link>{student && <form action={logoutAction}><button className="min-h-11 px-2 text-sm text-muted hover:text-ink">Sair</button></form>}</div>
          <div className="flex items-center gap-1 lg:hidden">
            {bell}
            {!student && <ThemeToggle className="inline-flex min-h-11 min-w-11 items-center justify-center text-lg" />}
            <form action={logoutAction}><button className="min-h-11 px-3 text-sm max-lg:text-[#B4B8C0]">Sair</button></form>
          </div>
        </header>
        {(sub?.status === "PAST_DUE" || sub?.status === "CANCELLED") && (
          <div role="status" className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
            {sub.status === "PAST_DUE" ? "A fatura da plataforma está em atraso." : "A assinatura da plataforma está cancelada; novos cadastros estão bloqueados."} <Link href="/painel/meu-plano" className="font-semibold underline">Ver meu plano</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 pb-24 lg:pb-10 fade-in"><InstallPrompt name={branding?.displayName ?? "Nexo Academy"} />{children}</main>
      </Area>
      <BottomNav items={items} student={student} />
    </div>
  );
}
