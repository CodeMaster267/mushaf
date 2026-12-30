// The listener's own files have a cache of their own, so an update to the app doesn't download them again.
// Offline: the app and the chosen mushaf live on the phone. A new version takes over right after opening, or while the app is in the background, never mid-page.
const SHELL = "app-__APP__", DATA = "data-__DATA__", VOICE = "voice-__VOICE__", files = __FILES__;
const core = ["index", "tajweed", "indopak/glyphs", "indopak/0"].map((x) => `data/${x}.json`);
self.addEventListener("install", (e) => e.waitUntil((async () => { await (await caches.open(SHELL)).addAll(files); const d = await caches.open(DATA); await Promise.all(core.map(async (f) => (await d.match(f)) || d.add(f))); })()));
self.addEventListener("activate", (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (![SHELL, DATA, VOICE].includes(k)) await caches.delete(k); await clients.claim(); })()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET" || u.pathname.startsWith("/api/")) return;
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
  const list = [`${l}/glyphs`, ...Array.from({ length: 31 }, (_, i) => `${l}/${i}`), "text/hafs", "similar", "roots", ...Array.from({ length: 114 }, (_, i) => `words/${i + 1}`)].map((x) => `data/${x}.json`);
  e.waitUntil((keeping = (keeping || Promise.resolve()).then(async () => { const c = await caches.open(DATA); for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(async (f) => (await c.match(f)) || c.add(f).catch(() => {}))); })));
});
