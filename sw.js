// Ao publicar uma versão nova do app, troque o número abaixo (v2, v3...) para os celulares atualizarem.
const CACHE = "caixa-rest-v3";
const ARQUIVOS = ["./", "./index.html", "./app.js", "./firebase-config.js", "./dados.js", "./planilha.js", "./pdf.js", "./manifest.webmanifest", "./icon-192.png", "./logo.png", "./icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Arquivos do próprio app: busca a versão nova, e usa a guardada quando estiver sem internet.
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./index.html"))));
    return;
  }
  // Biblioteca do Firebase e fontes: guarda depois do primeiro uso. O banco de dados nunca passa por aqui.
  if (url.hostname === "www.gstatic.com" || url.hostname.endsWith("fonts.googleapis.com") || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); return r; })));
  }
});
