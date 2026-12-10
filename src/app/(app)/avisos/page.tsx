import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { formatDateTime } from "@/lib/format";
import { myNotifications, pushPublicKey } from "@/server/notifications";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { MarkAllRead, PushToggle } from "@/components/notifications";

export const metadata = { title: "Avisos" };

export default async function NotificationsPage() {
  const ctx = await requireAuth();
  const items = await myNotifications(ctx);
  const unread = items.some((n) => !n.readAt);
  return (
    <>
      <PageHeader title="Avisos" description="Compras, cursos liberados, certificados e comunicados da escola." actions={unread ? <MarkAllRead /> : undefined} />
      <div className="space-y-4">
        <PushToggle publicKey={pushPublicKey()} />
        {items.length === 0 ? <EmptyState title="Nenhum aviso por enquanto" /> : (
          <Card className="divide-y divide-line p-0">
            {items.map((n) => {
              const inner = (
                <div className="flex gap-3 px-4 py-3">
                  <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand"}`} />
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${n.readAt ? "" : "font-semibold"}`}>{n.title}{!n.readAt && <span className="sr-only"> (não lido)</span>}</p>
                    <p className="text-sm text-muted">{n.body}</p>
                    <p className="mt-1 text-xs text-muted">{formatDateTime(n.createdAt)}</p>
                  </div>
                </div>
              );
              return <div key={n.id}>{n.url ? <Link href={n.url} className="block hover:bg-surface-2">{inner}</Link> : inner}</div>;
            })}
          </Card>
        )}
      </div>
    </>
  );
}
