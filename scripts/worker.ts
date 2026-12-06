/**
 * Worker da fila de mídia: processa vídeos, PDFs e apresentações pendentes.
 * Uso: npm run worker (deixe rodando ao lado do servidor em produção).
 */
import { processPendingAssets } from "../src/server/media";

async function loop() {
  for (;;) {
    try {
      const n = await processPendingAssets(3);
      if (n === 0) await new Promise((r) => setTimeout(r, 5000));
    } catch (e) {
      console.error("[worker]", e);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}
console.log("Worker de mídia iniciado.");
void loop();
