"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { clearSessionCookie, getAuth, requestMeta, requireAuth, setSessionCookie } from "@/lib/auth/current";
import * as auth from "@/server/auth";
import { resolvePublicCompany } from "@/server/tenant";
import { formToObject } from "@/server/validation";
import { mfaQrDataUrl } from "@/lib/auth/mfa";

function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/painel";
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let dest = safeNext(fd.get("next"));
  try {
    const r = await auth.login(formToObject(fd), await requestMeta());
    if (r.status === "unverified") {
      return { error: "Confirme seu e-mail antes de entrar. Enviamos um novo link se o anterior expirou." , fieldErrors: { unverified: ["1"] } };
    }
    await setSessionCookie(r.token);
    if (r.mfaRequired) dest = `/verificar-mfa?next=${encodeURIComponent(dest)}`;
  } catch (e) {
    return toActionState(e);
  }
  redirect(dest);
}

export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const company = await resolvePublicCompany((await headers()).get("host"));
    if (!company) return { error: "Nenhuma empresa ativa configurada. Rode o seed." };
    const r = await auth.signup(formToObject(fd), company.id, await requestMeta());
    if (!r.needsVerification) {
      return { ok: true, message: "Conta criada! Você já pode entrar." };
    }
    return { ok: true, message: "Quase lá! Enviamos um link de confirmação para o seu e-mail." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function resendVerificationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await auth.resendVerification(fd.get("email"), await requestMeta());
    return { ok: true, message: "Se houver um cadastro pendente com este e-mail, enviamos um novo link." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function forgotPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await auth.requestPasswordReset(fd.get("email"), await requestMeta());
    return { ok: true, message: "Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function resetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    if (fd.get("password") !== fd.get("confirm")) return { error: "As senhas não conferem.", fieldErrors: { confirm: ["As senhas não conferem."] } };
    await auth.resetPassword(fd.get("token"), fd.get("password"), await requestMeta());
  } catch (e) {
    return toActionState(e);
  }
  redirect("/entrar?senha=ok");
}

export async function mfaLoginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await getAuth();
  if (!ctx) redirect("/entrar");
  try {
    await auth.completeMfaLogin(ctx, fd.get("code"));
  } catch (e) {
    return toActionState(e);
  }
  redirect(safeNext(fd.get("next")));
}

export async function logoutAction() {
  const ctx = await getAuth();
  if (ctx) await auth.logout(ctx);
  await clearSessionCookie();
  redirect("/entrar");
}

export async function switchCompanyAction(fd: FormData) {
  const ctx = await requireAuth();
  await auth.switchCompany(ctx, String(fd.get("companyId") ?? ""));
  revalidatePath("/painel", "layout");
  redirect("/painel");
}

// ----- conta: senha, MFA, sessões

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    if (fd.get("password") !== fd.get("confirm")) return { error: "As senhas não conferem." };
    await auth.changePassword(ctx, fd.get("current"), fd.get("password"));
    return { ok: true, message: "Senha alterada. As outras sessões foram encerradas." };
  } catch (e) {
    return toActionState(e);
  }
}

const MFA_SETUP_COOKIE = "nexo_mfa_setup";

export async function startMfaAction(): Promise<{ qr: string; secret: string }> {
  const ctx = await requireAuth();
  const { secret, secretEnc } = auth.startMfaSetup();
  (await cookies()).set(MFA_SETUP_COOKIE, secretEnc, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 600 });
  return { qr: await mfaQrDataUrl(ctx.email, secret), secret };
}

type MfaState = (NonNullable<ActionState> & { codes?: string[] }) | undefined;

export async function confirmMfaAction(_: MfaState, fd: FormData): Promise<MfaState> {
  try {
    const ctx = await requireAuth();
    const jar = await cookies();
    const enc = jar.get(MFA_SETUP_COOKIE)?.value;
    if (!enc) return { error: "A configuração expirou. Clique em ativar novamente." };
    const codes = await auth.confirmMfaSetup(ctx, enc, String(fd.get("code") ?? ""));
    jar.delete(MFA_SETUP_COOKIE);
    revalidatePath("/conta");
    return { ok: true, message: "Verificação em duas etapas ativada.", codes };
  } catch (e) {
    return toActionState(e);
  }
}

export async function disableMfaAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await auth.disableMfa(ctx, fd.get("password"));
    revalidatePath("/conta");
    return { ok: true, message: "Verificação em duas etapas desativada." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function revokeSessionAction(fd: FormData) {
  const ctx = await requireAuth();
  await auth.revokeMySession(ctx, String(fd.get("sessionId") ?? ""));
  revalidatePath("/conta");
}

