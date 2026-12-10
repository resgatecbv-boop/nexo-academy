"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { addToCartAction } from "@/app/actions/commerce";

/** Oferta extra (order bump): adiciona o curso ao pedido pelo preço especial. */
export function BumpOffer({ offer, price, list }: { offer: { parentCourseId: string; courseId: string; title: string; summary: string | null }; price: string; list: string }) {
  return (
    <ActionForm action={addToCartAction} className="rounded-xl border-2 border-dashed border-brand bg-brand-soft/40 p-4">
      {() => (
        <>
          <input type="hidden" name="courseId" value={offer.courseId} />
          <input type="hidden" name="bumpOf" value={offer.parentCourseId} />
          <input type="hidden" name="back" value="/carrinho" />
          <input type="hidden" name="go" value="cart" />
          <p className="text-xs font-bold uppercase tracking-wide text-brand">Oferta especial só neste pedido</p>
          <p className="mt-1 font-semibold">{offer.title}</p>
          {offer.summary && <p className="text-sm text-muted">{offer.summary}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span><s className="mr-2 text-sm text-muted">{list}</s><b className="text-lg">{price}</b></span>
            <SubmitButton pendingText="Adicionando…">Sim, quero adicionar</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
