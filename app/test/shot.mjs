import { createRequire } from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const real = createRequire(import.meta.url)("playwright").chromium;
/** Chromium on which the app already knows Muhammad is reading. as: "samina" for the other person, null for a phone that hasn't been asked. */
const chromium = { launch: async ({ as = "muhammad", ...o } = {}) => {
  const b = await real.launch(o), know = async (x) => { if (as) await x.addInitScript((id) => { try { if (!localStorage.getItem("quran.who")) localStorage.setItem("quran.who", id); } catch {} }, as); return x; };
  const c = b.newContext.bind(b), p = b.newPage.bind(b); b.newContext = async (o) => know(await c(o)); b.newPage = async (o) => know(await p(o)); return b;
} };
export const serve = (port) => new Promise((ok) => { const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".woff2": "font/woff2" }; const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]); const f = path.join("dist", u === "/" ? "index.html" : u); if (u.startsWith("/api/") || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(port, () => ok(s)); });
export { chromium };
if (process.argv[1].endsWith("shot.mjs")) {
  const s = await serve(8123), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 2, colorScheme: "light", hasTouch: true });
  p.on("console", (m) => m.type() === "error" && console.log("console:", m.text())); p.on("pageerror", (e) => console.log("ERR", e.stack));
  fs.mkdirSync("test/shots", { recursive: true });
  await p.goto("http://localhost:8123/"); await p.addStyleTag({ content: "#safe{padding:59px 0 34px!important}:root{--sat:59px!important;--sab:34px!important}" }); await p.waitForTimeout(500); await p.evaluate(() => __t.pager.size()); await p.waitForTimeout(500);
  await p.screenshot({ path: "test/shots/p1.png" });
  for (const n of [3, 604]) { await p.evaluate((n) => __t.go(n), n); await p.waitForTimeout(400); await p.screenshot({ path: `test/shots/p${n}.png` }); }
  await b.close(); s.close();
}
