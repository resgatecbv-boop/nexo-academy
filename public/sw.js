/*
 * Service worker da Nexo Academy.
 * - Guarda só arquivos públicos e versionados do aplicativo (/_next/static, ícones) e a página "sem conexão".
 * - Páginas, dados de alunos, arquivos dos cursos e APIs NUNCA são guardados: dependem de login e permissão.
 * - Sem rede, a navegação mostra /offline.
 */
const VERSION = "nexo-v4";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/brand/nexo-icon-192.png", "/brand/nexo-icon-512.png", "/brand/nexo-logo-branca.webp"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegação: sempre pela rede (conteúdo autenticado); sem rede, página offline.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Arquivos estáticos versionados: cache primeiro.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
  // Demais requisições (API, arquivos de curso, imagens privadas): rede, sem cache.
});

// Notificações (Web Push): o servidor manda título, texto e a página a abrir.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || "Novo aviso";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "/brand/nexo-icon-192.png",
    badge: "/brand/nexo-badge-96.png",
    tag: data.tag,
    data: { url: typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/avisos" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || "/avisos", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) { w.focus(); return w.navigate ? w.navigate(target) : undefined; }
      }
      return self.clients.openWindow(target);
    }),
  );
});

// O navegador trocou a inscrição: a página pede de novo ao abrir a tela de avisos.
self.addEventListener("pushsubscriptionchange", () => undefined);
