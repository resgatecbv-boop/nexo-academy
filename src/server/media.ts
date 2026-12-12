import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { AssetKind } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { sniffFile, storage, storagePath, TooLargeError } from "@/lib/storage";
import { assertLimit } from "@/server/saas/limits";

const run = promisify(execFile);

const MB = 1024 * 1024;
export const KIND_RULES: Record<AssetKind, { exts: string[]; maxBytes: number; label: string }> = {
  VIDEO: { exts: ["mp4", "webm", "mov", "m4v"], maxBytes: 2048 * MB, label: "Vídeo" },
  AUDIO: { exts: ["mp3", "ogg", "wav", "m4a"], maxBytes: 200 * MB, label: "Áudio" },
  PDF: { exts: ["pdf"], maxBytes: 100 * MB, label: "PDF" },
  PRESENTATION: { exts: ["pptx", "ppt", "odp", "ppsx", "pps"], maxBytes: 200 * MB, label: "Apresentação" },
  IMAGE: { exts: ["png", "jpg", "jpeg", "webp"], maxBytes: 15 * MB, label: "Imagem" },
  DOCUMENT: { exts: ["docx", "doc", "odt", "rtf", "txt"], maxBytes: 50 * MB, label: "Documento" },
  SPREADSHEET: { exts: ["xlsx", "xls", "ods", "csv"], maxBytes: 50 * MB, label: "Planilha" },
  OTHER: { exts: [], maxBytes: 0, label: "Outro" },
};

export function kindFromName(name: string): AssetKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  for (const [k, r] of Object.entries(KIND_RULES)) if (r.exts.includes(ext)) return k as AssetKind;
  return null;
}

function canUpload(ctx: AuthContext) {
  return can(ctx, "courses.manage_all") || can(ctx, "courses.manage_own");
}

/** 1º passo do upload: registra o arquivo esperado e devolve o id para envio. */
export async function createUpload(ctx: AuthContext, input: unknown) {
  if (!canUpload(ctx)) throw forbidden();
  const d = z.object({ name: z.string().trim().min(1).max(200), size: z.number().int().positive() }).parse(input);
  const kind = kindFromName(d.name);
  if (!kind) throw invalid("Formato não aceito. Envie vídeo, áudio, PDF, PowerPoint, imagem, documento ou planilha.");
  const rule = KIND_RULES[kind];
  if (d.size > rule.maxBytes) throw invalid(`${rule.label}: o limite é ${Math.round(rule.maxBytes / MB)} MB.`);
  const ext = d.name.toLowerCase().split(".").pop()!;
  await assertLimit(ctx.companyId!, "storage", d.size);
  const asset = await db.mediaAsset.create({
    data: {
      companyId: ctx.companyId!, uploadedById: ctx.userId, kind, originalName: d.name.replace(/[\r\n"]/g, ""),
      mime: "application/octet-stream", expectedBytes: BigInt(d.size), storageKey: "pending", status: "UPLOADING",
    },
  });
  const storageKey = `companies/${ctx.companyId}/assets/${asset.id}/original.${ext}`;
  await db.mediaAsset.update({ where: { id: asset.id }, data: { storageKey } });
  return { assetId: asset.id, kind };
}

/** 2º passo: recebe o conteúdo (fluxo) e valida pelo conteúdo real do arquivo. */
export async function receiveUpload(ctx: AuthContext, assetId: string, body: ReadableStream<Uint8Array>) {
  const asset = await db.mediaAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.companyId !== ctx.companyId || asset.uploadedById !== ctx.userId) throw notFound();
  if (asset.status !== "UPLOADING") throw invalid("Este envio já foi concluído.");
  const max = Math.min(KIND_RULES[asset.kind].maxBytes, Number(asset.expectedBytes) + 1024);
  let bytes: number;
  try {
    bytes = await storage.putStream(asset.storageKey, body, max);
  } catch (e) {
    await db.mediaAsset.update({ where: { id: assetId }, data: { status: "FAILED", error: e instanceof TooLargeError ? "Arquivo maior que o informado." : "Falha no envio." } });
    throw invalid(e instanceof TooLargeError ? "Arquivo maior que o permitido." : "Falha no envio. Tente novamente.");
  }
  const head = await storage.head(asset.storageKey, 32);
  const sniff = sniffFile(head);
  const ok = matches(asset.kind, sniff?.family ?? null, head, asset.originalName);
  if (!ok) {
    await storage.remove(asset.storageKey);
    await db.mediaAsset.update({ where: { id: assetId }, data: { status: "FAILED", error: "O conteúdo do arquivo não corresponde à extensão." } });
    throw invalid("O conteúdo do arquivo não corresponde ao formato informado.");
  }
  const scan = await malwareScan(storagePath(asset.storageKey));
  if (scan === "infected") {
    await storage.remove(asset.storageKey);
    await db.mediaAsset.update({ where: { id: assetId }, data: { status: "FAILED", error: "Arquivo bloqueado pela verificação de segurança." } });
    throw invalid("O arquivo foi bloqueado pela verificação de segurança.");
  }
  const needsProcessing = ["VIDEO", "AUDIO", "PDF", "PRESENTATION"].includes(asset.kind);
  await db.mediaAsset.update({
    where: { id: assetId },
    data: { sizeBytes: BigInt(bytes), mime: mimeFor(asset.kind, sniff?.mime, asset.originalName), status: needsProcessing ? "PROCESSING" : "READY" },
  });
  await audit({ action: "media.uploaded", companyId: asset.companyId, actorUserId: ctx.userId, entityType: "media", entityId: assetId, metadata: { name: asset.originalName, bytes, kind: asset.kind }, ip: ctx.ip, userAgent: ctx.userAgent });
  return { needsProcessing };
}

function matches(kind: AssetKind, family: string | null, head: Buffer, name: string) {
  const ext = name.toLowerCase().split(".").pop();
  switch (kind) {
    case "VIDEO": return family === "mp4" || family === "webm";
    case "AUDIO": return ["mp3", "ogg", "wav", "mp4"].includes(family ?? "");
    case "PDF": return family === "pdf";
    case "PRESENTATION": return family === "zip" || family === "ole";
    case "IMAGE": return family === "image";
    case "DOCUMENT": return family === "zip" || family === "ole" || ((ext === "txt" || ext === "rtf") && !head.includes(0));
    case "SPREADSHEET": return family === "zip" || family === "ole" || (ext === "csv" && !head.includes(0));
    default: return false;
  }
}

function mimeFor(kind: AssetKind, sniffed: string | undefined, name: string) {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const map: Record<string, string> = {
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt: "application/vnd.ms-powerpoint",
    odp: "application/vnd.oasis.opendocument.presentation", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    doc: "application/msword", odt: "application/vnd.oasis.opendocument.text", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xls: "application/vnd.ms-excel", ods: "application/vnd.oasis.opendocument.spreadsheet", csv: "text/csv", txt: "text/plain", rtf: "application/rtf",
    mov: "video/mp4", m4v: "video/mp4", m4a: "audio/mp4", ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow",
  };
  if (kind === "AUDIO" && sniffed === "video/mp4") return "audio/mp4";
  return map[ext] ?? sniffed ?? "application/octet-stream";
}

/** Verificação de vírus opcional (ClamAV). Sem CLAMSCAN_PATH, a verificação não é feita e isso fica registrado. */
async function malwareScan(file: string): Promise<"clean" | "infected" | "skipped"> {
  const bin = process.env.CLAMSCAN_PATH;
  if (!bin) return "skipped";
  try { await run(bin, ["--no-summary", file], { timeout: 120_000 }); return "clean"; }
  catch (e) { return (e as { code?: number }).code === 1 ? "infected" : "skipped"; }
}

// ------------------------------------------------------------ processamento (fila)

/** Processa arquivos pendentes. Chamado após o envio e pelo worker (npm run worker). */
export async function processPendingAssets(limit = 3) {
  const pending = await db.mediaAsset.findMany({
    where: { status: "PROCESSING", attempts: { lt: 3 }, OR: [{ lockedAt: null }, { lockedAt: { lt: new Date(Date.now() - 15 * 60_000) } }] },
    orderBy: { createdAt: "asc" }, take: limit, select: { id: true },
  });
  for (const p of pending) await processAsset(p.id);
  return pending.length;
}

export async function processAsset(assetId: string) {
  // Reserva o item na fila: apenas um processo trabalha nele.
  const claimed = await db.mediaAsset.updateMany({
    where: { id: assetId, status: "PROCESSING", OR: [{ lockedAt: null }, { lockedAt: { lt: new Date(Date.now() - 15 * 60_000) } }] },
    data: { lockedAt: new Date(), attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return;
  const asset = await db.mediaAsset.findUniqueOrThrow({ where: { id: assetId } });
  try {
    if (asset.kind === "VIDEO" || asset.kind === "AUDIO") {
      const dur = await probeDuration(storagePath(asset.storageKey));
      await db.mediaAsset.update({ where: { id: assetId }, data: { durationSeconds: dur, status: "READY", lockedAt: null, error: null } });
    } else if (asset.kind === "PDF") {
      const pages = await renderPdf(asset.id, asset.companyId, storagePath(asset.storageKey));
      await db.mediaAsset.update({ where: { id: assetId }, data: { pageCount: pages, status: "READY", lockedAt: null, error: null } });
    } else if (asset.kind === "PRESENTATION") {
      const { pdfKey, notes } = await convertPresentation(asset.id, asset.companyId, storagePath(asset.storageKey));
      const pages = await renderPdf(asset.id, asset.companyId, storagePath(pdfKey));
      await db.mediaAsset.update({ where: { id: assetId }, data: { pdfKey, pageCount: pages, conversionNotes: notes, status: "READY", lockedAt: null, error: null } });
    }
  } catch (e) {
    console.error("[mídia] falha ao processar", assetId, e);
    const attempts = asset.attempts + 1;
    await db.mediaAsset.update({
      where: { id: assetId },
      data: { lockedAt: null, ...(attempts >= 3 ? { status: "FAILED", error: "Não foi possível processar o arquivo. Verifique se ele abre corretamente e envie novamente." } : {}) },
    });
  }
}

async function probeDuration(file: string): Promise<number | null> {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { timeout: 60_000 });
    const n = Math.round(Number(stdout.trim()));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}

/** Gera imagem e miniatura de cada página e extrai o texto (pesquisa e IA na Etapa 5). */
async function renderPdf(assetId: string, companyId: string, pdfFile: string): Promise<number> {
  const { stdout } = await run("pdfinfo", [pdfFile], { timeout: 60_000 });
  const pages = Number(stdout.match(/Pages:\s+(\d+)/)?.[1] ?? 0);
  if (!pages) throw new Error("PDF sem páginas.");
  if (pages > 1000) throw new Error("PDF com mais de 1000 páginas.");
  const tmp = await mkdtemp(path.join(tmpdir(), "nexo-pdf-"));
  try {
    await run("pdftoppm", ["-png", "-r", "110", "-scale-to", "1600", pdfFile, path.join(tmp, "p")], { timeout: 15 * 60_000 });
    await run("pdftoppm", ["-png", "-scale-to", "240", pdfFile, path.join(tmp, "t")], { timeout: 15 * 60_000 });
    const files = await readdir(tmp);
    const num = (f: string) => Number(f.match(/-(\d+)\.png$/)?.[1]);
    const base = `companies/${companyId}/assets/${assetId}`;
    await db.mediaPage.deleteMany({ where: { assetId } });
    for (let i = 1; i <= pages; i++) {
      const pf = files.find((f) => f.startsWith("p-") && num(f) === i), tf = files.find((f) => f.startsWith("t-") && num(f) === i);
      if (!pf || !tf) throw new Error(`Página ${i} não gerada.`);
      await storage.put(`${base}/pages/${i}.png`, await readFile(path.join(tmp, pf)));
      await storage.put(`${base}/thumbs/${i}.png`, await readFile(path.join(tmp, tf)));
      let text = "";
      try { text = (await run("pdftotext", ["-f", String(i), "-l", String(i), "-layout", pdfFile, "-"], { timeout: 60_000, maxBuffer: 20 * MB })).stdout; } catch { /* sem texto */ }
      await db.mediaPage.create({ data: { assetId, index: i, imageKey: `${base}/pages/${i}.png`, thumbKey: `${base}/thumbs/${i}.png`, text: text.replace(/\u0000/g, "").slice(0, 50_000) } });
    }
    return pages;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** Converte PowerPoint em PDF com LibreOffice e informa o que não é preservado. */
async function convertPresentation(assetId: string, companyId: string, file: string) {
  const tmp = await mkdtemp(path.join(tmpdir(), "nexo-ppt-"));
  try {
    // URL de arquivo válida também no Windows (file:///C:/...).
    const profile = pathToFileURL(path.join(tmp, "profile")).href;
    await run(process.env.SOFFICE_PATH ?? "soffice", [`-env:UserInstallation=${profile}`, "--headless", "--convert-to", "pdf", "--outdir", tmp, file], { timeout: 10 * 60_000 });
    const pdf = (await readdir(tmp)).find((f) => f.endsWith(".pdf"));
    if (!pdf) throw new Error("Conversão não gerou PDF.");
    const pdfKey = `companies/${companyId}/assets/${assetId}/converted.pdf`;
    await storage.put(pdfKey, await readFile(path.join(tmp, pdf)));
    const notes = ["A visualização mostra cada slide como imagem estática: animações e transições não são reproduzidas."];
    try {
      const { stdout } = await run("unzip", ["-Z1", file], { timeout: 60_000, maxBuffer: 10 * MB });
      const media = stdout.split("\n").filter((l) => /^ppt\/media\/.*\.(mp4|m4v|mov|wmv|avi|mp3|wav|m4a|wma)$/i.test(l));
      if (media.length) notes.push(`A apresentação contém ${media.length} vídeo(s) ou áudio(s) incorporado(s), que não tocam na visualização. Envie-os como conteúdo separado na aula.`);
      if (stdout.split("\n").some((l) => /^ppt\/fonts\//.test(l)) === false) notes.push("Fontes não incorporadas ao arquivo podem ser substituídas por fontes semelhantes.");
    } catch { /* formato .ppt antigo: sem inspeção */ }
    notes.push("O arquivo original foi preservado e pode ser liberado para download.");
    return { pdfKey, notes: notes.join(" ") };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

export async function listLibrary(ctx: AuthContext, kind?: string) {
  if (!canUpload(ctx)) throw forbidden();
  return db.mediaAsset.findMany({
    where: { companyId: ctx.companyId!, ...(kind && kind in KIND_RULES ? { kind: kind as AssetKind } : {}), ...(can(ctx, "courses.manage_all") ? {} : { uploadedById: ctx.userId }) },
    orderBy: { createdAt: "desc" }, take: 200,
    include: { uploadedBy: { select: { name: true } }, _count: { select: { items: true } } },
  });
}

export async function deleteAsset(ctx: AuthContext, assetId: string) {
  const a = await db.mediaAsset.findUnique({ where: { id: assetId }, include: { _count: { select: { items: true } } } });
  if (!a || a.companyId !== ctx.companyId) throw notFound();
  if (!can(ctx, "courses.manage_all") && a.uploadedById !== ctx.userId) throw forbidden();
  if (a._count.items) throw invalid("Este arquivo está em uso em aulas. Remova-o das aulas antes de excluir.");
  await db.mediaAsset.delete({ where: { id: assetId } });
  await storage.removeDir(`companies/${a.companyId}/assets/${a.id}`);
  await audit({ action: "media.deleted", companyId: a.companyId, actorUserId: ctx.userId, entityType: "media", entityId: assetId, metadata: { name: a.originalName } });
}
