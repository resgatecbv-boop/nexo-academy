import type { EnrollmentSource, Prisma } from "@prisma/client";
import { conflict } from "@/lib/errors";

/**
 * Cada pessoa tem uma matrícula atual por curso (archiveKey vazio). Refazer um
 * curso concluído arquiva a matrícula anterior e abre outra: progresso, provas,
 * práticas e certificado da edição anterior continuam guardados com ela.
 */
export const CURRENT = { archiveKey: "" } as const;
export const currentKey = (userId: string, courseId: string) => ({ userId_courseId_archiveKey: { userId, courseId, archiveKey: "" } });

type State = { status: string; completedAt: Date | null; expiresAt: Date | null };

/** Já concluiu esta edição (mesmo que o acesso tenha sido encerrado depois). */
export const isFinished = (e: State) => e.status === "COMPLETED" || (e.status !== "ACTIVE" && !!e.completedAt);
export const accessEnded = (e: State, now = new Date()) => e.status === "CANCELLED" || e.status === "EXPIRED" || (!!e.expiresAt && e.expiresAt <= now);
/** Situação ao reabrir o acesso sem começar de novo: quem concluiu continua concluído. */
export const reopenedStatus = (e: State) => (isFinished(e) ? "COMPLETED" as const : "ACTIVE" as const);

export async function openNewEdition(
  tx: Prisma.TransactionClient,
  prev: { id: string; companyId: string; userId: string; courseId: string; edition: number },
  data: { source: EnrollmentSource; expiresAt: Date | null; orderId?: string; subscriptionId?: string | null; licenseId?: string },
) {
  const r = await tx.enrollment.updateMany({ where: { id: prev.id, ...CURRENT, status: { not: "ACTIVE" } }, data: { archiveKey: prev.id } });
  if (!r.count) throw conflict("A matrícula mudou enquanto era processada. Atualize a página e tente de novo.");
  return tx.enrollment.create({ data: { companyId: prev.companyId, userId: prev.userId, courseId: prev.courseId, edition: prev.edition + 1, ...data } });
}
