import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "../auth-card";
import { LoginForm } from "./login-form";
import { Alert } from "@/components/ui";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string; confirmado?: string }> }) {
  const sp = await searchParams;
  return (
    <AuthCard title="Entrar" subtitle="Acesse sua conta para continuar.">
      {sp.senha === "ok" && <div className="mb-4"><Alert tone="success">Senha definida. Entre com a nova senha.</Alert></div>}
      {sp.confirmado === "1" && <div className="mb-4"><Alert tone="success">E-mail confirmado. Agora é só entrar.</Alert></div>}
      <LoginForm next={sp.next} />
      <div className="mt-6 flex flex-col gap-2 text-center text-sm">
        <Link href="/recuperar-senha" className="text-brand hover:underline">Esqueci minha senha</Link>
        <span className="text-muted">Ainda não tem conta? <Link href={sp.next ? `/cadastro?next=${encodeURIComponent(sp.next)}` : "/cadastro"} className="font-semibold text-brand hover:underline">Cadastre-se</Link></span>
      </div>
    </AuthCard>
  );
}
