import { demoMode } from "@/lib/demo";

/** Aviso fixo do ambiente de demonstração (dados fictícios, pagamentos simulados). */
export function DemoBanner() {
  if (!demoMode()) return null;
  return (
    <div role="note" className="bg-amber-400 px-4 py-1.5 text-center text-xs font-semibold text-black">
      Ambiente de demonstração: dados fictícios e pagamentos simulados. Nada é cobrado.
    </div>
  );
}
