"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import * as users from "@/server/users";
import * as roles from "@/server/roles";
import * as companies from "@/server/companies";
import * as branding from "@/server/branding";
import { formToObject } from "@/server/validation";

// ----- usuários

export async function createUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await users.createUser(ctx, formToObject(fd))).id;
  } catch (e) {
    return toActionState(e);
  }
  redirect(`/painel/usuarios/${id}?convite=1`);
}

export async function updateUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await users.updateUserProfile(ctx, String(fd.get("userId")), formToObject(fd));
    revalidatePath(`/painel/usuarios/${fd.get("userId")}`);
    return { ok: true, message: "Dados salvos." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function changeRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await users.changeUserRole(ctx, String(fd.get("userId")), String(fd.get("roleId")));
    revalidatePath(`/painel/usuarios/${fd.get("userId")}`);
    return { ok: true, message: "Cargo alterado." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function membershipStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const status = fd.get("status") === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
    await users.setMembershipStatus(ctx, String(fd.get("userId")), status);
    revalidatePath(`/painel/usuarios/${fd.get("userId")}`);
    return { ok: true, message: status === "SUSPENDED" ? "Acesso suspenso nesta empresa." : "Acesso reativado." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function globalStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const status = fd.get("status") === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
    await users.setGlobalUserStatus(ctx, String(fd.get("userId")), status);
    revalidatePath(`/painel/usuarios/${fd.get("userId")}`);
    return { ok: true, message: status === "SUSPENDED" ? "Conta bloqueada em toda a plataforma." : "Conta desbloqueada." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function platformRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const v = String(fd.get("platformRole") ?? "");
    await users.setPlatformRole(ctx, String(fd.get("userId")), v === "owner" || v === "superadmin" ? v : null);
    revalidatePath(`/painel/usuarios/${fd.get("userId")}`);
    return { ok: true, message: "Cargo de plataforma atualizado." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function removeMembershipAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await users.removeMembership(ctx, String(fd.get("userId")));
  } catch (e) {
    return toActionState(e);
  }
  redirect("/painel/usuarios");
}

export async function resendInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await users.resendInvite(ctx, String(fd.get("userId")));
    return { ok: true, message: "Convite reenviado." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function updateMyProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await users.updateMyProfile(ctx, formToObject(fd));
    await users.setMarketingConsent(ctx, fd.get("marketingEmail") === "on");
    revalidatePath("/conta");
    return { ok: true, message: "Perfil atualizado." };
  } catch (e) {
    return toActionState(e);
  }
}

// ----- cargos

function rolePayload(fd: FormData) {
  return { name: fd.get("name"), description: fd.get("description") ?? undefined, permissions: fd.getAll("permissions").map(String) };
}

export async function createRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await roles.createRole(ctx, rolePayload(fd))).id;
  } catch (e) {
    return toActionState(e);
  }
  redirect(`/painel/cargos/${id}?criado=1`);
}

export async function updateRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await roles.updateRole(ctx, String(fd.get("roleId")), rolePayload(fd));
    revalidatePath(`/painel/cargos/${fd.get("roleId")}`);
    return { ok: true, message: "Cargo salvo." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function deleteRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await roles.deleteRole(ctx, String(fd.get("roleId")));
  } catch (e) {
    return toActionState(e);
  }
  redirect("/painel/cargos");
}

// ----- empresas

export async function createCompanyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await companies.createCompany(ctx, formToObject(fd))).id;
  } catch (e) {
    return toActionState(e);
  }
  redirect(`/painel/empresas/${id}?criada=1`);
}

export async function updateCompanyAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await companies.updateCompany(ctx, String(fd.get("companyId")), formToObject(fd));
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Dados da empresa salvos." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function companyStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const status = fd.get("status") === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
    await companies.setCompanyStatus(ctx, String(fd.get("companyId")), status);
    revalidatePath("/painel", "layout");
    return { ok: true, message: status === "SUSPENDED" ? "Empresa suspensa." : "Empresa reativada." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function businessModesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await companies.setBusinessModes(ctx, String(fd.get("companyId")), fd.getAll("modes").map(String));
    revalidatePath("/painel", "layout");
    return { ok: true, message: "Modalidades atualizadas." };
  } catch (e) {
    return toActionState(e);
  }
}

// ----- identidade visual

export async function updateBrandingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await branding.updateBranding(ctx, formToObject(fd));
    revalidatePath("/", "layout");
    return { ok: true, message: "Identidade visual salva." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function uploadLogoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const f = fd.get("logo");
    await branding.uploadLogo(ctx, f instanceof File ? f : null);
    revalidatePath("/", "layout");
    return { ok: true, message: "Logotipo atualizado." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function removeLogoAction(_: ActionState): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await branding.removeLogo(ctx);
    revalidatePath("/", "layout");
    return { ok: true, message: "Logotipo removido." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function updateLearningBrandAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const { saveLearningBrand } = await import("@/server/learning-brand");
    await saveLearningBrand(ctx,{learningTitle:fd.get("learningTitle"),learningSubtitle:fd.get("learningSubtitle"),learningFeaturedCourseId:fd.get("learningFeaturedCourseId"),learningGroupByCategory:fd.get("learningGroupByCategory")==="on"});
    revalidatePath("/aprender"); revalidatePath("/aprender/catalogo"); revalidatePath("/painel/identidade-visual");
    return {ok:true,message:"Vitrine de aprendizagem salva."};
  } catch(e){return toActionState(e);}
}
