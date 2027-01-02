// Uso único: troca o PDF da apostila dos cursos sem mexer em aulas, matrículas, progresso ou provas.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { audit } from "../src/lib/audit";
import { storage } from "../src/lib/storage";
type Map_ = Record<string, { itemId: string; before: string; after: string }>;
const [mode, dir, mapFile] = process.argv.slice(2);
const load = (): Map_ => (existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, "utf8")) : {});
const save = (m: Map_) => writeFileSync(mapFile, JSON.stringify(m, null, 1));
async function counts() {
  const [matriculas, progAulas, progItens, tentativas, certificados] = await Promise.all([db.enrollment.count(), db.lessonProgress.count(), db.itemProgress.count(), db.examAttempt.count(), db.certificate.count()]);
  return JSON.stringify({ matriculas, progAulas, progItens, tentativas, certificados });
}
async function main() {
  const company = await db.company.findUniqueOrThrow({ where: { slug: process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate" }, select: { id: true } });
  const companyId = company.id;
  const m = load();
  if (mode === "provas") {
    const cs = await db.course.findMany({ where: { companyId }, orderBy: { code: "asc" }, include: { exams: { include: { questions: { include: { question: { include: { options: true } } } } } } } });
    let ok = 0;
    for (const c of cs) {
      const why: string[] = [];
      const f = c.exams.filter((e) => e.kind === "FINAL" && e.status === "PUBLISHED");
      if (f.length !== 1) why.push(`${f.length} prova final ativa`);
      for (const e of f) {
        const need = e.drawCount ?? e.questions.length;
        if (!need || e.questions.length < need) why.push(`sorteia ${need}, tem ${e.questions.length}`);
        const bad = e.questions.filter(({ question: q }) => { const r = q.options.filter((o) => o.correct).length; return r < 1 || (q.type !== "MULTIPLE" && r !== 1); }).length;
        if (bad) why.push(`${bad} questoes sem gabarito valido`);
      }
      if (why.length) console.log("PROVA", c.code, c.status, why.join("; ")); else ok++;
    }
    const leak = await db.mediaAsset.findMany({ where: { OR: [{ originalName: { contains: "avalia", mode: "insensitive" } }, { originalName: { contains: "gabarito", mode: "insensitive" } }] }, select: { originalName: true } });
    console.log(`cursos ${cs.length}, com prova final ativa e completa ${ok}, arquivos de gabarito no site ${leak.length}`);
    console.log(await counts());
    return;
  }
  const slugs = readdirSync(dir).filter((f) => f.endsWith(".pdf")).map((f) => f.slice(0, -4)).sort();
  if (mode === "preparar") {
    const plan: { slug: string; itemId: string; before: string }[] = [];
    for (const slug of slugs) {
      const items = await db.lessonItem.findMany({ where: { type: "PDF", title: "Apostila", lesson: { title: "Apostila do participante", course: { companyId, slug } } }, select: { id: true, assetId: true } });
      if (items.length !== 1 || !items[0].assetId) throw new Error(`${slug}: ${items.length} apostila(s) no curso. Nada foi gravado.`);
      plan.push({ slug, itemId: items[0].id, before: items[0].assetId });
    }
    let n = 0;
    for (const p of plan) {
      if (m[p.slug]) continue;
      const buf = readFileSync(path.join(dir, `${p.slug}.pdf`));
      const old = await db.mediaAsset.findUniqueOrThrow({ where: { id: p.before } });
      const a = await db.mediaAsset.create({ data: { companyId, uploadedById: old.uploadedById, kind: "PDF", originalName: `apostila-${p.slug}.pdf`, mime: "application/pdf", sizeBytes: BigInt(buf.length), expectedBytes: BigInt(buf.length), storageKey: "pending", status: "UPLOADING" } });
      const storageKey = `companies/${companyId}/assets/${a.id}/original.pdf`;
      await storage.put(storageKey, buf);
      m[p.slug] = { itemId: p.itemId, before: p.before, after: a.id }; save(m);
      await db.mediaAsset.update({ where: { id: a.id }, data: { storageKey, status: "PROCESSING" } });
      n++;
    }
    console.log(`preparadas ${n} de ${slugs.length}`);
  } else if (mode === "situacao") {
    console.log(JSON.stringify(await db.mediaAsset.groupBy({ by: ["status"], where: { id: { in: Object.values(m).map((x) => x.after) } }, _count: true, _sum: { pageCount: true } })));
  } else if (mode === "trocar" || mode === "desfazer") {
    const [from, to] = mode === "trocar" ? (["before", "after"] as const) : (["after", "before"] as const);
    const e = Object.entries(m);
    if (e.length !== slugs.length) throw new Error("mapa incompleto");
    const ready = await db.mediaAsset.count({ where: { id: { in: e.map(([, x]) => x[to]) }, status: "READY", pageCount: { gt: 0 } } });
    if (ready !== e.length) throw new Error(`prontas ${ready} de ${e.length}. Nada mudou.`);
    console.log("antes ", await counts());
    await db.$transaction(async (tx) => {
      for (const [slug, x] of e) {
        const r = await tx.lessonItem.updateMany({ where: { id: x.itemId, assetId: x[from] }, data: { assetId: x[to] } });
        if (r.count !== 1) throw new Error(`${slug}: a apostila mudou nesse meio tempo. Nada foi trocado.`);
      }
      await audit({ action: "course.updated", companyId, entityType: "course", metadata: { origem: `apostilas:${mode}`, cursos: e.length } }, tx);
    }, { timeout: 60_000 });
    console.log("depois", await counts());
    console.log(`${mode}: ${e.length} apostilas`);
  }
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error("ERRO", e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
