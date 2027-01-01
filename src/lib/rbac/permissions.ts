/**
 * Catálogo central de permissões. Toda checagem de acesso no servidor usa
 * estes códigos. Novas etapas acrescentam códigos aqui sem mudar o mecanismo.
 */
export const PERMISSIONS = {
  // Plataforma (somente cargos de escopo PLATFORM têm efeito global)
  "platform.companies.manage": "Criar, editar e suspender empresas",
  "platform.roles.manage": "Editar cargos de sistema",
  "platform.owner": "Controle integral da plataforma",

  // Administração da empresa
  "dashboard.view": "Ver o dashboard administrativo",
  "users.read": "Ver usuários",
  "users.create": "Cadastrar e convidar usuários",
  "users.update": "Editar dados de usuários",
  "users.suspend": "Suspender e reativar usuários",
  "users.assign_role": "Alterar o cargo de usuários",
  "roles.read": "Ver cargos e permissões",
  "roles.manage": "Criar, editar e excluir cargos personalizados",
  "company.settings": "Alterar configurações gerais da empresa",
  "company.branding": "Alterar a identidade visual",
  "audit.read": "Consultar a auditoria",

  // Educacional, comercial e próximas etapas
  "courses.read": "Ver cursos",
  "courses.manage_own": "Gerenciar os próprios cursos",
  "courses.manage_all": "Gerenciar todos os cursos da empresa",
  "courses.approve": "Aprovar e publicar cursos",
  "categories.manage": "Gerenciar categorias de cursos",
  "enrollments.manage": "Matricular e cancelar matrículas de alunos",
  "students.read_own": "Acompanhar os alunos dos próprios cursos",
  "students.read_all": "Acompanhar todos os alunos da empresa",
  "practical.record": "Registrar frequência e avaliações práticas dos alunos",
  "certificates.manage": "Consultar, revogar e configurar certificados",
  "sales.manage": "Gerenciar vitrine, combos e cupons",
  "sales.read_own": "Ver as vendas dos próprios cursos",
  "finance.read": "Ver pedidos, pagamentos e relatórios de vendas",
  "finance.manage": "Reembolsar e cancelar pedidos",
  "ai.assistant": "Usar o assistente administrativo e a equipe de agentes de IA (não alteram dados)",
  "ai.manage": "Configurar a IA da empresa e acompanhar o consumo",
  "mentorships.manage_own": "Atuar como mentor: perfil, agenda, pacotes, sessões e grupos próprios",
  "mentorships.manage_all": "Aprovar mentores e acompanhar todas as mentorias da empresa",
  "marketplace.sell": "Vender pelo marketplace: cadastro de vendedor, vendas, comissões e repasses próprios",
  "marketplace.manage": "Aprovar vendedores e afiliados, definir comissões, coprodutores e regras de repasse",
  "affiliate.self": "Divulgar produtos como afiliado e acompanhar as próprias comissões",
  "corporate.admin": "Cadastrar empresas clientes, responsáveis e licenças (todas as empresas clientes)",
  "corporate.manage": "Portal da empresa cliente: colaboradores, matriz, licenças e relatórios da própria empresa",
  "corporate.self": "Consultar os próprios treinamentos obrigatórios",
  "support.tickets": "Atender chamados de suporte (Etapa 10)",
  "learning.self": "Acessar a área do aluno",
  "community.moderate": "Moderar a comunidade: fixar, ocultar e excluir publicações e publicar comunicados",
  "notifications.send": "Enviar avisos aos alunos (sininho e notificação no celular)",
  "automations.manage": "Criar e-mails e avisos automáticos (automações)",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const PLATFORM_ONLY_PERMISSIONS: Permission[] = [
  "platform.companies.manage",
  "platform.roles.manage",
  "platform.owner",
];

export const PERMISSION_GROUPS: { label: string; prefix: string[] }[] = [
  { label: "Plataforma", prefix: ["platform."] },
  { label: "Administração", prefix: ["dashboard.", "users.", "roles.", "company.", "audit."] },
  { label: "Educacional", prefix: ["courses.", "categories.", "enrollments.", "students.", "practical.", "certificates.", "learning.", "mentorships."] },
  { label: "Comercial e financeiro", prefix: ["sales.", "finance.", "marketplace.", "affiliate."] },
  { label: "Corporativo e suporte", prefix: ["corporate.", "support."] },
  { label: "Comunidade e avisos", prefix: ["community.", "notifications.", "automations."] },
  { label: "Inteligência artificial", prefix: ["ai."] },
];

export function isPermission(code: string): code is Permission {
  return code in PERMISSIONS;
}

/** O administrador da empresa tem todas as permissões de empresa (nenhuma de plataforma). */
const ADMIN_COMPANY: Permission[] = ALL_PERMISSIONS.filter((p) => !PLATFORM_ONLY_PERMISSIONS.includes(p));

export type SystemRoleDef = {
  key: string;
  name: string;
  description: string;
  scope: "PLATFORM" | "COMPANY";
  permissions: Permission[];
};

/** Os 16 perfis do briefing, criados como cargos de sistema pelo seed. */
export const SYSTEM_ROLES: SystemRoleDef[] = [
  { key: "owner", name: "Proprietário da plataforma", scope: "PLATFORM",
    description: "Controle integral da plataforma e de todas as empresas.",
    permissions: [...ALL_PERMISSIONS] },
  { key: "superadmin", name: "Superadministrador", scope: "PLATFORM",
    description: "Administra todas as empresas, exceto a propriedade da plataforma.",
    permissions: ALL_PERMISSIONS.filter((p) => p !== "platform.owner") },
  { key: "company_admin", name: "Administrador da empresa", scope: "COMPANY",
    description: "Administra usuários, cargos, configurações e identidade da própria empresa.",
    permissions: ADMIN_COMPANY },
  { key: "education_director", name: "Diretor educacional", scope: "COMPANY",
    description: "Responsável pela estratégia educacional da empresa.",
    permissions: ["dashboard.view", "users.read", "roles.read", "audit.read", "courses.read", "courses.manage_all", "courses.approve", "categories.manage", "enrollments.manage", "students.read_all", "students.read_own", "practical.record", "certificates.manage", "ai.assistant", "ai.manage", "mentorships.manage_all", "corporate.admin", "community.moderate", "notifications.send", "learning.self"] },
  { key: "pedagogical_coordinator", name: "Coordenador pedagógico", scope: "COMPANY",
    description: "Coordena cursos, turmas e acompanhamento dos alunos.",
    permissions: ["dashboard.view", "users.read", "courses.read", "courses.manage_all", "courses.approve", "categories.manage", "enrollments.manage", "students.read_all", "students.read_own", "practical.record", "certificates.manage", "ai.assistant", "mentorships.manage_all", "community.moderate", "notifications.send", "learning.self"] },
  { key: "finance_manager", name: "Gestor financeiro", scope: "COMPANY",
    description: "Acompanha vendas, recebíveis, reembolsos e repasses.",
    permissions: ["dashboard.view", "users.read", "sales.manage", "finance.read", "finance.manage", "marketplace.manage", "ai.assistant", "learning.self"] },
  { key: "teacher", name: "Professor", scope: "COMPANY",
    description: "Acessa apenas os cursos e alunos sob sua responsabilidade.",
    permissions: ["courses.manage_own", "students.read_own", "practical.record", "sales.read_own", "marketplace.sell", "learning.self"] },
  { key: "instructor", name: "Instrutor", scope: "COMPANY",
    description: "Conduz aulas práticas e registra avaliações das próprias turmas.",
    permissions: ["courses.read", "students.read_own", "practical.record", "learning.self"] },
  { key: "mentor", name: "Mentor", scope: "COMPANY",
    description: "Gerencia a própria agenda e as próprias mentorias.",
    permissions: ["mentorships.manage_own", "students.read_own", "sales.read_own", "marketplace.sell", "learning.self"] },
  { key: "content_producer", name: "Produtor de conteúdo", scope: "COMPANY",
    description: "Cria e comercializa os próprios conteúdos.",
    permissions: ["courses.read", "courses.manage_own", "sales.read_own", "marketplace.sell", "learning.self"] },
  { key: "seller", name: "Vendedor", scope: "COMPANY",
    description: "Acessa apenas os próprios produtos, vendas, comissões e recebíveis.",
    permissions: ["sales.read_own", "marketplace.sell", "learning.self"] },
  { key: "affiliate", name: "Afiliado", scope: "COMPANY",
    description: "Divulga produtos autorizados e acompanha as próprias comissões.",
    permissions: ["affiliate.self", "learning.self"] },
  { key: "business_manager", name: "Gestor empresarial", scope: "COMPANY",
    description: "Gerencia colaboradores e treinamentos da empresa contratante.",
    permissions: ["corporate.manage", "corporate.self", "learning.self"] },
  { key: "employee", name: "Colaborador", scope: "COMPANY",
    description: "Colaborador de empresa contratante, com trilhas obrigatórias.",
    permissions: ["corporate.self", "learning.self"] },
  { key: "student", name: "Aluno", scope: "COMPANY",
    description: "Acessa a área do aluno e os cursos adquiridos.",
    permissions: ["learning.self"] },
  { key: "support", name: "Suporte", scope: "COMPANY",
    description: "Atende chamados e consulta dados de acesso dos usuários.",
    permissions: ["users.read", "support.tickets", "learning.self"] },
];

export const DEFAULT_SIGNUP_ROLE_KEY = "student";
