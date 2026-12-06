import { authenticator } from "otplib";
import QRCode from "qrcode";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "@/lib/crypto";

authenticator.options = { window: 1 };

export function newMfaSecret() {
  const secret = authenticator.generateSecret();
  return { secret, secretEnc: encrypt(secret) };
}

export async function mfaQrDataUrl(email: string, secret: string, issuer = "Nexo Academy") {
  return QRCode.toDataURL(authenticator.keyuri(email, issuer, secret));
}

export function verifyTotp(secretEnc: string, code: string): boolean {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  return authenticator.check(clean, decrypt(secretEnc));
}

export function verifyTotpPlain(secret: string, code: string): boolean {
  const clean = code.replace(/\s/g, "");
  return /^\d{6}$/.test(clean) && authenticator.check(clean, secret);
}

export async function newRecoveryCodes(n = 8) {
  const codes = Array.from({ length: n }, () => {
    const s = randomBytes(5).toString("hex").toUpperCase();
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
  const hashes = await Promise.all(codes.map((c) => bcrypt.hash(c, 10)));
  return { codes, hashes };
}

/** Retorna o índice do código de recuperação usado, ou -1. */
export async function matchRecoveryCode(code: string, hashes: string[]): Promise<number> {
  const clean = code.trim().toUpperCase();
  for (let i = 0; i < hashes.length; i++) if (await bcrypt.compare(clean, hashes[i])) return i;
  return -1;
}
