import { ButtonLink, Card } from "@/components/ui";

export default function NoPermission() {
  return (
    <Card className="mx-auto max-w-lg text-center">
      <h1 className="text-xl font-bold">Acesso não permitido</h1>
      <p className="mt-2 text-sm text-muted">Seu cargo nesta empresa não permite abrir esta página. Se precisar de acesso, fale com o administrador.</p>
      <ButtonLink href="/painel" className="mt-6">Voltar ao início</ButtonLink>
    </Card>
  );
}
