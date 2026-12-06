import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { companyTz } from "@/server/mentorship/mentors";
import { GROUP_STATUS, getGroup } from "@/server/mentorship/groups";
import { tzFormat } from "@/server/mentorship/view";
import { deleteGroupSessionAction, deletePostAction, removeMemberAction } from "@/app/actions/mentorship";
import { formatCurrency } from "@/lib/format";
import { Alert, Badge, ButtonLink, Card } from "@/components/ui";
import { salesConfig } from "@/server/branding";
import { ImageUpload } from "@/components/image-upload";
import { imageUrl } from "@/server/sales-images";
import { SalesHero, SalesPrice, SalesTheme, WhatsAppButton, whatsappLink } from "@/components/sales";
import { AttendanceForm, GroupForm, GroupStatusButtons, JoinGroup, PostForm, SessionForm, SessionUpdateForm } from "@/components/mentorship-forms";

export const metadata = { title: "Grupo de mentoria" };

type Ctx = Awaited<ReturnType<typeof requirePermission>>;
async function load(ctx: Ctx, id: string) {
  try { return await getGroup(ctx, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
}

const KIND = { POST: null, QUESTION: ["Pergunta", "amber"], ANNOUNCEMENT: ["Comunicado", "brand"] } as const;

function SmallDelete({ action, fields, label }: { action: (fd: FormData) => Promise<void>; fields: Record<string, string>; label: string }) {
  return (
    <form action={action} className="inline">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className="text-xs text-muted hover:text-red-600">{label}</button>
    </form>
  );
}

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("learning.self");
  const { id } = await params;
  const d = await load(ctx, id);
  const g = d.group;
  const t = tzFormat(await companyTz(g.companyId));
  const now = new Date();
  const inside = d.isMentor || d.isMember;

  const cfg = await salesConfig(g.companyId);
  const selling = !inside && g.status === "OPEN" && d.seatsLeft > 0;
  return (
    <SalesTheme cfg={cfg} bleed>
      <SalesHero
        image={imageUrl("grupo", g.id, g.coverKey, g.coverVersion) ?? imageUrl("mentor-capa", g.mentorId, g.mentor.coverKey, g.mentor.imageVersion)}
        eyebrow={`Turma · ${GROUP_STATUS[g.status]}`}
        title={g.title}
        subtitle={<>Mentoria em grupo com <Link href={`/mentorias/${g.mentorId}`} className="font-bold text-brand hover:underline">{g.mentor.user.name}</Link> · {d.sessions.length} encontro{d.sessions.length === 1 ? "" : "s"} ao vivo · {d.seatsLeft} de {g.capacity} vagas livres</>}
        price={<SalesPrice price={g.priceCents} className="text-xl text-white" />}
        offerEnd={selling ? cfg.offerEndsAt : null} offerLabel={cfg.offerLabel}
        actions={selling ? <><JoinGroup groupId={g.id} priceCents={g.priceCents} /><WhatsAppButton href={whatsappLink(cfg, `a turma ${g.title}`)} /></> : null}
      />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-5 pb-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {g.description && <Card><h2 className="mb-2 text-xl font-extrabold text-brand">Sobre a turma</h2><p className="whitespace-pre-line text-sm leading-relaxed">{g.description}</p></Card>}

          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Encontros</h2>
            {d.sessions.length === 0 ? <p className="text-sm text-muted">Nenhum encontro agendado.</p> : d.sessions.map((s) => {
              const past = s.startsAt <= now;
              return (
                <div key={s.id} className="space-y-2 rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{s.title}</p>
                      <p className="text-sm text-muted">{t.dt(s.startsAt)} – {t.time(s.endsAt)}</p>
                    </div>
                    {inside && !past && s.meetingUrl && <ButtonLink href={s.meetingUrl} target="_blank" rel="noopener noreferrer">Entrar na sala</ButtonLink>}
                    {d.isMentor && <SmallDelete action={deleteGroupSessionAction} fields={{ groupId: g.id, sessionId: s.id }} label="Excluir" />}
                  </div>
                  {s.recordingUrl && <p className="text-sm"><a href={s.recordingUrl} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">Assistir à gravação</a></p>}
                  {s.materials && <p className="whitespace-pre-line rounded bg-surface-2 p-2 text-sm">{s.materials}</p>}
                  {d.isMentor && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted">Link, gravação, materiais{past ? " e presença" : ""}</summary>
                      <div className="mt-2 space-y-4">
                        <SessionUpdateForm groupId={g.id} s={{ id: s.id, recordingUrl: s.recordingUrl, materials: s.materials, meetingUrl: s.meetingUrl }} />
                        {past && d.members.length > 0 && (
                          <AttendanceForm groupId={g.id} sessionId={s.id} members={d.members.map((m) => ({ userId: m.userId, name: m.user.name, present: s.attendance.some((a) => a.userId === m.userId && a.present) }))} />
                        )}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
            {d.isMentor && g.status !== "FINISHED" && (
              <details className="rounded-lg border border-dashed border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold">Agendar novo encontro</summary>
                <div className="mt-3"><SessionForm groupId={g.id} /></div>
              </details>
            )}
          </Card>

          {inside ? (
            <Card className="space-y-4">
              <h2 className="text-lg font-semibold">Mural do grupo</h2>
              <PostForm groupId={g.id} mentor={d.isMentor} />
              {d.posts.length === 0 ? <p className="text-sm text-muted">Nenhuma publicação ainda.</p> : (
                <ul className="space-y-4">
                  {d.posts.map((p) => {
                    const k = KIND[p.kind];
                    return (
                      <li key={p.id} className="space-y-2 border-t border-line pt-3">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold">{p.author.name}</span>
                          {k && <Badge tone={k[1]}>{k[0]}</Badge>}
                          <span className="text-muted">{t.dt(p.createdAt)}</span>
                          {(p.authorId === ctx.userId || d.isMentor) && <SmallDelete action={deletePostAction} fields={{ groupId: g.id, postId: p.id }} label="Excluir" />}
                        </div>
                        <p className="whitespace-pre-line text-sm">{p.body}</p>
                        {p.replies.length > 0 && (
                          <ul className="ml-4 space-y-2 border-l-2 border-line pl-3">
                            {p.replies.map((r) => (
                              <li key={r.id} className="text-sm">
                                <span className="font-semibold">{r.author.name}</span> <span className="text-muted">{t.dt(r.createdAt)}</span>
                                {(r.authorId === ctx.userId || d.isMentor) && <> <SmallDelete action={deletePostAction} fields={{ groupId: g.id, postId: r.id }} label="Excluir" /></>}
                                <p className="whitespace-pre-line">{r.body}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                        <details className="ml-4 text-sm"><summary className="cursor-pointer text-muted">Responder</summary><div className="mt-2"><PostForm groupId={g.id} parentId={p.id} /></div></details>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          ) : (
            <Alert>O mural, os links das salas e as gravações ficam disponíveis para quem participa do grupo.</Alert>
          )}
        </div>

        <div className="space-y-4">
          <Card className="space-y-2">
            <p className="text-2xl font-bold">{g.priceCents === 0 ? "Gratuito" : formatCurrency(g.priceCents)}</p>
            <p className="text-sm text-muted">{d.seatsLeft} de {g.capacity} vagas livres · {d.sessions.length} encontro{d.sessions.length === 1 ? "" : "s"}</p>
            {g.minAttendancePercent > 0 && <p className="text-sm text-muted">Frequência mínima recomendada: {g.minAttendancePercent}%</p>}
            {d.isMember ? (
              <Alert tone="success">Você participa deste grupo.{d.myAttendance !== null && ` Sua frequência: ${d.myAttendance}%.`}</Alert>
            ) : d.isMentor ? null : g.status === "OPEN" && d.seatsLeft > 0 ? (
              <JoinGroup groupId={g.id} priceCents={g.priceCents} />
            ) : (
              <Alert>{g.status === "OPEN" ? "Grupo lotado." : "Inscrições encerradas."}</Alert>
            )}
          </Card>

          {d.isMentor && (
            <>
              <Card className="space-y-3">
                <h2 className="text-lg font-semibold">Situação</h2>
                <GroupStatusButtons id={g.id} status={g.status} />
              </Card>
              <Card className="space-y-2">
                <h2 className="text-lg font-semibold">Participantes ({d.members.length})</h2>
                {d.members.length === 0 ? <p className="text-sm text-muted">Ninguém inscrito ainda.</p> : d.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{m.user.name}{m.attendance !== null && <span className={m.attendance < g.minAttendancePercent ? "text-amber-700" : "text-muted"}> · {m.attendance}%</span>}</span>
                    {!m.orderId && <SmallDelete action={removeMemberAction} fields={{ groupId: g.id, userId: m.userId }} label="Remover" />}
                  </div>
                ))}
                <p className="text-xs text-muted">Participantes que pagaram saem do grupo pelo reembolso do pedido, em Vendas.</p>
              </Card>
              <Card className="space-y-3">
                <details><summary className="cursor-pointer text-lg font-semibold">Editar grupo</summary><div className="mt-3 space-y-4"><GroupForm g={g} /><ImageUpload kind="grupo" id={g.id} current={imageUrl("grupo", g.id, g.coverKey, g.coverVersion)} label="Foto de capa da turma" /></div></details>
              </Card>
            </>
          )}
        </div>
      </div>
    </SalesTheme>
  );
}
