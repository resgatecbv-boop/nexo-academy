import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { Card, PageHeader } from "@/components/ui";
import { NewCompanyForm } from "./form";

export const metadata = { title: "Nova empresa" };

export default async function NewCompanyPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.companies.manage")) redirect("/sem-permissao");
  return (
    <>
      <PageHeader title="Nova empresa" description="Cria um ambiente isolado com identidade visual própria." />
      <Card className="max-w-3xl"><NewCompanyForm /></Card>
    </>
  );
}
