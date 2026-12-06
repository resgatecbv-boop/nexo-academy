/* eslint-disable @next/next/no-img-element */
export const metadata = { title: "Sem conexão" };

/** Página guardada pelo service worker para quando não houver internet. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <img src="/brand/nexo-icon-192.png" alt="" width={72} height={72} className="rounded-2xl" />
      <h1 className="text-2xl font-bold">Sem conexão com a internet</h1>
      <p className="text-muted">Seus cursos, certificados e o progresso ficam guardados com segurança no servidor. Assim que a conexão voltar, é só tentar de novo.</p>
      <a href="/painel" className="rounded-xl bg-brand px-5 py-3 font-semibold text-brand-fg">Tentar novamente</a>
    </main>
  );
}
