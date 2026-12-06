import type { Permission } from "@/lib/rbac/permissions";

export type NavItem = { href: string; label: string; icon: string; perm?: Permission; platform?: boolean; mobile?: boolean; short?: string };

export const NAV: NavItem[] = [
  { href: "/painel", label: "Início", icon: "⌂", mobile: true },
  { href: "/painel/usuarios", label: "Usuários", icon: "👥", perm: "users.read", mobile: true },
  { href: "/painel/cargos", label: "Cargos e permissões", icon: "🛡", perm: "roles.read" },
  { href: "/painel/empresas", label: "Empresas", icon: "🏢", platform: true },
  { href: "/painel/empresa", label: "Configurações", short: "Ajustes", icon: "⚙", perm: "company.settings", mobile: true },
  { href: "/painel/identidade-visual", label: "Identidade visual", icon: "🎨", perm: "company.branding" },
  { href: "/painel/auditoria", label: "Auditoria", icon: "📜", perm: "audit.read" },
  { href: "/conta", label: "Minha conta", short: "Conta", icon: "👤", mobile: true },
];
