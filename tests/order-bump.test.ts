import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as commerce from "@/server/commerce";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });

async function paidCourse(manager: AuthContext, price: string) {
  const c = await courses.createCourse(manager, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(manager, mod.id, "Aula 1");
  await content.addItem(manager, l.id, { type: "TEXT", body: "Conteúdo" });
  await courses.setCourseStatus(manager, c!.id, "PUBLISHED");
  return c!;
}

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const main = await paidCourse(admin, "200,00");
  const extra = await paidCourse(admin, "100,00");
  return { company, admin, aluno, main, extra };
}

describe("oferta extra no carrinho (order bump)", () => {
  it("valida a configuração: outro curso à venda e preço menor que o atual", async () => {
    const { admin, aluno, main, extra } = await setup();
    await expect(commerce.setCourseBump(admin, main.id, { bumpCourseId: main.id, bumpPrice: "10" })).rejects.toThrow(/outro curso/);
    await expect(commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "100,00" })).rejects.toThrow();
    await expect(commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "" })).rejects.toThrow();
    await expect(commerce.setCourseBump(aluno, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" })).rejects.toThrow();
    const other = await setup();
    await expect(commerce.setCourseBump(admin, main.id, { bumpCourseId: other.extra.id, bumpPrice: "49,90" })).rejects.toThrow(/publicado e à venda/);
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" });
    expect(await db.course.findUniqueOrThrow({ where: { id: main.id }, select: { bumpCourseId: true, bumpPriceCents: true } })).toEqual({ bumpCourseId: extra.id, bumpPriceCents: 4990 });
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: "", bumpPrice: "" });
    expect((await db.course.findUniqueOrThrow({ where: { id: main.id } })).bumpCourseId).toBeNull();
  });

  it("carrinho mostra a oferta, aceita com preço especial e o pedido cobra esse preço", async () => {
    const { admin, aluno, main, extra } = await setup();
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" });
    await commerce.addToCart(aluno, { courseId: main.id });
    let view = await commerce.cartView(aluno);
    expect(view.bumps).toMatchObject([{ parentCourseId: main.id, courseId: extra.id, priceCents: 4990, listCents: 10000 }]);

    await commerce.addToCart(aluno, { courseId: extra.id, bumpOf: main.id });
    view = await commerce.cartView(aluno);
    expect(view.bumps).toEqual([]);
    expect(view.total).toBe(20000 + 4990);
    expect(view.lines.find((l) => l.courseId === extra.id)).toMatchObject({ unitCents: 4990, listCents: 10000, title: expect.stringContaining("oferta especial") });

    const { orderId } = await commerce.checkout(aluno, null, "http://teste.local");
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    expect(order.totalCents).toBe(24990);
    expect(order.items.map((i) => i.unitCents).sort()).toEqual([20000, 4990]);
  });

  it("sem o curso principal, a oferta não vale: preço normal ou sai do carrinho", async () => {
    const { admin, aluno, main, extra } = await setup();
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" });
    // tentar o preço especial sem o curso principal no carrinho
    await expect(commerce.addToCart(aluno, { courseId: extra.id, bumpOf: main.id })).rejects.toThrow(/não está mais disponível/);

    await commerce.addToCart(aluno, { courseId: main.id });
    await commerce.addToCart(aluno, { courseId: extra.id, bumpOf: main.id });
    // a escola desliga a oferta: o item volta ao preço normal
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: "", bumpPrice: "" });
    expect((await commerce.cartView(aluno)).lines.find((l) => l.courseId === extra.id)?.unitCents).toBe(10000);
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" });

    // remover o principal leva a oferta junto
    const mainLine = (await commerce.cartView(aluno)).lines.find((l) => l.courseId === main.id)!;
    await commerce.removeFromCart(aluno, mainLine.cartItemId);
    expect(await commerce.cartCount(aluno)).toBe(0);
  });

  it("não oferece curso que a pessoa já tem", async () => {
    const { company, admin, aluno, main, extra } = await setup();
    await commerce.setCourseBump(admin, main.id, { bumpCourseId: extra.id, bumpPrice: "49,90" });
    await db.enrollment.create({ data: { companyId: company.id, userId: aluno.userId, courseId: extra.id } });
    await commerce.addToCart(aluno, { courseId: main.id });
    expect((await commerce.cartView(aluno)).bumps).toEqual([]);
  });
});
