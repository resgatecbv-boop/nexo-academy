/**
 * Worker de tarefas em segundo plano: fila de mídia (vídeos, PDFs e
 * apresentações), expiração de pedidos pendentes, aviso de certificados vencendo
 * atualização da base de conhecimento da IA e lembretes de mentorias (24 h antes).
 * Uso: npm run worker (deixe rodando ao lado do servidor em produção).
 */
import { processPendingAssets } from "../src/server/media";
import { expireOrders } from "../src/server/commerce";
import { notifyExpiring } from "../src/server/certificates";
import { reindexStaleCourses } from "../src/server/ai/knowledge";
import { sendBookingReminders } from "../src/server/mentorship/bookings";
import { sendGroupReminders } from "../src/server/mentorship/groups";
import { releaseCommissions } from "../src/server/marketplace/ledger";
import { sendComplianceAlerts } from "../src/server/corporate/compliance";
import { billingCycle } from "../src/server/saas/plans";
import { deliverPush } from "../src/server/notifications";
import { runAutomations } from "../src/server/automations";

let lastExpire = 0;
let lastCertCheck = 0;
let lastKb = 0;
let lastReminders = 0;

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
        const c = await sendComplianceAlerts();
        if (c) console.log(`[worker] ${c} aviso(s) da matriz de treinamentos enviados.`);
        const b = await billingCycle();
        if (b.invoices || b.renewed || b.overdue) console.log(`[worker] SaaS: ${b.invoices} fatura(s) gerada(s), ${b.renewed} renovação(ões), ${b.overdue} em atraso.`);
        lastCertCheck = Date.now();
      }
      if (Date.now() - lastKb > 5 * 60_000) {
        const n = await reindexStaleCourses();
        if (n) console.log(`[worker] base de conhecimento atualizada em ${n} curso(s).`);
        lastKb = Date.now();
      }
      if (Date.now() - lastReminders > 5 * 60_000) {
        const n = (await sendBookingReminders()) + (await sendGroupReminders());
        if (n) console.log(`[worker] ${n} lembrete(s) de mentoria enviados.`);
        const a = await runAutomations();
        if (a) console.log(`[worker] ${a} mensagem(ns) automática(s) enviada(s).`);
        const r = await releaseCommissions();
        if (r) console.log(`[worker] ${r} comissão(ões) liberada(s) para repasse.`);
        lastReminders = Date.now();
      }
      const p = await deliverPush();
      if (p) console.log(`[worker] ${p} notificação(ões) enviada(s) aos aparelhos.`);
      const n = await processPendingAssets(3);
      if (n === 0) await new Promise((r) => setTimeout(r, 5000));
    } catch (e) {
      console.error("[worker]", e);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
console.log("Worker iniciado (mídia, pedidos, certificados, base de conhecimento, mentorias, matriz corporativa, faturas SaaS, notificações e automações).");
void loop();
