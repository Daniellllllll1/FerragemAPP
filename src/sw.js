// Somente o pacote estático desta pasta. Nenhum registro da caderneta vai para o cache.
const prefixo = `ferragem:${self.registration.scope}:`;
const versao = `${prefixo}{{versao}}`;
const url = nome => new URL(nome, self.registration.scope).href;
const arquivos = ["index.html", "manifest.webmanifest", "icone-192.png", "icone-512.png"].map(url);

self.addEventListener("install", evento => {
  // Usar o pacote novo na próxima abertura, sem recarregar um formulário em
  // andamento nem depender do fechamento de todas as janelas antigas.
  evento.waitUntil(caches.open(versao).then(cache => cache.addAll(arquivos)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", evento => {
  evento.waitUntil((async () => {
    const chaves = await caches.keys();
    await Promise.all(chaves.filter(chave => chave.startsWith(prefixo) && chave !== versao).map(chave => caches.delete(chave)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", evento => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const endereco = pedido.url === self.registration.scope ? url("index.html") : pedido.url;
  if (!arquivos.includes(endereco)) return;
  evento.respondWith((async () => {
    const cache = await caches.open(versao);
    return await cache.match(endereco) ?? fetch(pedido);
  })());
});

// Ao tocar no aviso, foca uma janela aberta do app ou abre a versão instalável.
self.addEventListener("notificationclick", evento => {
  evento.notification.close();
  const destino = self.registration.scope;
  evento.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const aberta = janelas.find(janela => janela.url === destino || janela.url === url("index.html"));
    if (aberta) {
      await aberta.focus();
      return;
    }
    await self.clients.openWindow(destino);
  })());
});
