// Guarda o próprio player para abrir sem internet e entrega os vídeos guardados como um vídeo "normal".
const SHELL = 'player-shell-v2';
const MEDIA = 'tv-media-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(['./', './index.html'])).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('player-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Entrega o vídeo guardado, aceitando pedidos parciais (Range), como um servidor de verdade.
async function servirMidia(req, id) {
  const c = await caches.open(MEDIA);
  const r = await c.match('https://midia.local/' + id);
  if (!r) return new Response('', { status: 404 });
  const blob = await r.blob();
  const tipo = r.headers.get('Content-Type') || 'video/mp4';
  const total = blob.size;
  const h = req.headers.get('range');
  if (h) {
    const m = /bytes=(\d*)-(\d*)/.exec(h) || [];
    let ini = m[1] ? parseInt(m[1], 10) : 0;
    let fim = m[2] ? parseInt(m[2], 10) : total - 1;
    if (!m[1] && m[2]) { ini = Math.max(0, total - parseInt(m[2], 10)); fim = total - 1; }  // "últimos N bytes"
    if (fim >= total) fim = total - 1;
    if (ini > fim || ini >= total) {
      return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
    }
    return new Response(blob.slice(ini, fim + 1), {
      status: 206,
      headers: {
        'Content-Type': tipo,
        'Content-Range': `bytes ${ini}-${fim}/${total}`,
        'Content-Length': String(fim - ini + 1),
        'Accept-Ranges': 'bytes'
      }
    });
  }
  return new Response(blob, {
    status: 200,
    headers: { 'Content-Type': tipo, 'Content-Length': String(total), 'Accept-Ranges': 'bytes' }
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  const i = url.pathname.indexOf('/_media/');
  if (i >= 0) {
    e.respondWith(servirMidia(req, decodeURIComponent(url.pathname.slice(i + 8))));
    return;
  }

  // Tenta a internet primeiro (pega versão nova do player); se falhar, usa o que está salvo.
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html', { ignoreSearch: true })))
  );
});
