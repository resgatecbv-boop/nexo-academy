/** As 12 modalidades de negócio; o proprietário habilita cada uma por empresa. */
export const BUSINESS_MODES = {
  own_school: "Escola própria",
  training_company: "Empresa de treinamentos",
  marketplace: "Marketplace de cursos",
  mentorship_platform: "Plataforma de mentorias",
  corporate_school: "Escola corporativa",
  single_courses: "Venda de cursos individuais",
  subscriptions: "Venda de assinaturas",
  members_club: "Clube de membros",
  digital_products: "Venda de produtos digitais",
  saas_resale: "Comercialização da plataforma como SaaS",
  licensing: "Licenciamento para outras empresas",
  white_label: "White-label com identidade personalizada",
} as const;

export type BusinessMode = keyof typeof BUSINESS_MODES;
export const isBusinessMode = (v: string): v is BusinessMode => v in BUSINESS_MODES;
