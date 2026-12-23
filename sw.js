/* Offline play for the GitHub version of Tuggernuts.
   One rule for every file: ask the network first, use the saved copy only when the network fails or is very slow.
   So with a connection a reload always gets the newest release, and nothing here needs a version bump.
   The list of files to save is read from index.html itself (any quoted path to a picture, sound, video or json). */
const CACHE = 'tuggernuts-offline';
const PAGE = new URL('./', self.registration.scope).href;
const SLOW = 4000; // ms to wait on a weak signal before using the saved copy
const FONT = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

const isGame = html => /const VERSION = '[0-9.]+'/.test(html); // never save a wifi sign-in page or an error page
const page = html => new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

function filesIn(html) {
  const out = new Set();
  for (const m of html.matchAll(/["'`]((?:\.\/)?[\w\-./]+\.(?:png|jpe?g|webp|gif|svg|mp3|m4a|ogg|wav|mp4|webm|mov|json|woff2?)(?:\?[\w=.\-]*)?)["'`]/gi)) {
    const u = new URL(m[1], PAGE);
    if (u.href.startsWith(PAGE)) out.add(u.href);
  }
  return out;
}

// Tug in 3D is big and only opened from the Closet, so it is saved last, when the page says it has settled in
const is3d = u => u.startsWith(PAGE + '3d/');
function files3d(html) { return [...new Set([...html.matchAll(/["'`](3d\/[\w\-.]+\.(?:js|json))["'`]/g)].map(m => new URL(m[1], PAGE).href))]; }
async function save3d() {
  const c = await caches.open(CACHE), p = await c.match(PAGE); if (!p) return;
  const html = await p.text(), set = (html.match(/const T3SET = '(\w+)'/) || [])[1], mark = PAGE + '3d/set', had = await c.match(mark);
  const fresh = !had || await had.text() !== set; let all = true;
  for (const u of files3d(html)) if (fresh || !await c.match(u)) all = await saveFile(c, u) && all;
  if (fresh && all) await c.put(mark, new Response(set));
}
self.addEventListener('message', e => { if (e.data === 'save3d') e.waitUntil(save3d()); });

async function saveFile(c, url) {
  try { const r = await fetch(url, { cache: 'no-cache' }); if (r.status === 200) { await c.put(url, r); return true; } } catch (e) {}
  return false;
}

async function saveFonts(c, html) {
  const m = html.match(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/); if (!m) return;
  const css = m[1].replace(/&amp;/g, '&');
  try {
    let r = await c.match(css);
    if (!r) { r = await fetch(css); if (!r.ok) return; await c.put(css, r.clone()); }
    const urls = new Set([...(await r.text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(x => x[1]));
    await Promise.all([...urls].map(async u => { if (!await c.match(u)) await saveFile(c, u); }));
  } catch (e) {}
}

// Save the page, then everything it uses. Files already saved are only fetched again when the page changed.
async function saveGame(html) {
  if (!isGame(html)) return;
  const c = await caches.open(CACHE), old = await c.match(PAGE);
  const changed = !old || await old.text() !== html;
  if (changed) await c.put(PAGE, page(html));
  const want = new Set([...filesIn(html)].filter(u => !is3d(u)));
  await Promise.all([saveFonts(c, html), ...[...want].map(async u => { if (changed || !await c.match(u)) await saveFile(c, u); })]);
  if (changed) for (const k of await c.keys()) if (k.url !== PAGE && k.url.startsWith(PAGE) && !want.has(k.url) && !is3d(k.url)) await c.delete(k);
}

// iPhone asks for sound and video in byte ranges and refuses a plain 200 answer
async function piece(res, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || ''); if (!m || (!m[1] && !m[2])) return res;
  const b = await res.blob(), n = b.size;
  const from = m[1] ? +m[1] : Math.max(0, n - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (from >= n || from > to) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + n } });
  const type = res.headers.get('Content-Type') || 'application/octet-stream';
  return new Response(b.slice(from, to + 1, type), { status: 206, headers: {
    'Content-Type': type, 'Content-Length': String(to - from + 1), 'Content-Range': `bytes ${from}-${to}/${n}`, 'Accept-Ranges': 'bytes' } });
}

// The network's answer, or the saved copy if the network fails, errors or takes longer than SLOW
async function networkFirst(net, saved) {
  const ok = net.then(r => r.ok ? r : null, () => null);
  const first = await Promise.race([ok, new Promise(go => setTimeout(go, SLOW, null))]);
  return first || await saved() || net; // nothing saved: whatever the network says, however long it takes
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(fetch(PAGE, { cache: 'no-cache' }).then(r => r.text()).then(saveGame));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET') return;

  if (FONT.test(q.url)) { // fonts never change at the same address
    e.respondWith(caches.open(CACHE).then(c => c.match(q.url)).then(r => r || fetch(q)));
    return;
  }
  if (!q.url.startsWith(PAGE)) return;
  const isPage = u.pathname === new URL(PAGE).pathname || u.href.split(/[?#]/)[0] === PAGE + 'index.html';

  if (isPage) {
    const net = fetch(q.url, { cache: q.cache === 'no-store' ? 'no-store' : 'no-cache' });
    e.waitUntil(net.then(r => r.ok ? r.clone().text().then(saveGame) : 0).catch(() => {}));
    // the game's own "is there a newer version?" check must only ever hear from the network
    e.respondWith(u.searchParams.has('chk') ? net : networkFirst(net, () => caches.open(CACHE).then(c => c.match(PAGE))));
    return;
  }

  const range = q.headers.get('range');
  const net = range ? fetch(q) : fetch(q, { cache: 'no-cache' });
  if (!range) e.waitUntil(net.then(async r => { if (r.status === 200) { const copy = r.clone(); await (await caches.open(CACHE)).put(q.url, copy); } }).catch(() => {}));
  e.respondWith(networkFirst(net, async () => {
    const r = await (await caches.open(CACHE)).match(q.url);
    return r && piece(r, range);
  }));
});
