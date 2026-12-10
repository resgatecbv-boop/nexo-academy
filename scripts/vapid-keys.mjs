// Gera o par de chaves das notificações no celular (Web Push). Rode uma vez e guarde no .env.producao.
import { generateVAPIDKeys } from "web-push";
const k = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY="${k.publicKey}"\nVAPID_PRIVATE_KEY="${k.privateKey}"\nVAPID_SUBJECT="mailto:contato@seudominio.com.br"`);
