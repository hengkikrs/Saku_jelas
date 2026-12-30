// Membuat CuanChill tetap terbuka saat offline. Diisi dan disalin ke out/sw.js oleh build-cloudflare.mjs.
// Halaman selalu diambil dari jaringan dulu, jadi versi baru langsung tampil; salinannya hanya cadangan.
const VERSI = '__VERSI__';
const BERKAS = new Set(__BERKAS__);
const HALAMAN = `halaman-${VERSI}`;
const TUNGGU = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const page = await fetch('/', { cache: 'reload' });
      const html = await page.clone().text();
      // Saat versi baru masih menyebar, halaman dan berkasnya bisa berbeda versi. Dicoba lagi saat dibuka berikutnya.
      const used = (html.match(/\/_next\/static\/[\w./-]+\.(?:js|css)/g) ?? []).filter((path) => !path.includes('/polyfills-'));
      if (!page.ok || !used.length || used.some((path) => !BERKAS.has(path))) throw new Error('versi bercampur');
      const files = await caches.open('berkas');
      const kept = new Set((await files.keys()).map((request) => new URL(request.url).pathname));
      await files.addAll([...BERKAS].filter((path) => !kept.has(path)));
      await (await caches.open(HALAMAN)).put('/', page);
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('halaman-') && name !== HALAMAN) await caches.delete(name);
      const files = await caches.open('berkas');
      for (const request of await files.keys()) if (!BERKAS.has(new URL(request.url).pathname)) await files.delete(request);
      await self.clients.claim();
    })()
  );
});

async function openPage(request) {
  const network = fetch(request);
  const copy = await caches.match('/', { cacheName: HALAMAN });
  if (!copy) return network;
  const slow = new Promise((done) => setTimeout(done, TUNGGU));
  const page = await Promise.race([network.catch(() => null), slow]);
  return page && page.status < 500 ? page : copy;
}

async function openFile(request) {
  return (await caches.match(request, { cacheName: 'berkas' })) ?? fetch(request);
}

/** Gambar dan suara: salinannya dulu, diperbarui di belakang. */
async function openPicture(event) {
  const cache = await caches.open('gambar');
  const copy = await cache.match(event.request);
  const fresh = fetch(event.request).then(async (response) => {
    if (response.status === 200) await cache.put(event.request, response.clone());
    return response;
  });
  if (!copy) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return copy;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname === '/') event.respondWith(openPage(request));
  } else if (BERKAS.has(url.pathname)) event.respondWith(openFile(request));
  else if (/^\/(stiker|ikon|sounds)\//.test(url.pathname)) event.respondWith(openPicture(event));
});
