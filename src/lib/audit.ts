import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type AuditInput = {
  action: string;
  companyId?: string | null;
  actorUserId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
  ip?: string | null;
  userAgent?: string | null;
};

type Tx = Prisma.TransactionClient | typeof db;

/** Registra um evento de auditoria. Use dentro da mesma transação da operação. */
export async function audit(input: AuditInput, tx: Tx = db) {
  await tx.auditLog.create({
    data: {
      action: input.action,
      companyId: input.companyId ?? null,
      actorUserId: input.actorUserId ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      ip: input.ip ?? null,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    },
  });
}

export const AUDIT_LABELS: Record<string, string> = {
  "auth.signup": "Cadastro realizado",
  "auth.login": "Login",
  "auth.login_failed": "Tentativa de login falhou",
  "auth.logout": "Logout",
  "auth.email_verified": "E-mail confirmado",
  "auth.password_reset_requested": "Recuperação de senha solicitada",
  "auth.password_reset": "Senha redefinida",
  "auth.password_changed": "Senha alterada",
  "auth.mfa_enabled": "MFA ativado",
  "auth.mfa_disabled": "MFA desativado",
  "auth.mfa_failed": "Código MFA inválido",
  "auth.session_revoked": "Sessão encerrada",
  "user.created": "Usuário cadastrado",
  "user.updated": "Usuário atualizado",
  "user.suspended": "Usuário suspenso",
  "user.reactivated": "Usuário reativado",
  "user.role_changed": "Cargo alterado",
  "user.membership_removed": "Vínculo com a empresa removido",
  "user.data_exported": "Dados pessoais exportados",
  "role.created": "Cargo criado",
  "role.updated": "Cargo atualizado",
  "role.deleted": "Cargo excluído",
  "company.created": "Empresa criada",
  "company.updated": "Empresa atualizada",
  "company.suspended": "Empresa suspensa",
  "company.reactivated": "Empresa reativada",
  "company.settings_updated": "Configurações atualizadas",
  "branding.updated": "Identidade visual atualizada",
  "course.created": "Curso criado",
  "mentor.created": "Perfil de mentor criado",
  "mentor.updated": "Perfil de mentor alterado",
  "mentor.approved": "Mentor aprovado",
  "mentor.deactivated": "Mentor desativado",
  "mentor.package_created": "Pacote de mentoria criado",
  "mentor.package_updated": "Pacote de mentoria alterado",
  "mentorship.booked": "Sessão de mentoria agendada",
  "mentorship.cancelled": "Sessão de mentoria cancelada",
  "mentorship.rescheduled": "Sessão de mentoria reagendada",
  "mentorship.finished": "Resultado de sessão de mentoria registrado",
  "mentorship.group_created": "Grupo de mentoria criado",
  "mentorship.group_over_capacity": "Grupo de mentoria acima da capacidade (pagamento aprovado)",
  "mentorship.member_removed": "Participante removido de grupo de mentoria",
  "marketplace.settings_updated": "Regras do marketplace alteradas",
  "marketplace.product_updated": "Divisão de produto alterada (vendedor, coprodutores, afiliados)",
  "partner.seller_applied": "Cadastro de vendedor enviado",
  "partner.affiliate_applied": "Cadastro de afiliado enviado",
  "partner.seller_approved": "Vendedor aprovado",
  "partner.seller_suspended": "Vendedor suspenso",
  "partner.seller_rejected": "Vendedor recusado",
  "partner.affiliate_approved": "Afiliado aprovado",
  "partner.affiliate_suspended": "Afiliado suspenso",
  "partner.affiliate_rejected": "Afiliado recusado",
  "partner.share_changed": "Participação do vendedor alterada",
  "partner.payout_account_connected": "Conta de recebimento conectada",
  "affiliate.self_referral": "Autoindicação de afiliado recusada",
  "payout.requested": "Repasse solicitado",
  "payout.paid": "Repasse pago",
  "payout.cancelled": "Repasse cancelado",
  "ai.settings_updated": "Configurações de IA alteradas",
  "ai.course_draft_generated": "Proposta de curso gerada pela IA",
  "ai.course_draft_applied": "Curso criado a partir de proposta da IA",
  "ai.questions_generated": "Questões geradas pela IA",
  "ai.questions_applied": "Questões da IA aprovadas para o banco",
  "ai.draft_discarded": "Rascunho da IA descartado",
  "course.updated": "Curso atualizado",
  "enrollment.created": "Matrícula realizada",
  "enrollment.cancelled": "Matrícula cancelada",
  "enrollment.completed": "Curso concluído",
  "media.uploaded": "Arquivo enviado",
  "media.deleted": "Arquivo excluído",
  "order.created": "Pedido criado",
  "order.paid": "Pedido pago",
  "order.cancelled": "Pedido cancelado",
  "order.refunded": "Pedido reembolsado",
  "order.refund_requested": "Reembolso solicitado",
  "order.charged_back": "Contestação de pagamento",
  "payment.amount_mismatch": "Pagamento com valor divergente",
  "coupon.created": "Cupom criado",
  "coupon.activated": "Cupom ativado",
  "coupon.deactivated": "Cupom desativado",
  "combo.created": "Combo criado",
  "combo.updated": "Combo atualizado",
  "question.created": "Questão criada",
  "exam.created": "Prova criada",
  "exam.published": "Prova publicada",
  "exam.draft": "Prova voltou para rascunho",
  "exam.archived": "Prova arquivada",
  "exam.attempt_started": "Prova iniciada",
  "exam.attempt_submitted": "Prova enviada",
  "practical.recorded": "Avaliação prática registrada",
  "certificate.issued": "Certificado emitido",
  "certificate.revoked": "Certificado revogado",
  "certificate.settings_updated": "Modelo de certificado atualizado",
};
