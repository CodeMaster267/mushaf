// The listener's own files have a cache of their own, so an update to the app doesn't download them again.
// Offline: the app and the chosen mushaf live on the phone. A new version takes over right after opening, or while the app is in the background, never mid-page.
const SHELL = "app-__APP__", DATA = "data-__DATA__", VOICE = "voice-__VOICE__", files = __FILES__;
const sums = __SUMS__; // what each data file holds now, so a new version keeps the pages that didn't change
const core = ["index", "tajweed", "indopak/glyphs", "indopak/0"].map((x) => `data/${x}.json`);
self.addEventListener("install", (e) => e.waitUntil((async () => { await (await caches.open(SHELL)).addAll(files); const d = await caches.open(DATA); await carry(d); await Promise.all(core.map(async (f) => (await d.match(f)) || d.add(f))); })()));
async function carry(d) {
  for (const k of await caches.keys()) if (k.startsWith("data-") && k !== DATA) {
    const old = await caches.open(k);
    for (const q of await old.keys()) try { const f = new URL(q.url).pathname.slice(1); if (!sums[f] || (await d.match(q))) continue; const r = await old.match(q), h = await crypto.subtle.digest("SHA-256", await r.clone().arrayBuffer()); if ([...new Uint8Array(h).slice(0, 5)].map((x) => x.toString(16).padStart(2, "0")).join("") === sums[f]) await d.put(q, r); } catch {}
  }
}
self.addEventListener("activate", (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (![SHELL, DATA, VOICE].includes(k)) await caches.delete(k); await clients.claim(); })()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET" || /^\/(api\/|guide(\/|$))/.test(u.pathname)) return; // the guide is a page of its own
  e.respondWith((async () => {
    const c = await caches.open(u.pathname.startsWith("/data/") ? DATA : /^\/(ort\/|ref\.json)/.test(u.pathname) ? VOICE : SHELL), hit = await c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request); if (r.ok && e.request.mode !== "navigate") c.put(e.request, r.clone()).catch(() => {}); return r;
  })());
});
let keeping;
self.addEventListener("message", (e) => {
  if (e.data === "take") return self.skipWaiting();
  const l = e.data?.keep; if (!l) return;
  const list = [`${l}/glyphs`, ...Array.from({ length: 31 }, (_, i) => `${l}/${i}`), "text/hafs", "similar", "alike", "roots", ...Array.from({ length: 114 }, (_, i) => `words/${i + 1}`)].map((x) => `data/${x}.json`);
  e.waitUntil((keeping = (keeping || Promise.resolve()).then(async () => { const c = await caches.open(DATA); for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(async (f) => (await c.match(f)) || c.add(f).catch(() => {}))); })));
});
