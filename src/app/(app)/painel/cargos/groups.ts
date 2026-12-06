import { PERMISSION_GROUPS, PERMISSIONS, PLATFORM_ONLY_PERMISSIONS, type Permission } from "@/lib/rbac/permissions";

/** Agrupa as permissões para o formulário; desabilita as que o ator não pode conceder. */
export function permissionGroups(grantable: (p: Permission) => boolean, includePlatform: boolean) {
  return PERMISSION_GROUPS.map((g) => ({
    label: g.label,
    items: (Object.keys(PERMISSIONS) as Permission[])
      .filter((code) => g.prefix.some((pre) => code.startsWith(pre)))
      .filter((code) => includePlatform || !PLATFORM_ONLY_PERMISSIONS.includes(code))
      .map((code) => ({ code, label: PERMISSIONS[code], disabled: !grantable(code) })),
  })).filter((g) => g.items.length > 0);
}
