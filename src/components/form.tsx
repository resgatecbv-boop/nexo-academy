"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/errors";
import { Alert, Button, cx } from "@/components/ui";

export function SubmitButton({ children, variant = "primary", className, pendingText = "Salvando…" }: { children: ReactNode; variant?: "primary" | "secondary" | "danger" | "ghost"; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending} aria-busy={pending} className={className}>
      {pending ? pendingText : children}
    </Button>
  );
}

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;

/** Formulário com estado de erro/sucesso vindo de uma Server Action. */
export function ActionForm({
  action, children, className, resetOnSuccess = false, encType,
}: { action: Action; children: (state: ActionState) => ReactNode; className?: string; resetOnSuccess?: boolean; encType?: "multipart/form-data" }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={cx("space-y-4", className)} encType={encType} noValidate>
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      {state?.ok && state.message && <Alert tone="success">{state.message}</Alert>}
      {children(state)}
    </form>
  );
}

/** Botão que confirma antes de enviar (ações destrutivas). */
export function ConfirmButton({ children, message, variant = "danger" }: { children: ReactNode; message: string; variant?: "danger" | "secondary" | "primary" }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      disabled={pending}
      onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}
    >
      {pending ? "Processando…" : children}
    </Button>
  );
}
