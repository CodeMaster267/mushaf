import { createRequire } from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
export const { chromium } = createRequire(import.meta.url)("playwright");
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2" };
export const serve = (dir = "dist") => new Promise((ok) => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]), f = path.join(dir, u.endsWith("/") ? u + "index.html" : u); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0, () => ok(Object.assign(s, { url: `http://localhost:${s.address().port}/` }))); });
const wav = (sec) => { const n = sec * 8000, b = Buffer.alloc(44 + n, 128); b.write("RIFF"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); return b; };
/** Stand-ins for the outside services, which tests can't reach. */
export async function fakes(ctx) {
  const J = (r, d) => r.fulfill({ json: d, headers: { "access-control-allow-origin": "*" } });
  await ctx.route(/api\.quran\.com.*translations\/\d+/, (r) => J(r, { translations: /verse_key/.test(r.request().url()) ? [{ text: "Stand-in translation, long enough to wrap over a couple of lines.<sup foot_note=1>1</sup>" }] : Array.from({ length: 6236 }, () => ({ text: "Stand-in translation" })) }));
  await ctx.route(/api\.quran\.com.*resources\/translations/, (r) => J(r, { translations: [] }));
  await ctx.route(/api\.quran\.com.*recitations/, (r) => { const c = +new URL(r.request().url()).searchParams.get("chapter_number"); J(r, { audio_files: Array.from({ length: 290 }, (_, i) => ({ verse_key: `${c}:${i + 1}`, url: `X/${i}.mp3`, segments: [0, 1, 2, 3].map((k) => [k, k + 1, k * 200, k * 200 + 190]) })) }); });
  await ctx.route(/jsdelivr/, (r) => J(r, /min/.test(r.request().url()) ? { quran: Array.from({ length: 6236 }, () => ({ text: "Clear stand-in" })) } : { text: "Clear stand-in" }));
  await ctx.route(/verses\.quran\.com|everyayah/, (r) => r.fulfill({ body: wav(1), contentType: "audio/wav", headers: { "access-control-allow-origin": "*" } }));
}
export async function phone(b, o = {}) {
  const ctx = await b.newContext({ viewport: { width: 440, height: 760 }, deviceScaleFactor: 1, hasTouch: true, colorScheme: "light", ...o }); await fakes(ctx);
  const p = await ctx.newPage(); p.errs = []; p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => p.errs.push(e.stack)); p.on("console", (m) => m.type() === "error" && p.errs.push(`${m.text()} ${m.location().url}`)); return p;
}
