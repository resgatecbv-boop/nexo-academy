import { promises as fs } from "node:fs";
import path from "node:path";

export type Check = { area: string; item: string; level: "ok" | "aviso" | "erro"; message: string };

const env = (k: string) => (process.env[k] ?? "").trim();

/**
 * Conferência da configuração para produção. Não mostra valores de segredos, só se existem e
 * se fazem sentido. "erro" impede considerar a instalação pronta; "aviso" pede decisão consciente.
 */
export async function checkConfig(opts: { db?: () => Promise<void> } = {}): Promise<Check[]> {
  const out: Check[] = [];
  const add = (area: string, item: string, level: Check["level"], message: string) => out.push({ area, item, level, message });
  const prod = process.env.NODE_ENV === "production";

  if (env("DEMO_MODE") === "true") add("Execução", "DEMO_MODE", "erro", "Ambiente de demonstração ligado: pagamentos simulados são aceitos. Desligue (DEMO_MODE vazio) numa instalação real.");
  add("Execução", "NODE_ENV", prod ? "ok" : "aviso", prod ? "Modo produção." : "Modo desenvolvimento: simuladores permitidos e cookies sem a marca Secure.");

  // Banco
  if (!env("DATABASE_URL")) add("Banco de dados", "DATABASE_URL", "erro", "Não configurado.");
  else if (opts.db) {
    try { await opts.db(); add("Banco de dados", "Conexão", "ok", "Banco respondeu."); }
    catch { add("Banco de dados", "Conexão", "erro", "Não foi possível conectar ao banco."); }
  }

  // Endereço e criptografia
  const appUrl = env("APP_URL");
  if (!appUrl) add("Endereço", "APP_URL", "erro", "Não configurado: links de e-mail e webhooks ficam errados.");
  else if (!appUrl.startsWith("https://")) add("Endereço", "APP_URL", prod ? "erro" : "aviso", "Use HTTPS em produção.");
  else add("Endereço", "APP_URL", "ok", "HTTPS.");
  const key = env("APP_ENCRYPTION_KEY");
  let keyOk = false;
  try { keyOk = Buffer.from(key, "base64").length === 32; } catch { keyOk = false; }
  add("Segurança", "APP_ENCRYPTION_KEY", keyOk ? "ok" : "erro", keyOk ? "Chave de 32 bytes presente." : "Ausente ou inválida (32 bytes em base64). Sem ela, MFA e documentos de parceiros não podem ser protegidos.");
  const hops = env("TRUSTED_PROXY_HOPS") || "1";
  add("Segurança", "TRUSTED_PROXY_HOPS", /^[1-9][0-9]*$/.test(hops) && Number(hops)<=10 ? "aviso" : "erro", "Confirme a cadeia real de proxies e a sanitização dos cabeçalhos de IP na hospedagem.");
  add("Segurança", "REQUIRE_EMAIL_VERIFICATION", env("REQUIRE_EMAIL_VERIFICATION") === "false" ? (prod && env("DEMO_MODE") !== "true" ? "erro" : "aviso") : "ok", env("REQUIRE_EMAIL_VERIFICATION") === "false" ? "Contas entram sem confirmar o e-mail." : "Confirmação de e-mail exigida.");
  if (env("SEED_OWNER_PASSWORD")) add("Segurança", "SEED_OWNER_PASSWORD", prod && env("DEMO_MODE") !== "true" ? "erro" : "aviso", "Remova a senha inicial das variáveis depois do primeiro acesso.");

  // E-mail
  if (!env("SMTP_HOST")) add("E-mail", "SMTP", prod ? "erro" : "aviso", "Sem SMTP: convites, recuperação de senha e avisos não são enviados (só aparecem no log).");
  else add("E-mail", "SMTP", /exemplo\.com/.test(env("SMTP_FROM")) ? "aviso" : "ok", /exemplo\.com/.test(env("SMTP_FROM")) ? "Remetente ainda é de exemplo (SMTP_FROM)." : "Configurado.");

  // Notificações no celular
  if (!env("VAPID_PUBLIC_KEY") || !env("VAPID_PRIVATE_KEY")) add("Notificações", "VAPID", "aviso", "Sem chaves: os avisos aparecem só no sininho, não chegam no celular. Gere com npm run push:chaves.");
  else add("Notificações", "VAPID", "ok", "Notificações no celular ligadas.");

  // Pagamentos
  const pay = env("PAYMENT_PROVIDER");
  if (!pay) add("Pagamentos", "PAYMENT_PROVIDER", "aviso", "Sem provedor: o checkout fica indisponível.");
  else if (pay === "simulador") add("Pagamentos", "PAYMENT_PROVIDER", prod ? "erro" : "aviso", "Simulador: só para desenvolvimento, não cobra nada.");
  else if (pay === "mercadopago") {
    const miss = ["MP_ACCESS_TOKEN", "MP_WEBHOOK_SECRET"].filter((k) => !env(k));
    if (miss.length) add("Pagamentos", "Mercado Pago", "erro", `Faltam: ${miss.join(", ")}.`);
    else if (env("PAYMENT_ENV") !== "production") add("Pagamentos", "Mercado Pago", "aviso", "Em ambiente de testes (PAYMENT_ENV=sandbox): nenhuma cobrança real.");
    else add("Pagamentos", "Mercado Pago", "ok", "Credenciais de produção configuradas. Confirme a homologação dos fluxos antes de vender.");
  } else add("Pagamentos", "PAYMENT_PROVIDER", "erro", `Provedor desconhecido: ${pay}.`);
  const payout = env("PAYOUT_PROVIDER");
  if (payout === "simulador") add("Pagamentos", "PAYOUT_PROVIDER", prod ? "erro" : "aviso", "Simulador de repasses: só para desenvolvimento.");
  else add("Pagamentos", "PAYOUT_PROVIDER", "aviso", "Repasses registrados manualmente pela financeira (sem split automático).");

  // IA
  const ai = env("AI_PROVIDER");
  if (!ai) add("Inteligência artificial", "AI_PROVIDER", "aviso", "Sem provedor: recursos de IA indisponíveis.");
  else if (ai === "teste") add("Inteligência artificial", "AI_PROVIDER", prod ? "erro" : "aviso", "Provedor de teste: só para desenvolvimento.");
  else if (ai === "openai") add("Inteligência artificial", "OpenAI", env("OPENAI_API_KEY") ? "ok" : "erro", env("OPENAI_API_KEY") ? `Chave presente; modelo ${env("AI_MODEL") || "gpt-5.4-mini"}. Teste a API antes de liberar.` : "Falta OPENAI_API_KEY.");
  else if (ai === "anthropic") add("Inteligência artificial", "Anthropic", env("ANTHROPIC_API_KEY") ? "ok" : "erro", env("ANTHROPIC_API_KEY") ? `Chave presente; modelo ${env("AI_MODEL") || "padrão"}.` : "Falta ANTHROPIC_API_KEY.");

  // Domínios
  const base = env("PLATFORM_BASE_DOMAIN");
  if (!base) add("Domínios", "PLATFORM_BASE_DOMAIN", "aviso", "Subdomínios das empresas desativados.");
  else if (base === "localhost" || base.endsWith(".localhost")) add("Domínios", "PLATFORM_BASE_DOMAIN", prod ? "erro" : "ok", prod ? "localhost não serve em produção." : "Subdomínios locais (*.localhost) para desenvolvimento.");
  else add("Domínios", "PLATFORM_BASE_DOMAIN", "ok", `*.${base} (exige DNS curinga e certificado curinga na hospedagem).`);

  // Armazenamento e backup
  const dir = path.resolve(env("STORAGE_DIR") || "./storage");
  try {
    await fs.mkdir(dir, { recursive: true });
    const probe = path.join(dir, `.probe-${process.pid}`);
    await fs.writeFile(probe, "ok"); await fs.unlink(probe);
    add("Arquivos", "STORAGE_DIR", "aviso", "Gravável. Disco local: use volume persistente incluído no backup.");
  } catch { add("Arquivos", "STORAGE_DIR", "erro", "Pasta de arquivos sem permissão de escrita."); }
  const bdir = env("BACKUP_DIR");
  if (!bdir) add("Backup", "BACKUP_DIR", prod ? "erro" : "aviso", "Pasta de backups não configurada (scripts/backup.sh).");
  else {
    try {
      const entries = await fs.readdir(bdir, { withFileTypes: true });
      const dates: number[] = [];
      for (const entry of entries) {
        try {
          if (entry.isFile() && entry.name.startsWith("nexo-") && entry.name.endsWith(".tar.gz")) {
            const stat = await fs.stat(path.join(bdir, entry.name));
            if (stat.size > 0) dates.push(stat.mtimeMs);
          }
          if (entry.isDirectory() && entry.name.startsWith("auto-")) {
            const dump = await fs.stat(path.join(bdir, entry.name, "nexo.dump"));
            const storage = await fs.stat(path.join(bdir, entry.name, "storage"));
            if (dump.isFile() && dump.size > 0 && storage.isDirectory()) dates.push(dump.mtimeMs);
          }
        } catch { /* Ignora backups incompletos. */ }
      }
      const newest = Math.max(0, ...dates);
      const hours = newest ? (Date.now() - newest) / 3600_000 : Infinity;
      add("Backup", "Último backup", hours <= 26 ? "ok" : "erro", newest ? `Há ${Math.round(hours)} hora(s).` : "Nenhum backup encontrado.");
    } catch { add("Backup", "BACKUP_DIR", "erro", "Pasta de backups inacessível."); }
  }
  return out;
}
