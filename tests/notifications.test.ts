import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as learning from "@/server/learning";
import * as N from "@/server/notifications";
import { makeCompany, makeUser, uid } from "./helpers";

async function course(companyId: string, admin: Awaited<ReturnType<typeof makeUser>>["ctx"]) {
  const c = await courses.createCourse(admin, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "0" });
  return c!;
}

const keys = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };

describe("avisos e notificações no celular", () => {
  it("matrícula manual gera aviso no sininho; marcar como lido zera o contador", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const { user, ctx: aluno } = await makeUser({ companyId: company.id });
    const c = await course(company.id, admin);
    await db.course.update({ where: { id: c.id }, data: { status: "PUBLISHED" } });
    await learning.enrollByEmail(admin, c.id, user.email);
    const items = await N.myNotifications(aluno);
    expect(items[0]).toMatchObject({ kind: "enrollment", title: "Novo curso liberado", url: `/aprender/${c.id}` });
    expect(await N.unreadCount(aluno)).toBe(1);
    await N.markRead(aluno);
    expect(await N.unreadCount(aluno)).toBe(0);
    // avisos de outra empresa não aparecem
    const other = await makeCompany();
    await N.notify(db, other.id, [user.id], { title: "Outra", body: "x" });
    expect((await N.myNotifications(aluno)).map((n) => n.title)).not.toContain("Outra");
  });

  it("comunicado: só quem tem permissão envia; vai para os alunos do curso; link só interno", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const { user: a1, ctx: aluno } = await makeUser({ companyId: company.id });
    const { user: a2 } = await makeUser({ companyId: company.id });
    const c = await course(company.id, admin);
    await db.enrollment.create({ data: { companyId: company.id, userId: a1.id, courseId: c.id, source: "MANUAL" } });

    await expect(N.sendBroadcast(aluno, { title: "Olá turma", body: "Mensagem" })).rejects.toThrow();
    await expect(N.sendBroadcast(admin, { title: "Olá turma", body: "Mensagem", url: "https://golpe.com" })).rejects.toThrow(/própria plataforma/);
    await expect(N.sendBroadcast(admin, { title: "Olá turma", body: "Mensagem", url: "//golpe.com" })).rejects.toThrow(/própria plataforma/);

    const b = await N.sendBroadcast(admin, { title: "Aula ao vivo", body: "Hoje às 20h", url: "/comunidade", courseId: c.id });
    expect(b.recipients).toBe(1);
    expect(await db.notification.count({ where: { broadcastId: b.id, userId: a1.id } })).toBe(1);
    expect(await db.notification.count({ where: { broadcastId: b.id, userId: a2.id } })).toBe(0);

    const all = await N.sendBroadcast(admin, { title: "Recesso", body: "Sem aulas na sexta" });
    expect(all.recipients).toBe(3);
    const list = await N.listBroadcasts(admin);
    expect(list.map((r) => r.id)).toEqual([all.id, b.id]);
    expect(list[1].courseTitle).toBe(c.title);
  });

  it("envio aos aparelhos: entrega uma vez, apaga aparelho que não existe mais e respeita a empresa", async () => {
    const company = await makeCompany();
    const { user, ctx } = await makeUser({ companyId: company.id });
    const ok = `https://fcm.googleapis.com/fcm/send/${uid()}`;
    const gone = `https://web.push.apple.com/${uid()}`;
    await N.registerDevice(ctx, { endpoint: ok, keys });
    await N.registerDevice(ctx, { endpoint: gone, keys });
    for (const bad of ["http://fcm.googleapis.com/x", "https://10.0.0.5/x", "https://interno.local/x", "https://fcm.googleapis.com.golpe.com/x", "https://fcm.googleapis.com:8443/x"]) {
      await expect(N.registerDevice(ctx, { endpoint: bad, keys })).rejects.toThrow();
    }
    expect(await N.myDeviceCount(ctx)).toBe(2);
    expect(await N.deviceIsMine(ctx, ok)).toBe(true);
    // mesmo navegador, outra pessoa: não aparece como ativado para ela até ativar de novo (e aí passa a ser dela)
    const { ctx: outra } = await makeUser({ companyId: company.id });
    expect(await N.deviceIsMine(outra, ok)).toBe(false);
    // aparelho gravado antes com endereço não permitido é descartado no envio
    const legacy = await db.pushDevice.create({ data: { companyId: company.id, userId: user.id, endpoint: `https://interno.local/${uid()}`, ...keys } });

    await N.notify(db, company.id, [user.id], { title: "Compra aprovada", body: "Seu pedido foi confirmado.", url: "/pedidos" });
    const got: { endpoint: string; payload: string }[] = [];
    const sender = async (d: { endpoint: string }, payload: string) => {
      if (d.endpoint === gone) throw Object.assign(new Error("gone"), { statusCode: 410 });
      got.push({ endpoint: d.endpoint, payload });
    };
    await N.deliverPush(5000, sender);
    const mine = got.filter((g) => g.endpoint === ok);
    expect(mine).toHaveLength(1);
    expect(JSON.parse(mine[0].payload)).toMatchObject({ title: "Compra aprovada", url: "/pedidos" });
    expect(await db.pushDevice.count({ where: { endpoint: gone } })).toBe(0);
    expect(await db.pushDevice.count({ where: { id: legacy.id } })).toBe(0);
    expect(got.some((g) => g.endpoint === legacy.endpoint)).toBe(false);

    // não reenvia
    await N.deliverPush(5000, sender);
    expect(got.filter((g) => g.endpoint === ok)).toHaveLength(1);

    // aviso de outra empresa não vai para o aparelho registrado nesta
    const other = await makeCompany();
    await N.notify(db, other.id, [user.id], { title: "Outra", body: "x" });
    await N.deliverPush(5000, sender);
    expect(got.filter((g) => g.endpoint === ok)).toHaveLength(1);

    await N.removeDevice(ctx, ok);
    expect(await N.myDeviceCount(ctx)).toBe(0);
  });

  it("link do aviso aceita só caminhos internos", () => {
    expect(N.safePath("/aprender/abc?x=1")).toBe("/aprender/abc?x=1");
    expect(N.safePath("//evil.com")).toBeNull();
    expect(N.safePath("https://evil.com")).toBeNull();
    expect(N.safePath("/\\evil.com")).toBeNull();
    expect(N.safePath("javascript:alert(1)")).toBeNull();
  });
});
