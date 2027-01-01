import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

const btn = {
  primary: "cut bg-brand text-brand-fg hover:bg-brand-strong",
  secondary: "border border-muted/60 text-ink hover:bg-surface-2",
  danger: "bg-red-600 text-white hover:bg-red-700",
  ghost: "text-ink hover:bg-surface-2",
};
const btnBase = "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-[15px] font-bold transition-colors disabled:opacity-60 disabled:cursor-not-allowed min-h-11";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: keyof typeof btn }) {
  return <button className={cx(btnBase, btn[variant], className)} {...p} />;
}

export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return <Link className={cx(btnBase, btn[variant], className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("min-w-0 border border-line bg-surface p-5", className)} {...p} />;
}

/** Os três riscos do X da marca. Abrem as seções. */
export function Slashes({ className = "size-7" }: { className?: string }) {
  return <svg aria-hidden viewBox="0 0 26 26" fill="currentColor" className={cx("shrink-0 text-brand", className)}><path d="M0 22L16 3L4 22ZM5 26L26 0L10 26ZM14 24L25 9L18 24Z" /></svg>;
}

/** Título de seção com os riscos da marca, texto de apoio e ação à direita. */
export function SectionTitle({ title, text, action, className }: { title: ReactNode; text?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-3", className)}>
      <div className="flex min-w-0 gap-3.5">
        <Slashes />
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">{title}</h2>
          {text && <p className="mt-2 max-w-[60ch] text-base text-muted">{text}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, name, hint, error, children }: { label: string; name: string; hint?: string; error?: string[]; children?: ReactNode }) {
  return (
    <label htmlFor={name} className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error[0]}</span>}
    </label>
  );
}

const inputCls = "block w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none min-h-11";

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input id={p.id ?? p.name} className={cx(inputCls, className)} {...p} />;
}

export function Select({ className, ...p }: ComponentProps<"select">) {
  return <select id={p.id ?? p.name} className={cx(inputCls, className)} {...p} />;
}

export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea id={p.id ?? p.name} className={cx(inputCls, className)} {...p} />;
}

const badge = {
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  gray: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof badge; children: ReactNode }) {
  return <span className={cx("inline-flex items-center px-2.5 py-0.5 text-xs font-semibold", badge[tone])}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [keyof typeof badge, string]> = {
    ACTIVE: ["green", "Ativo"],
    PENDING: ["amber", "Pendente"],
    SUSPENDED: ["red", "Suspenso"],
  };
  const [tone, label] = map[status] ?? ["gray", status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const cls = {
    info: "border-line bg-surface-2 text-ink",
    error: "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300",
    success: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
  }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-lg border px-4 py-3 text-sm", cls)}>{children}</div>;
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">{children}</table>
    </div>
  );
}
export const Th = (p: ComponentProps<"th">) => <th className="border-b border-line bg-surface-2 px-4 py-3 text-[13px] font-semibold text-muted" {...p} />;
export const Td = ({ className, ...p }: ComponentProps<"td">) => <td className={cx("border-b border-line px-4 py-3 align-middle last:border-b-0", className)} {...p} />;

export function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Paginação">
      <span className="text-muted">Página {page} de {pages} · {total} registros</span>
      <div className="flex gap-2">
        {page > 1 && <ButtonLink variant="secondary" href={href(page - 1)}>Anterior</ButtonLink>}
        {page < pages && <ButtonLink variant="secondary" href={href(page + 1)}>Próxima</ButtonLink>}
      </div>
    </nav>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}
