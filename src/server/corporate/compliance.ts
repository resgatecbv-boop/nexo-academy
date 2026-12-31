import { db } from "@/lib/db";
import type { AuthContext } from "@/lib/rbac/context";
import { appUrl, sendMail } from "@/lib/mail";
import { employeeScope, orgAccess } from "./orgs";

export const COMPLIANCE = {
  EM_DIA: "Em dia",
  PROXIMO: "Próximo do vencimento",
  VENCIDO: "Vencido",
  NAO_REALIZADO: "Não realizado",
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_PRATICA: "Aguardando avaliação prática",
} as const;
export type ComplianceCode = keyof typeof COMPLIANCE;

type Req = { id: string; courseId: string; recycleCourseId: string | null; validityMonths: number | null; normRef: string | null; course: { title: string } };
type Enr = { id: string; courseId: string; status: string; completedAt: Date | null; progressPercent: number; course: { requiresPractical: boolean }; practicals: { result: string }[] };
type Cert = { enrollmentId?: string; courseId: string; completedAt: Date; expiresAt: Date | null; status: string; code: string };

const addMonths = (d: Date, m: number) => { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() + m); return x; };

/** Situação de um requisito da matriz para um colaborador. */
export function evaluate(req: Req, enrollments: Enr[], certs: Cert[], now: Date, warnDays: number) {
  const courseIds = [req.courseId, req.recycleCourseId].filter(Boolean) as string[];
  const realized: { date: Date; expiresAt: Date | null; courseId: string; code: string | null }[] = [];
  for (const c of certs) {
    if (!courseIds.includes(c.courseId) || c.status === "REVOKED") continue;
    realized.push({ date: c.completedAt, expiresAt: req.validityMonths ? addMonths(c.completedAt, req.validityMonths) : c.expiresAt, courseId: c.courseId, code: c.code });
  }
  for (const e of enrollments) {
    if (!courseIds.includes(e.courseId) || e.status !== "COMPLETED" || !e.completedAt) continue;
    if (certs.some((c) => (c.enrollmentId ? c.enrollmentId === e.id : c.courseId === e.courseId) && c.status !== "REVOKED")) continue; // já contado pelo certificado
    realized.push({ date: e.completedAt, expiresAt: req.validityMonths ? addMonths(e.completedAt, req.validityMonths) : null, courseId: e.courseId, code: null });
  }
  realized.sort((a, b) => b.date.getTime() - a.date.getTime());
  const last = realized[0] ?? null;
  const active = enrollments.find((e) => courseIds.includes(e.courseId) && e.status === "ACTIVE");
  const inProgress = (): ComplianceCode | null => {
    if (!active) return null;
    const waitingPractical = active.progressPercent >= 100 && active.course.requiresPractical && !active.practicals.some((p) => p.result === "PASSED");
    return waitingPractical ? "AGUARDANDO_PRATICA" : "EM_ANDAMENTO";
  };
  let status: ComplianceCode;
  if (last && (!last.expiresAt || last.expiresAt > now)) {
    status = last.expiresAt && last.expiresAt.getTime() - now.getTime() <= warnDays * 86_400_000 ? "PROXIMO" : "EM_DIA";
  } else {
    status = inProgress() ?? (last ? "VENCIDO" : "NAO_REALIZADO");
  }
  // Curso a cursar para regularizar: reciclagem quando já houve realização e existe curso de reciclagem.
  const nextCourseId = last && req.recycleCourseId ? req.recycleCourseId : req.courseId;
  const daysLeft = last?.expiresAt ? Math.ceil((last.expiresAt.getTime() - now.getTime()) / 86_400_000) : null;
  return { requirementId: req.id, courseId: req.courseId, title: req.course.title, normRef: req.normRef, status, realizedAt: last?.date ?? null, expiresAt: last?.expiresAt ?? null, certificateCode: last?.code ?? null, daysLeft, nextCourseId };
}

const reqInclude = { course: { select: { title: true } } } as const;

/** Matriz × colaboradores com a situação de cada treinamento exigido. */
export async function complianceRows(employeeIds: string[]) {
  const emps = await db.employee.findMany({
    where: { id: { in: employeeIds } },
    include: { org: true, user: { select: { id: true, name: true, email: true } }, unit: { select: { name: true } }, department: { select: { name: true } }, jobRole: { include: { requirements: { include: reqInclude, orderBy: { createdAt: "asc" } } } } },
  });
  const userIds = emps.map((e) => e.userId);
  const courseIds = [...new Set(emps.flatMap((e) => e.jobRole?.requirements.flatMap((r) => [r.courseId, r.recycleCourseId].filter(Boolean) as string[]) ?? []))];
  const [enrollments, certs] = await Promise.all([
    db.enrollment.findMany({ where: { userId: { in: userIds }, courseId: { in: courseIds } }, select: { id: true, userId: true, courseId: true, status: true, completedAt: true, progressPercent: true, course: { select: { requiresPractical: true } }, practicals: { select: { result: true }, orderBy: { assessedAt: "desc" }, take: 1 } } }),
    db.certificate.findMany({ where: { userId: { in: userIds }, courseId: { in: courseIds } }, select: { enrollmentId: true, userId: true, courseId: true, completedAt: true, expiresAt: true, status: true, code: true } }),
  ]);
  const now = new Date();
  return emps.map((e) => ({
    employee: e,
    items: (e.jobRole?.requirements ?? []).map((r) => evaluate(r, enrollments.filter((x) => x.userId === e.userId), certs.filter((c) => c.userId === e.userId), now, e.org.warnDays)),
  }));
}

export async function orgCompliance(ctx: AuthContext, orgId: string, f: { unitId?: string; departmentId?: string; jobRoleId?: string; status?: string; q?: string } = {}) {
  const s = await orgAccess(ctx, orgId);
  const emps = await db.employee.findMany({
    where: { ...employeeScope(s), status: "ACTIVE", ...(f.unitId ? { unitId: f.unitId } : {}), ...(f.departmentId ? { departmentId: f.departmentId } : {}), ...(f.jobRoleId ? { jobRoleId: f.jobRoleId } : {}), ...(f.q ? { user: { name: { contains: f.q, mode: "insensitive" } } } : {}) },
    select: { id: true }, orderBy: { user: { name: "asc" } },
  });
  let rows = await complianceRows(emps.map((e) => e.id));
  rows.sort((a, b) => a.employee.user.name.localeCompare(b.employee.user.name, "pt-BR"));
  if (f.status && f.status in COMPLIANCE) rows = rows.map((r) => ({ ...r, items: r.items.filter((i) => i.status === f.status) })).filter((r) => r.items.length);
  const all = rows.flatMap((r) => r.items);
  const count = Object.fromEntries(Object.keys(COMPLIANCE).map((k) => [k, all.filter((i) => i.status === k).length])) as Record<ComplianceCode, number>;
  const total = all.length;
  const ok = count.EM_DIA + count.PROXIMO;
  return { scope: s, rows, count, total, percent: total ? Math.round((ok / total) * 100) : null, employees: emps.length };
}

export async function complianceCsv(ctx: AuthContext, orgId: string, f: Parameters<typeof orgCompliance>[2] = {}) {
  const { rows } = await orgCompliance(ctx, orgId, f);
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const d = (x: Date | null) => (x ? x.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
  const head = ["Colaborador", "E-mail", "Matrícula", "Unidade", "Setor", "Função", "Treinamento", "Referência normativa", "Situação", "Realizado em", "Vence em", "Certificado"];
  const lines = rows.flatMap((r) => (r.items.length ? r.items : [null]).map((i) => [
    r.employee.user.name, r.employee.user.email, r.employee.registration, r.employee.unit?.name, r.employee.department?.name, r.employee.jobRole?.name ?? "sem função",
    i?.title ?? "", i?.normRef ?? "", i ? COMPLIANCE[i.status] : "", d(i?.realizedAt ?? null), d(i?.expiresAt ?? null), i?.certificateCode ?? "",
  ].map(esc).join(";")));
  return "﻿" + [head.join(";"), ...lines].join("\r\n");
}

/** Treinamentos obrigatórios do próprio colaborador (todas as empresas em que está cadastrado). */
export async function myMandatoryTrainings(ctx: AuthContext) {
  const emps = await db.employee.findMany({ where: { userId: ctx.userId, status: "ACTIVE", org: { companyId: ctx.companyId ?? undefined, status: "ACTIVE" } }, select: { id: true } });
  return complianceRows(emps.map((e) => e.id));
}

/**
 * Avisos de vencimento (worker): para cada limiar configurado na empresa (ex.: 90, 60, 30, 15, 7 e 0 dias),
 * envia um único aviso ao colaborador e aos responsáveis. Também avisa treinamentos obrigatórios não realizados.
 */
export async function sendComplianceAlerts() {
  const emps = await db.employee.findMany({ where: { status: "ACTIVE", org: { status: "ACTIVE" }, jobRoleId: { not: null } }, select: { id: true } });
  let sent = 0;
  for (let i = 0; i < emps.length; i += 200) {
    const rows = await complianceRows(emps.slice(i, i + 200).map((e) => e.id));
    for (const { employee: e, items } of rows) {
      for (const it of items) {
        let key: string | null = null, subject = "";
        if (it.expiresAt && it.daysLeft !== null && (it.status === "PROXIMO" || it.status === "EM_DIA" || it.status === "VENCIDO")) {
          const thresholds = [...e.org.alertDays].sort((a, b) => a - b);
          const t = thresholds.find((x) => it.daysLeft! <= x);
          if (t === undefined) continue;
          key = `exp:${it.expiresAt.toISOString().slice(0, 10)}:${t}`;
          subject = it.daysLeft! <= 0 ? `Treinamento vencido: ${it.title}` : `Treinamento vence em ${it.daysLeft} dia(s): ${it.title}`;
        } else if (it.status === "NAO_REALIZADO") {
          key = "pending"; subject = `Treinamento obrigatório pendente: ${it.title}`;
        }
        if (!key) continue;
        try { await db.complianceAlert.create({ data: { employeeId: e.id, courseId: it.courseId, key } }); } catch { continue; } // já enviado
        const managers = await db.orgManager.findMany({ where: { orgId: e.orgId, OR: [{ unitId: null }, { unitId: e.unitId }], AND: [{ OR: [{ departmentId: null }, { departmentId: e.departmentId }] }] }, include: { user: { select: { email: true } } } });
        const when = it.expiresAt ? `\nVencimento: ${it.expiresAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "";
        await sendMail({ to: e.user.email, subject, text: `Olá, ${e.user.name.split(" ")[0]}.\n\n${subject}${it.normRef ? ` (${it.normRef})` : ""}.${when}\n\nVeja seus treinamentos: ${appUrl("/meus-treinamentos")}` }).catch(() => undefined);
        for (const m of managers) {
          await sendMail({ to: m.user.email, subject: `[${e.org.name}] ${subject} — ${e.user.name}`, text: `${e.user.name} (${e.jobRole?.name ?? "sem função"}): ${subject}.${when}\n\nPainel de conformidade: ${appUrl(`/painel/corporativo/${e.orgId}`)}` }).catch(() => undefined);
        }
        sent++;
      }
    }
  }
  return sent;
}
