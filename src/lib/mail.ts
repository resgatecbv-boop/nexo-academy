import nodemailer, { type Transporter } from "nodemailer";

export type Mail = { to: string; subject: string; text: string; html?: string; attachments?: { filename: string; content: string; contentType: string }[] };

/** Caixa de saída em memória, usada pelos testes automatizados. */
export const testOutbox: Mail[] = [];

let transporter: Transporter | null = null;

export async function sendMail(mail: Mail): Promise<void> {
  if (process.env.NODE_ENV === "test") {
    testOutbox.push(mail);
    return;
  }
  if (!process.env.SMTP_HOST) {
    // Sem SMTP configurado: registra no log do servidor (apenas desenvolvimento).
    console.info(`\n[e-mail não enviado: SMTP_HOST vazio]\nPara: ${mail.to}\nAssunto: ${mail.subject}\n${mail.text}\n`);
    return;
  }
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  await transporter.sendMail({ from: process.env.SMTP_FROM, ...mail });
}

export function appUrl(path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}
