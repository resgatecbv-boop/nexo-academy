import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { testOutbox } from "@/lib/mail";
import { icsEvent } from "@/lib/ics";
import { zonedParts, zonedToUtc } from "@/lib/tz";
import * as M from "@/server/mentorship/mentors";
import * as B from "@/server/mentorship/bookings";
import * as G from "@/server/mentorship/groups";
import * as commerce from "@/server/commerce";
import { SimulatorProvider } from "@/lib/payments";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "00:00", end: "23:59" }));

async function setup(opts: { tz?: string; cancelHours?: number } = {}) {
  const company = await makeCompany();
  if (opts.tz) await db.company.update({ where: { id: company.id }, data: { timezone: opts.tz } });
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: mentor } = await makeUser({ companyId: company.id, roleKey: "mentor" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const profile = await M.saveMyMentorProfile(mentor, { headline: "Instrutor de brigada", sessionMinutes: "60", bufferMinutes: "0", minNoticeHours: "0", cancelHours: String(opts.cancelHours ?? 24), meetingUrl: "https://meet.google.com/abc-defg-hij" });
  expect(profile.status).toBe("PENDING");
  await M.setMentorStatus(admin, profile.id, "ACTIVE");
  return { company, admin, mentor, aluno, mentorId: profile.id };
}

async function freeCredits(mentor: AuthContext, aluno: AuthContext, sessions = 3) {
  const pkg = await M.savePackage(mentor, null, { title: "Pacote experimental", sessions: String(sessions), price: "0" });
  await B.claimFreePackage(aluno, pkg);
  return pkg;
}

function simWebhook(orderId: string, amountCents: number) {
  const eventId = uid();
  const body = JSON.stringify({ eventId, paymentId: `sim-${eventId}`, orderId, status: "APPROVED", method: "pix", amountCents });
  return commerce.handleWebhook("simulador", { url: "http://teste.local/api/pagamentos/webhook/simulador", headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(body) }), body });
}

describe("fuso horário e horários livres", () => {
  it("converte hora local para UTC e de volta", () => {
    const d = zonedToUtc(2026, 3, 10, 9 * 60, "America/Sao_Paulo");
    expect(d.toISOString()).toBe("2026-03-10T12:00:00.000Z");
    const p = zonedParts(d, "America/Manaus");
    expect([p.hour, p.minute]).toEqual([8, 0]);
  });

  it("gera horários na janela do fuso da empresa e respeita bloqueios", async () => {
    const { mentor, mentorId } = await setup({ tz: "America/Manaus" });
    await M.setAvailability(mentor, [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "11:00" })));
    const slots = await M.availableSlots(mentorId, 7);
    expect(slots.length).toBeGreaterThanOrEqual(12);
    for (const s of slots) {
      const p = zonedParts(s.start, "America/Manaus");
      expect([9, 10]).toContain(p.hour);
      expect(s.end.getTime() - s.start.getTime()).toBe(3600_000);
    }
    await M.addBlock(mentor, { startsAt: slots[0].start.toISOString(), endsAt: slots[0].end.toISOString() });
    const after = await M.availableSlots(mentorId, 7);
    expect(after.some((s) => s.start.getTime() === slots[0].start.getTime())).toBe(false);
  });

  it("data e hora digitadas no formulário valem no fuso da empresa", async () => {
    const { mentor } = await setup({ tz: "America/Sao_Paulo" });
    const id = await G.saveGroup(mentor, null, { title: "Turma", capacity: "5", price: "0", minAttendancePercent: "0" });
    const s = await G.addGroupSession(mentor, id, { title: "E1", startsAt: "2030-03-10T19:00", minutes: "60" });
    expect(s.startsAt.toISOString()).toBe("2030-03-10T22:00:00.000Z");
    const b = await M.addBlock(mentor, { startsAt: "2030-03-11T08:00", endsAt: "2030-03-11T12:00" });
    expect(b.startsAt.toISOString()).toBe("2030-03-11T11:00:00.000Z");
  });

  it("recusa janelas sobrepostas ou menores que a sessão", async () => {
    const { mentor } = await setup();
    await expect(M.setAvailability(mentor, [{ weekday: 1, start: "09:00", end: "12:00" }, { weekday: 1, start: "11:00", end: "13:00" }])).rejects.toThrow(/sobrepostas/);
    await expect(M.setAvailability(mentor, [{ weekday: 1, start: "09:00", end: "09:30" }])).rejects.toThrow(/menor/);
  });

  it("perfil pendente não aparece na vitrine nem recebe reservas", async () => {
    const company = await makeCompany();
    const { ctx: mentor } = await makeUser({ companyId: company.id, roleKey: "mentor" });
    const { ctx: aluno } = await makeUser({ companyId: company.id });
    const p = await M.saveMyMentorProfile(mentor, { headline: "Mentor novo", sessionMinutes: "60", bufferMinutes: "0", minNoticeHours: "0", cancelHours: "24" });
    await M.setAvailability(mentor, ALL_WEEK);
    expect(await M.listMentors(aluno)).toHaveLength(0);
    expect(await M.availableSlots(p.id)).toHaveLength(0);
    await expect(M.setMentorStatus(mentor, p.id, "ACTIVE")).rejects.toThrow();
  });
});

describe("reservas individuais", () => {
  it("reserva consome crédito; mesmo horário não pode ser reservado duas vezes", async () => {
    const { company, mentor, aluno, mentorId } = await setup();
    await M.setAvailability(mentor, ALL_WEEK);
    await freeCredits(mentor, aluno, 2);
    const { ctx: outro } = await makeUser({ companyId: company.id });
    await freeCredits(mentor, outro, 1).catch(async () => {
      const pkg = await db.mentorshipPackage.findFirstOrThrow({ where: { mentorId } });
      await B.claimFreePackage(outro, pkg.id);
    });
    const slot = (await M.availableSlots(mentorId))[5];
    testOutbox.length = 0;
    const id = await B.bookSession(aluno, { mentorId, startsAt: slot.start.toISOString(), topic: "Carreira em brigada" });
    const credit = (await B.myCredits(aluno, mentorId))[0];
    expect(credit.remaining).toBe(1);
    // confirmação para aluno e mentor, com convite de calendário
    expect(testOutbox.filter((m) => m.subject.startsWith("Mentoria agendada"))).toHaveLength(2);
    expect(testOutbox[0].attachments?.[0].content).toContain("BEGIN:VEVENT");
    await expect(B.bookSession(outro, { mentorId, startsAt: slot.start.toISOString(), topic: "Outro tema" })).rejects.toThrow(/disponível/);
    // o horário sai da lista
    expect((await M.availableSlots(mentorId)).some((s) => s.start.getTime() === slot.start.getTime())).toBe(false);
    const b = await db.mentorshipBooking.findUniqueOrThrow({ where: { id } });
    expect(b.meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("o banco impede sobreposição mesmo sem passar pela checagem de horários", async () => {
    const { company, mentor, aluno, mentorId } = await setup();
    const { user: outro } = await makeUser({ companyId: company.id });
    const start = new Date(Date.now() + 5 * 86_400_000);
    const base = { companyId: company.id, mentorId, topic: "x", startsAt: start, endsAt: new Date(start.getTime() + 3600_000) };
    await db.mentorshipBooking.create({ data: { ...base, studentId: aluno.userId } });
    await expect(db.mentorshipBooking.create({ data: { ...base, studentId: outro.id, startsAt: new Date(start.getTime() + 1800_000), endsAt: new Date(start.getTime() + 5400_000) } })).rejects.toThrow();
    void mentor;
  });

  it("sem crédito não agenda; pacote gratuito só uma vez", async () => {
    const { mentor, aluno, mentorId } = await setup();
    await M.setAvailability(mentor, ALL_WEEK);
    const slot = (await M.availableSlots(mentorId))[3];
    await expect(B.bookSession(aluno, { mentorId, startsAt: slot.start.toISOString(), topic: "Tema" })).rejects.toThrow(/sessões disponíveis/);
    const pkg = await freeCredits(mentor, aluno, 1);
    await expect(B.claimFreePackage(aluno, pkg)).rejects.toThrow(/já usou/);
  });

  it("cancelamento dentro do prazo devolve o crédito; fora do prazo, não", async () => {
    const { mentor, aluno, mentorId } = await setup({ cancelHours: 24 });
    await M.setAvailability(mentor, ALL_WEEK);
    await freeCredits(mentor, aluno, 2);
    const slots = await M.availableSlots(mentorId, 10);
    const far = slots.find((s) => s.start.getTime() > Date.now() + 72 * 3600_000)!;
    const near = slots.find((s) => s.start.getTime() < Date.now() + 12 * 3600_000)!;
    const a = await B.bookSession(aluno, { mentorId, startsAt: far.start.toISOString(), topic: "Tema A" });
    const b = await B.bookSession(aluno, { mentorId, startsAt: near.start.toISOString(), topic: "Tema B" });
    expect((await B.myCredits(aluno, mentorId))).toHaveLength(0);
    expect((await B.cancelBooking(aluno, a, "")).creditReturned).toBe(true);
    expect((await B.myCredits(aluno, mentorId))[0].remaining).toBe(1);
    expect((await B.cancelBooking(aluno, b, "imprevisto")).creditReturned).toBe(false);
    expect((await B.myCredits(aluno, mentorId))[0].remaining).toBe(1);
  });

  it("mentor cancela com motivo obrigatório e o crédito volta", async () => {
    const { mentor, aluno, mentorId } = await setup({ cancelHours: 24 });
    await M.setAvailability(mentor, ALL_WEEK);
    await freeCredits(mentor, aluno, 1);
    const near = (await M.availableSlots(mentorId))[0];
    const id = await B.bookSession(aluno, { mentorId, startsAt: near.start.toISOString(), topic: "Tema" });
    await expect(B.cancelBooking(mentor, id, "")).rejects.toThrow(/motivo/);
    expect((await B.cancelBooking(mentor, id, "Emergência operacional")).creditReturned).toBe(true);
    expect((await B.myCredits(aluno, mentorId))[0].remaining).toBe(1);
  });

  it("reagendamento troca o horário; outro aluno não acessa a sessão", async () => {
    const { company, mentor, aluno, mentorId } = await setup({ cancelHours: 1 });
    await M.setAvailability(mentor, ALL_WEEK);
    await freeCredits(mentor, aluno, 1);
    const slots = await M.availableSlots(mentorId);
    const id = await B.bookSession(aluno, { mentorId, startsAt: slots[10].start.toISOString(), topic: "Tema" });
    const { ctx: intruso } = await makeUser({ companyId: company.id });
    await expect(B.rescheduleBooking(intruso, id, slots[12].start)).rejects.toThrow(/não encontrada/);
    await expect(B.rescheduleBooking(aluno, id, new Date(slots[12].start.getTime() + 60_000))).rejects.toThrow(/disponível/);
    await B.rescheduleBooking(aluno, id, slots[12].start);
    expect((await db.mentorshipBooking.findUniqueOrThrow({ where: { id } })).startsAt.getTime()).toBe(slots[12].start.getTime());
  });

  it("registro do mentor, avaliação única e só depois de realizada", async () => {
    const { company, mentor, aluno, mentorId } = await setup();
    const start = new Date(Date.now() - 2 * 3600_000);
    const credit = await db.mentorshipCredit.create({ data: { companyId: company.id, userId: aluno.userId, mentorId, total: 1, used: 1 } });
    const b = await db.mentorshipBooking.create({ data: { companyId: company.id, mentorId, studentId: aluno.userId, creditId: credit.id, topic: "Revisão", startsAt: start, endsAt: new Date(start.getTime() + 3600_000) } });
    await expect(B.rateBooking(aluno, b.id, { rating: "5" })).rejects.toThrow(/realizadas/);
    await expect(B.finishBooking(aluno, b.id, { status: "COMPLETED" })).rejects.toThrow(/mentor/);
    await B.finishBooking(mentor, b.id, { status: "COMPLETED", mentorNotes: "Estudar NR-23." });
    await B.rateBooking(aluno, b.id, { rating: "5", review: "Excelente" });
    await expect(B.rateBooking(aluno, b.id, { rating: "4" })).rejects.toThrow(/já avaliou/);
    const view = await M.getMentor(aluno, mentorId);
    expect(view.ratingAvg).toBe(5);
    expect(view.sessionsDone).toBe(1);
    expect(view.reviews[0].student).not.toContain(" "); // só o primeiro nome
    await B.addGoal(mentor, { studentId: aluno.userId, title: "Concluir NR-23" });
    const { user: estranho } = await makeUser({ companyId: company.id });
    await expect(B.addGoal(mentor, { studentId: estranho.id, title: "Meta indevida" })).rejects.toThrow(/mentorados/);
    const goals = await B.myGoals(aluno);
    await B.toggleGoal(aluno, goals[0].id);
    expect((await B.myGoals(aluno))[0].done).toBe(true);
  });

  it("lembrete 24 h antes é enviado uma única vez", async () => {
    const { mentor, aluno, mentorId } = await setup();
    await M.setAvailability(mentor, ALL_WEEK);
    await freeCredits(mentor, aluno, 1);
    const near = (await M.availableSlots(mentorId))[0];
    const id = await B.bookSession(aluno, { mentorId, startsAt: near.start.toISOString(), topic: "Tema" });
    await B.sendBookingReminders();
    expect((await db.mentorshipBooking.findUniqueOrThrow({ where: { id } })).reminderSentAt).not.toBeNull();
    testOutbox.length = 0;
    await B.sendBookingReminders();
    expect(testOutbox.filter((m) => m.subject.startsWith("Lembrete") && m.text.includes("Tema"))).toHaveLength(0);
  });
});

describe("venda de pacotes", () => {
  it("pacote pago: carrinho → pagamento aprovado → créditos; reembolso revoga e cancela sessões futuras", async () => {
    const { admin, mentor, aluno, mentorId } = await setup();
    await M.setAvailability(mentor, ALL_WEEK);
    const pkg = await M.savePackage(mentor, null, { title: "Pacote 4 sessões", sessions: "4", price: "400,00", validityDays: "90" });
    await commerce.addToCart(aluno, { packageId: pkg });
    const view = await commerce.cartView(aluno, null);
    expect(view.total).toBe(40000);
    expect(view.lines[0].kind).toBe("package");
    const { orderId } = await commerce.checkout(aluno, null, "http://teste.local");
    expect(await B.myCredits(aluno, mentorId)).toHaveLength(0);
    expect((await simWebhook(orderId, 40000)).status).toBe(200);
    const credits = await B.myCredits(aluno, mentorId);
    expect(credits[0].remaining).toBe(4);
    expect(credits[0].expiresAt).not.toBeNull();
    const slot = (await M.availableSlots(mentorId))[4];
    const id = await B.bookSession(aluno, { mentorId, startsAt: slot.start.toISOString(), topic: "Tema" });
    await commerce.refundOrder(admin, orderId);
    expect(await B.myCredits(aluno, mentorId)).toHaveLength(0);
    expect((await db.mentorshipBooking.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
  });

  it("pacote pausado não pode ser comprado nem resgatado", async () => {
    const { mentor, aluno } = await setup();
    const pkg = await M.savePackage(mentor, null, { title: "Sessão grátis", sessions: "1", price: "0" });
    await M.setPackageActive(mentor, pkg, false);
    await expect(B.claimFreePackage(aluno, pkg)).rejects.toThrow(/indisponível/);
  });
});

describe("mentoria em grupo", () => {
  async function group(mentor: AuthContext, capacity = 2, price = "0") {
    const id = await G.saveGroup(mentor, null, { title: "Preparação para brigadista", capacity: String(capacity), price, minAttendancePercent: "75", meetingUrl: "https://zoom.us/j/123" });
    await expect(G.setGroupStatus(mentor, id, "OPEN")).rejects.toThrow(/encontro/);
    await G.addGroupSession(mentor, id, { title: "Encontro 1", startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), minutes: "60" });
    await G.setGroupStatus(mentor, id, "OPEN");
    return id;
  }

  it("vagas limitadas, mural restrito a participantes e comunicado só do mentor", async () => {
    const { company, mentor, aluno } = await setup();
    const id = await group(mentor, 2);
    const { ctx: b } = await makeUser({ companyId: company.id });
    const { ctx: c } = await makeUser({ companyId: company.id });
    // fora do grupo: não vê link nem publica
    const before = await G.getGroup(c, id);
    expect(before.sessions[0].meetingUrl).toBeNull();
    await expect(G.postToGroup(c, id, { body: "Olá" })).rejects.toThrow(/participantes/);
    await G.joinFreeGroup(aluno, id);
    await G.joinFreeGroup(b, id);
    await expect(G.joinFreeGroup(c, id)).rejects.toThrow(/esgotadas/);
    const inside = await G.getGroup(aluno, id);
    expect(inside.sessions[0].meetingUrl).toBe("https://zoom.us/j/123");
    expect(inside.members).toHaveLength(0); // lista de participantes só para o mentor
    const q = await G.postToGroup(aluno, id, { body: "Dúvida sobre NR-23", kind: "QUESTION" });
    await expect(G.postToGroup(aluno, id, { body: "Atenção todos", kind: "ANNOUNCEMENT" })).rejects.toThrow(/mentor/);
    await G.postToGroup(mentor, id, { body: "Resposta", parentId: q.id });
    testOutbox.length = 0;
    await G.postToGroup(mentor, id, { body: "Encontro confirmado", kind: "ANNOUNCEMENT" });
    expect(testOutbox.filter((m) => m.subject.startsWith("Comunicado"))).toHaveLength(2);
    await expect(G.deletePost(b, q.id)).rejects.toThrow(/próprias/);
    const view = await G.getGroup(mentor, id);
    expect(view.members).toHaveLength(2);
    expect(view.posts.find((p) => p.id === q.id)?.replies).toHaveLength(1);
  });

  it("presença do encontro e frequência do participante", async () => {
    const { company, mentor, aluno } = await setup();
    const id = await group(mentor, 5);
    const { ctx: b } = await makeUser({ companyId: company.id });
    await G.joinFreeGroup(aluno, id);
    await G.joinFreeGroup(b, id);
    const future = await db.groupSession.findFirstOrThrow({ where: { groupId: id } });
    await expect(G.markAttendance(mentor, future.id, [aluno.userId])).rejects.toThrow(/depois do início/);
    const past = await db.groupSession.create({ data: { groupId: id, title: "Encontro 0", startsAt: new Date(Date.now() - 7200_000), endsAt: new Date(Date.now() - 3600_000) } });
    await expect(G.markAttendance(aluno, past.id, [aluno.userId])).rejects.toThrow(/mentor/);
    await G.markAttendance(mentor, past.id, [aluno.userId]);
    expect((await G.getGroup(aluno, id)).myAttendance).toBe(100);
    expect((await G.getGroup(b, id)).myAttendance).toBe(0);
  });

  it("grupo pago entra pelo pagamento e sai pelo reembolso", async () => {
    const { admin, mentor, aluno } = await setup();
    const id = await group(mentor, 10, "150,00");
    await expect(G.joinFreeGroup(aluno, id)).rejects.toThrow(/pago/);
    await commerce.addToCart(aluno, { groupId: id });
    const { orderId } = await commerce.checkout(aluno, null, "http://teste.local");
    await simWebhook(orderId, 15000);
    expect((await G.getGroup(aluno, id)).isMember).toBe(true);
    await commerce.refundOrder(admin, orderId);
    expect((await G.getGroup(aluno, id)).isMember).toBe(false);
  });

  it("horário de encontro do grupo some da agenda individual", async () => {
    const { mentor, mentorId } = await setup();
    await M.setAvailability(mentor, ALL_WEEK);
    const id = await group(mentor, 5);
    const s = await db.groupSession.findFirstOrThrow({ where: { groupId: id } });
    const slots = await M.availableSlots(mentorId, 5);
    expect(slots.some((x) => x.start < s.endsAt && s.startsAt < x.end)).toBe(false);
  });
});

describe("convite de calendário", () => {
  it("gera iCalendar válido com escape e linhas dobradas", () => {
    const ics = icsEvent({ uid: "abc", start: new Date("2026-12-10T12:00:00Z"), end: new Date("2026-12-10T13:00:00Z"), title: "Mentoria; revisão, NR-23", description: "Linha 1\nLinha 2 ".repeat(10), location: "https://meet.google.com/x" });
    expect(ics).toContain("DTSTART:20261210T120000Z");
    expect(ics).toContain("SUMMARY:Mentoria\\; revisão\\, NR-23");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(icsEvent({ uid: "a", start: new Date(), end: new Date(), title: "x", cancelled: true })).toContain("METHOD:CANCEL");
  });
});
