/**
 * Worker de tarefas em segundo plano: fila de mídia (vídeos, PDFs e
 * apresentações), expiração de pedidos pendentes, aviso de certificados vencendo
 * e atualização da base de conhecimento da IA.
 * Uso: npm run worker (deixe rodando ao lado do servidor em produção).
 */
import { processPendingAssets } from "../src/server/media";
import { expireOrders } from "../src/server/commerce";
import { notifyExpiring } from "../src/server/certificates";
import { reindexStaleCourses } from "../src/server/ai/knowledge";

let lastExpire = 0;
let lastCertCheck = 0;
let lastKb = 0;

async function loop() {
  for (;;) {
    try {
      if (Date.now() - lastExpire > 10 * 60_000) {
        const n = await expireOrders();
        if (n) console.log(`[worker] ${n} pedido(s) pendente(s) expirado(s).`);
        lastExpire = Date.now();
      }
      if (Date.now() - lastCertCheck > 6 * 3600_000) {
        const n = await notifyExpiring();
        if (n) console.log(`[worker] ${n} aviso(s) de certificado vencendo enviados.`);
        lastCertCheck = Date.now();
      }
      if (Date.now() - lastKb > 5 * 60_000) {
        const n = await reindexStaleCourses();
        if (n) console.log(`[worker] base de conhecimento atualizada em ${n} curso(s).`);
        lastKb = Date.now();
      }
      const n = await processPendingAssets(3);
      if (n === 0) await new Promise((r) => setTimeout(r, 5000));
    } catch (e) {
      console.error("[worker]", e);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
console.log("Worker iniciado (mídia, pedidos, certificados e base de conhecimento).");
void loop();
