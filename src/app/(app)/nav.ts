import type { Permission } from "@/lib/rbac/permissions";

export type NavItem = { href: string; label: string; icon: string; perm?: Permission; anyPerm?: Permission[]; platform?: boolean; mobile?: boolean; short?: string; section?: string };

export const NAV: NavItem[] = [
  { href: "/painel", label: "Início", icon: "⌂", mobile: true },
  { href: "/aprender", label: "Meus cursos", short: "Estudar", icon: "▶", perm: "learning.self", mobile: true },
  { href: "/aprender/catalogo", label: "Catálogo", icon: "🔎", perm: "learning.self" },
  { href: "/aprender/avaliacoes", label: "Minhas avaliações", icon: "📝", perm: "learning.self" },
  { href: "/certificados", label: "Meus certificados", icon: "🎓", perm: "learning.self" },
  { href: "/mentorias", label: "Mentorias", icon: "🤝", perm: "learning.self" },
  { href: "/carrinho", label: "Carrinho", icon: "🛒", perm: "learning.self" },
  { href: "/pedidos", label: "Meus pedidos", icon: "🧾", perm: "learning.self" },
  { href: "/painel/cursos", label: "Cursos", icon: "📚", anyPerm: ["courses.manage_all", "courses.manage_own", "courses.read"], mobile: true, section: "Educacional" },
  { href: "/painel/categorias", label: "Categorias", icon: "🏷", perm: "categories.manage", section: "Educacional" },
  { href: "/painel/certificados", label: "Certificados", icon: "🏅", perm: "certificates.manage", section: "Educacional" },
  { href: "/painel/biblioteca", label: "Biblioteca", icon: "🗂", anyPerm: ["courses.manage_all", "courses.manage_own"], section: "Educacional" },
  { href: "/painel/mentoria", label: "Minha mentoria", icon: "📅", perm: "mentorships.manage_own", section: "Mentorias" },
  { href: "/painel/mentorias", label: "Mentores", icon: "🧑‍🏫", perm: "mentorships.manage_all", section: "Mentorias" },
  { href: "/painel/ia/criar-curso", label: "Criar curso com IA", icon: "✨", anyPerm: ["courses.manage_all", "courses.manage_own"], section: "Inteligência artificial" },
  { href: "/painel/ia", label: "Assistente de IA", icon: "🤖", perm: "ai.assistant", section: "Inteligência artificial" },
  { href: "/painel/ia/configuracoes", label: "Configurações de IA", icon: "🧠", perm: "ai.manage", section: "Inteligência artificial" },
  { href: "/painel/vendas", label: "Vendas", icon: "💰", anyPerm: ["finance.read", "sales.read_own"], section: "Comercial" },
  { href: "/painel/combos", label: "Combos", icon: "📦", perm: "sales.manage", section: "Comercial" },
  { href: "/painel/cupons", label: "Cupons", icon: "🏷", perm: "sales.manage", section: "Comercial" },
  { href: "/painel/usuarios", label: "Usuários", icon: "👥", perm: "users.read", section: "Administração" },
  { href: "/painel/cargos", label: "Cargos e permissões", icon: "🛡", perm: "roles.read", section: "Administração" },
  { href: "/painel/empresas", label: "Empresas", icon: "🏢", platform: true, section: "Administração" },
  { href: "/painel/empresa", label: "Configurações", short: "Ajustes", icon: "⚙", perm: "company.settings", section: "Administração" },
  { href: "/painel/identidade-visual", label: "Identidade visual", icon: "🎨", perm: "company.branding", section: "Administração" },
  { href: "/painel/auditoria", label: "Auditoria", icon: "📜", perm: "audit.read", section: "Administração" },
  { href: "/conta", label: "Minha conta", short: "Conta", icon: "👤", mobile: true },
];
