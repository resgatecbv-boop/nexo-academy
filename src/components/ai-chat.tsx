"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { askAdminAction, askTeamAgentAction, askTutorAction, type ChatResult } from "@/app/actions/ai";
import { Alert, Button, cx } from "@/components/ui";

export type ChatSource = { n: number; title: string; locator: string | null; lessonId: string | null; url?: string };
export type ChatMessage = { id: string; role: "user" | "assistant"; content: string; sources: ChatSource[] };

/** Markdown mínimo e seguro: parágrafos, listas, títulos e negrito (sem HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part);
}

export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length} className="ml-5 list-decimal space-y-1">{items}</ol> : <ul key={blocks.length} className="ml-5 list-disc space-y-1">{items}</ul>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num;
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; }
      list.items.push((bullet ?? num)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    blocks.push(h ? <p key={blocks.length} className="font-semibold">{inline(h[1])}</p> : <p key={blocks.length}>{inline(line)}</p>);
  }
  flush();
  return <div className="space-y-2 break-words">{blocks}</div>;
}

export function ChatBubble({ m, courseId }: { m: ChatMessage; courseId?: string }) {
  const mine = m.role === "user";
  return (
    <div className={cx("flex", mine ? "justify-end" : "justify-start")}>
      <div className={cx("max-w-[92%] rounded-2xl px-4 py-3 text-sm sm:max-w-[80%]", mine ? "bg-brand text-brand-fg" : "border border-line bg-surface")}>
        {mine ? <p className="whitespace-pre-wrap break-words">{m.content}</p> : <RichText text={m.content} />}
        {!mine && m.sources.length > 0 && (
          <div className="mt-3 border-t border-line pt-2 text-xs text-muted">
            <p className="mb-1 font-semibold">Fontes consultadas</p>
            <ol className="space-y-0.5">
              {m.sources.map((s) => (
                <li key={s.n}>
                  [{s.n}]{" "}
                  {courseId && s.lessonId
                    ? <Link className="text-brand hover:underline" href={`/aprender/${courseId}/aula/${s.lessonId}`}>{s.title}</Link>
                    : s.url && /^https?:\/\//i.test(s.url)
                      ? <a className="break-words text-brand hover:underline" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a>
                      : s.title}
                  {s.locator ? ` · ${s.locator}` : ""}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}

export function AiChat({
  kind, agent, courseId, lessonId, conversationId: initialId, initial = [], quickActions = [], placeholder, compact = false,
}: {
  kind: "tutor" | "admin" | "agent";
  /** Identificador do agente da equipe (kind="agent"). */
  agent?: string;
  courseId?: string;
  lessonId?: string;
  conversationId?: string;
  initial?: ChatMessage[];
  /** Com `prompt`, o botão envia esse texto como pergunta; sem ele, envia a ação `key` ao tutor. */
  quickActions?: { key: string; label: string; prompt?: string }[];
  placeholder?: string;
  compact?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [conversationId, setConversationId] = useState(initialId);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  function send(message: string, action?: string) {
    if (pending) return;
    const shown = message || quickActions.find((q) => q.key === action)?.label || "";
    if (!shown.trim()) return;
    setError(null);
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", content: shown, sources: [] }]);
    setText("");
    start(async () => {
      const res: ChatResult = kind === "tutor"
        ? await askTutorAction({ courseId: courseId!, conversationId, lessonId, action, message })
        : kind === "agent" ? await askTeamAgentAction({ agent: agent!, conversationId, message })
        : await askAdminAction({ conversationId, message });
      if (!res.ok) {
        setError(res.error);
        setMessages((m) => m.slice(0, -1));
        setText(message);
        return;
      }
      setConversationId(res.conversationId);
      setMessages((m) => [...m, { id: `a${Date.now()}`, role: "assistant", content: res.answer, sources: res.sources }]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    });
  }

  return (
    <div className="space-y-3">
      <div className={cx("space-y-3 overflow-y-auto", compact ? "max-h-96" : "max-h-[60vh]")} aria-live="polite">
        {messages.length === 0 && <p className="text-sm text-muted">{kind === "tutor" ? "Pergunte sobre o conteúdo do curso. As respostas se baseiam no material das aulas liberadas para você e indicam as fontes." : kind === "agent" ? "Escolha uma sugestão abaixo ou escreva o que você precisa." : "Pergunte sobre indicadores, certificados, desempenho dos alunos ou vendas. O assistente só consulta dados; não altera nada."}</p>}
        {messages.map((m) => <ChatBubble key={m.id} m={m} courseId={courseId} />)}
        {pending && <p className="text-sm text-muted" role="status">{kind === "agent" ? "Trabalhando… com pesquisa na internet, pode levar alguns minutos." : "Pensando…"}</p>}
        <div ref={endRef} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {quickActions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quickActions.map((q) => (
            <button key={q.key} type="button" disabled={pending} onClick={() => (q.prompt ? send(q.prompt) : send("", q.key))}
              className="rounded-full border border-line px-3 py-1.5 text-xs font-medium hover:border-brand hover:text-brand disabled:opacity-50">
              {q.label}
            </button>
          ))}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text.trim()); }}>
        <label htmlFor={`chat-${kind}`} className="sr-only">Sua pergunta</label>
        <textarea id={`chat-${kind}`} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text.trim()); } }}
          placeholder={placeholder ?? "Escreva sua pergunta…"}
          className="min-h-11 flex-1 resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none" />
        <Button type="submit" disabled={pending || !text.trim()}>Enviar</Button>
      </form>
      <p className="text-xs text-muted">{kind === "tutor" ? "A IA pode errar. Confirme informações técnicas e normativas com o professor e com a norma vigente." : kind === "agent" ? "A IA pode errar. Confira as fontes e revise os textos antes de publicar; nada é postado automaticamente." : "A IA pode errar na interpretação. Os números vêm das consultas listadas em cada resposta."}</p>
    </div>
  );
}
