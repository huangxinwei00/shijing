// Bump this version when publishing changed shell files or book data.
const VERSION = 'v2.0.2';
const prefix = 'shijing:' + self.registration.scope + ':';
const shellCache = prefix + 'shell:' + VERSION;
// The book cache outlives shell upgrades; activate migrates older versioned caches.
const bookCache = prefix + 'book';
const scope = new URL(self.registration.scope);
const absolute = (path) => new URL(path, scope).href;
const pages = ['index', 'poem', 'review', 'glossary', 'search', 'study', 'about', 'offline']
  .map((name) => name + '.html');
const shell = [
  ...pages, 'manifest.json', 'LICENSE', 'DATA_LICENSE.md',
  'css/base.css', 'css/v2.css', 'js/v2.js',
  'js/core/data.js', 'js/core/store.js', 'js/core/sm2.js', 'js/core/prefs.js',
  'js/core/pwa.js', 'js/core/recite.js', 'js/pages/poem.js', 'js/pages/explore.js',
  'data/index.json', 'data/shengshi.json',
  'assets/images/lake.svg', 'assets/images/seal.svg',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  // The local edition linked from the site is also usable after a first visit.
  'js/storage.js', 'js/catalog.js', 'js/reader.js', 'js/recite.js', 'js/app.js',
  'data/poems/book.js', 'data/annotations/study.js', 'data/catalog.js',
];
const book = [
  'data/search-index.json', 'data/glossary.json',
  ...Array.from({ length: 305 }, (_, index) =>
    'data/poems/' + String(index + 1).padStart(3, '0') + '.json'),
].map(absolute);
const bookUrls = new Set(book);
const shellUrls = new Set(shell.map(absolute));
const pageUrls = new Set(pages.map(absolute));

self.addEventListener('install', (event) => {
  // Installation is atomic. A missing asset keeps the previous worker available.
  event.waitUntil(caches.open(shellCache).then((cache) => cache.addAll(
    shell.map((path) => new Request(absolute(path), { cache: 'reload' })),
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Carry already-downloaded book files across shell version upgrades.
    const target = await caches.open(bookCache);
    for (const name of names) {
      if (!name.startsWith(prefix + 'book:') || name === bookCache) continue;
      const legacy = await caches.open(name);
      for (const request of await legacy.keys()) {
        const response = await legacy.match(request);
        if (response && !(await target.match(request.url))) await target.put(request.url, response);
      }
    }
    for (const name of names) {
      if (name.startsWith(prefix) && name !== shellCache && name !== bookCache) {
        await caches.delete(name);
      }
    }
    await self.clients.claim();
  })());
});

async function unavailable(request) {
  if (request.mode === 'navigate') {
    // The precached local edition stays fully usable offline.
    const offline = await (await caches.open(shellCache)).match(absolute('offline.html'));
    if (offline) return offline;
    return new Response(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
      '<title>诗经 · 离线</title><p>当前页面尚未缓存。请联网后重试。</p></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
  return new Response('当前资料尚未缓存。请联网后重试。', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function serve(request, url, cacheName) {
  const cache = await caches.open(cacheName);
  const existing = await cache.match(url);
  if (existing) return existing;
  try {
    // Book Cache Storage is the source of truth for offline availability.
    const response = await fetch(request, cacheName === bookCache ? { cache: 'no-store' } : {});
    if (response.ok && cacheName === bookCache) {
      // A quota restriction should not break online reading.
      await cache.put(url, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return unavailable(request);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  if (request.mode === 'navigate') {
    const page = url.pathname === scope.pathname ? absolute('index.html') : url.origin + url.pathname;
    if (pageUrls.has(page) || shellUrls.has(page)) {
      event.respondWith(serve(request, page, shellCache));
    }
    return;
  }
  if (shellUrls.has(url.href)) event.respondWith(serve(request, url.href, shellCache));
  else if (bookUrls.has(url.href)) event.respondWith(serve(request, url.href, bookCache));
});

async function readStatus() {
  const cache = await caches.open(bookCache);
  const stored = new Set((await cache.keys()).map((request) => request.url));
  const downloaded = book.filter((url) => stored.has(url)).length;
  return { downloaded, total: book.length, complete: downloaded === book.length };
}

const listeners = new Set();
let currentDownload;

async function download() {
  const cache = await caches.open(bookCache);
  const cached = new Set((await cache.keys()).map((request) => request.url));
  const remaining = book.filter((url) => !cached.has(url));
  let downloaded = book.length - remaining.length;
  const report = () => {
    const status = { downloaded, total: book.length, complete: downloaded === book.length };
    for (const port of listeners) port.postMessage({ progress: status });
    return status;
  };
  report();
  let firstFailure;
  async function collect() {
    while (remaining.length) {
      const url = remaining.shift();
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await cache.add(new Request(url, { cache: 'reload' }));
          downloaded += 1;
          report();
          break;
        } catch {
          if (attempt === 1) firstFailure ??= url;
          else await new Promise(resolve => setTimeout(resolve, 200));
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, collect));
  if (firstFailure) {
    const path = new URL(firstFailure).pathname.slice(scope.pathname.length);
    throw new Error('部分资料尚未下载（' + path + '）。联网后重试可继续。');
  }
  return report();
}

async function command(type, port) {
  if (type === 'status') return readStatus();
  if (type === 'download') {
    listeners.add(port);
    try {
      currentDownload ??= download().finally(() => { currentDownload = undefined; });
      return await currentDownload;
    } finally {
      listeners.delete(port);
    }
  }
  if (type === 'clear') {
    if (currentDownload) throw new Error('全书下载正在进行，请完成后再清除。');
    await caches.delete(bookCache);
    return readStatus();
  }
  throw new Error('未知的离线资料操作。');
}

self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (!port) return;
  event.waitUntil(command(event.data?.type, port).then(
    (result) => port.postMessage({ result }),
    (error) => port.postMessage({ error: error.message }),
  ).finally(() => port.close()));
});
