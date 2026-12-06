import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "../auth-card";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const login = next && next.startsWith("/") && !next.startsWith("//") ? `/entrar?next=${encodeURIComponent(next)}` : "/entrar";
  return (
    <AuthCard title="Criar conta" subtitle="Pedimos apenas o essencial. Outros dados só serão solicitados quando um curso exigir.">
      <SignupForm />
      <p className="mt-6 text-center text-sm text-muted">Já tem conta? <Link href={login} className="font-semibold text-brand hover:underline">Entrar</Link></p>
    </AuthCard>
  );
}
