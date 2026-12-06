/**
 * Worker de tarefas em segundo plano: fila de mídia (vídeos, PDFs e
 * apresentações) e expiração de pedidos pendentes vencidos.
 * Uso: npm run worker (deixe rodando ao lado do servidor em produção).
 */
import { processPendingAssets } from "../src/server/media";
import { expireOrders } from "../src/server/commerce";

let lastExpire = 0;

async function loop() {
  for (;;) {
    try {
      if (Date.now() - lastExpire > 10 * 60_000) {
        const n = await expireOrders();
        if (n) console.log(`[worker] ${n} pedido(s) pendente(s) expirado(s).`);
        lastExpire = Date.now();
      }
      const n = await processPendingAssets(3);
      if (n === 0) await new Promise((r) => setTimeout(r, 5000));
    } catch (e) {
      console.error("[worker]", e);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
console.log("Worker iniciado (mídia e pedidos).");
void loop();
