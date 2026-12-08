import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as C from "@/server/community";
import { makeCompany, makeUser, uid } from "./helpers";

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: prof, user: profUser } = await makeUser({ companyId: company.id, roleKey: "teacher" });
  const { ctx: aluno, user: alunoUser } = await makeUser({ companyId: company.id });
  const { ctx: outro } = await makeUser({ companyId: company.id });
  const course = (await courses.createCourse(prof, { title: `NR-35 ${uid()}`, code: `N-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE" }))!;
  await db.enrollment.create({ data: { companyId: company.id, userId: alunoUser.id, courseId: course.id } });
  return { company, admin, prof, profUser, aluno, outro, course };
}

describe("comunidade", () => {
  it("aluno publica, comenta e curte no espaço Geral", async () => {
    const { aluno, outro } = await setup();
    const post = await C.createPost(aluno, { body: "Alguém tem dica para a prova de NR-35?", kind: "QUESTION" });
    await C.createPost(outro, { body: "Revise a parte de ancoragem.", parentId: post.id });
    expect(await C.toggleLike(outro, post.id)).toBe(true);
    const feed = await C.getFeed(aluno, null);
    expect(feed.posts).toHaveLength(1);
    expect(feed.posts[0].kind).toBe("QUESTION");
    expect(feed.posts[0].likeCount).toBe(1);
    expect(feed.posts[0].likedByMe).toBe(false);
    expect(feed.posts[0].replies).toHaveLength(1);
    expect(await C.toggleLike(outro, post.id)).toBe(false);
  });

  it("espaço do curso só para matriculados e equipe", async () => {
    const { aluno, outro, prof, admin, course } = await setup();
    await C.createPost(aluno, { body: "Turma, bora estudar juntos?", courseId: course.id });
    await expect(C.getFeed(outro, course.id)).rejects.toThrow(/só para os alunos/);
    await expect(C.createPost(outro, { body: "Posso entrar?", courseId: course.id })).rejects.toThrow();
    expect((await C.getFeed(prof, course.id)).moderator).toBe(true);
    expect((await C.getFeed(admin, course.id)).posts).toHaveLength(1);
    const spacesAluno = await C.listSpaces(aluno);
    expect(spacesAluno.map((s) => s.courseId)).toEqual([null, course.id]);
    expect((await C.listSpaces(outro)).map((s) => s.courseId)).toEqual([null]);
  });

  it("comentário fica no espaço da publicação, mesmo que outro espaço seja informado", async () => {
    const { aluno, course } = await setup();
    const post = await C.createPost(aluno, { body: "Pergunta do curso", courseId: course.id });
    const reply = await C.createPost(aluno, { body: "Complemento", parentId: post.id });
    expect(reply.courseId).toBe(course.id);
  });

  it("não acessa a comunidade de outra empresa", async () => {
    const a = await setup();
    const b = await setup();
    const post = await C.createPost(a.aluno, { body: "Só da empresa A" });
    await expect(C.toggleLike(b.aluno, post.id)).rejects.toThrow(/não encontrada/);
    await expect(C.createPost(b.aluno, { body: "Intruso", parentId: post.id })).rejects.toThrow();
    await expect(C.getFeed(b.aluno, a.course.id)).rejects.toThrow(/não encontrado/);
    expect((await C.getFeed(b.aluno, null)).posts).toHaveLength(0);
  });

  it("só a equipe publica comunicados, fixa e oculta; aluno não vê o que foi ocultado", async () => {
    const { aluno, outro, admin } = await setup();
    await expect(C.createPost(aluno, { body: "Comunicado falso", kind: "ANNOUNCEMENT" })).rejects.toThrow(/equipe/);
    const aviso = await C.createPost(admin, { body: "Aula ao vivo na sexta às 19h.", kind: "ANNOUNCEMENT" });
    expect(aviso.pinned).toBe(true);
    const ruim = await C.createPost(outro, { body: "Mensagem fora das regras" });
    await expect(C.moderatePost(aluno, ruim.id, "hide")).rejects.toThrow(/equipe/);
    await C.moderatePost(admin, ruim.id, "hide");
    const feedAluno = await C.getFeed(aluno, null);
    expect(feedAluno.posts.map((p) => p.id)).toEqual([aviso.id]);
    expect((await C.getFeed(admin, null)).posts).toHaveLength(2);
    await expect(C.toggleLike(aluno, ruim.id)).rejects.toThrow(/não encontrada/);
    const log = await db.auditLog.findFirst({ where: { action: "community.post_hidden", entityId: ruim.id } });
    expect(log).not.toBeNull();
  });

  it("autor exclui a própria publicação; outro aluno não", async () => {
    const { aluno, outro, admin } = await setup();
    const p = await C.createPost(aluno, { body: "Vou apagar depois" });
    await expect(C.deletePost(outro, p.id)).rejects.toThrow(/próprias/);
    await C.deletePost(aluno, p.id);
    const q = await C.createPost(aluno, { body: "A moderação apaga esta" });
    await C.deletePost(admin, q.id);
    expect(await db.communityPost.count({ where: { id: { in: [p.id, q.id] } } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "community.post_deleted", entityId: q.id } })).toBe(1);
  });

  it("comunidade desligada: aluno não entra, moderação vê e religa", async () => {
    const { aluno, admin } = await setup();
    await expect(C.setCommunityEnabled(aluno, false)).rejects.toThrow();
    await C.setCommunityEnabled(admin, false);
    await expect(C.getFeed(aluno, null)).rejects.toThrow(/desligada/);
    expect((await C.getFeed(admin, null)).enabled).toBe(false);
    await expect(C.createPost(admin, { body: "Teste desligada" })).rejects.toThrow(/desligada/);
    await C.setCommunityEnabled(admin, true);
    expect((await C.getFeed(aluno, null)).enabled).toBe(true);
  });

  it("limita publicações em sequência", async () => {
    const { aluno } = await setup();
    for (let i = 0; i < 15; i++) await C.createPost(aluno, { body: `Mensagem ${i}` });
    await expect(C.createPost(aluno, { body: "Mais uma" })).rejects.toThrow(/Muitas tentativas/);
  });

  it("mural mostra os comentários mais recentes e a publicação aberta mostra todos", async () => {
    const { aluno, company } = await setup();
    const post = await C.createPost(aluno, { body: "Conversa longa" });
    const base = Date.now() - 3_600_000;
    await db.communityPost.createMany({ data: Array.from({ length: C.REPLIES_PREVIEW + 5 }, (_, i) => ({ companyId: company.id, authorId: aluno.userId, parentId: post.id, body: `Comentário ${i}`, createdAt: new Date(base + i * 1000) })) });
    const feed = await C.getFeed(aluno, null);
    expect(feed.posts[0].replyCount).toBe(C.REPLIES_PREVIEW + 5);
    expect(feed.posts[0].replies).toHaveLength(C.REPLIES_PREVIEW);
    expect(feed.posts[0].replies.at(-1)?.body).toBe(`Comentário ${C.REPLIES_PREVIEW + 4}`);
    const aberta = await C.getFeed(aluno, null, 1, { postId: post.id });
    expect(aberta.posts[0].replies).toHaveLength(C.REPLIES_PREVIEW + 5);
    expect(aberta.posts[0].replies[0].body).toBe("Comentário 0");
  });

  it("cargos de sistema que moderam têm a permissão", async () => {
    const roles = await db.role.findMany({ where: { companyId: null, key: { in: ["company_admin", "education_director", "pedagogical_coordinator", "student"] } } });
    const has = Object.fromEntries(roles.map((r) => [r.key, r.permissions.includes("community.moderate")]));
    expect(has).toEqual({ company_admin: true, education_director: true, pedagogical_coordinator: true, student: false });
  });
});
