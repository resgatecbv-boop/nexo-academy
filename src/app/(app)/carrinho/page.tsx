import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { cartView } from "@/server/commerce";
import { formatCurrency } from "@/lib/format";
import { paymentsAvailable } from "@/lib/payments";
import { removeFromCartAction } from "@/app/actions/commerce";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { CheckoutForm } from "./checkout";
import { BumpOffer } from "./bump";

export const metadata = { title: "Carrinho" };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ cupom?: string }> }) {
  const ctx = await requireAuth();
  const sp = await searchParams;
  const code = sp.cupom?.trim().slice(0, 30) || null;
  const cart = await cartView(ctx, code);
  const blocked = cart.lines.some((l) => l.problem);
  return (
    <>
      <PageHeader title="Carrinho" />
      {cart.lines.length === 0 ? (
        <EmptyState title="Seu carrinho está vazio"><Link href="/cursos" className="text-brand hover:underline">Ver cursos disponíveis</Link></EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
          <Card className="p-0">
            <ul className="divide-y divide-line">
              {cart.lines.map((l) => (
                <li key={l.cartItemId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                    <Link href={l.slug} className="font-medium hover:text-brand">{l.title}</Link>
                    {l.comboId && <p className="text-xs text-muted">Combo com {l.courseIds.length} cursos</p>}
                    {l.problem && <p className="text-sm text-red-700 dark:text-red-400">{l.problem}: remova para continuar.</p>}
                  </div>
                  <div className="ml-auto text-right sm:ml-0">
                    {l.listCents > l.unitCents && <s className="block text-xs text-muted">{formatCurrency(l.listCents)}</s>}
                    <span className="font-semibold">{formatCurrency(l.unitCents)}</span>
                  </div>
                  <form action={removeFromCartAction}><input type="hidden" name="itemId" value={l.cartItemId} /><button className="min-h-9 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 hover:text-ink">Remover</button></form>
                </li>
              ))}
            </ul>
          </Card>
          {cart.bumps.map((b) => <BumpOffer key={b.courseId} offer={b} price={formatCurrency(b.priceCents)} list={formatCurrency(b.listCents)} />)}
          </div>
          <Card className="h-fit space-y-4">
            <form className="flex gap-2" aria-label="Cupom de desconto">
              <input name="cupom" defaultValue={code ?? ""} placeholder="Cupom de desconto" aria-label="Cupom de desconto" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 uppercase" />
              <button className="min-h-11 rounded-lg border border-line px-3 text-sm font-medium hover:bg-surface-2">Aplicar</button>
            </form>
            {cart.couponError && <Alert tone="error">{cart.couponError}</Alert>}
            {cart.coupon && <Alert tone="success">Cupom {cart.coupon.code} aplicado.</Alert>}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatCurrency(cart.subtotal)}</dd></div>
              {cart.discount > 0 && <div className="flex justify-between text-emerald-700 dark:text-emerald-400"><dt>Desconto</dt><dd>− {formatCurrency(cart.discount)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-lg font-bold"><dt>Total</dt><dd>{formatCurrency(cart.total)}</dd></div>
            </dl>
            {blocked ? <Alert tone="error">Remova os itens indicados para finalizar.</Alert>
              : !paymentsAvailable() && cart.total > 0 ? <Alert>As vendas on-line ainda não foram ativadas nesta plataforma.</Alert>
              : <CheckoutForm coupon={cart.coupon?.code ?? ""} free={cart.total === 0} />}
            <p className="text-xs text-muted">Você será levado à página segura do provedor para pagar com Pix, cartão (em até 12x) ou boleto. A matrícula é liberada automaticamente após a confirmação do pagamento.</p>
          </Card>
        </div>
      )}
    </>
  );
}
