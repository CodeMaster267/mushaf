// Marks and the last page made on the old 610-page IndoPak setting land on the right pages.
import { createServer } from "node:http"; import { readFileSync, existsSync } from "node:fs"; import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); let bad = 0; const ok = (n, v) => { console.log(v ? "ok" : "FAIL", n); if (!v) bad++; };
const T = { js: "text/javascript", css: "text/css", html: "text/html", json: "application/json" };
const srv = createServer((q, r) => { const p = "dist" + (q.url === "/" ? "/index.html" : q.url.split("?")[0]); if (!existsSync(p) || q.url.includes("/api/")) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": T[p.split(".").pop()] || "" }); r.end(readFileSync(p)); }).listen(0);
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 440, height: 956 } }), at = 1e12, t = Date.now() - 1e6;
const I = JSON.parse(readFileSync("public/data/index.json")), { main, best } = I.moved;
await p.addInitScript(([t, at]) => { localStorage.setItem("quran.who", "muhammad"); if (!localStorage.getItem("quran.v1")) localStorage.setItem("quran.v1", JSON.stringify({ "grade:indopak:77": [{ g: 3, at }, t], "grade:indopak:29": [{ g: 1, at }, t], "grade:indopak:300": [{ g: 2, at }, t], "grade:indopak:610": [{ g: 0, at }, t], "grade:madina:604": [{ g: 1, at: at + 5 }, t], "bm:3:195": [1, t], last: [{ s: 3, a: 200, n: 77, layout: "indopak" }, t] })); }, [t, at]);
await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.__t?.get("last")?.v === 2);
const g = (n) => p.evaluate((n) => __t.get(`grade:madina:${n}`)?.g ?? null, n);
for (const [old, v] of [[77, 3], [300, 2]]) for (const [i, m] of main.entries()) if (m === old) ok(`old page ${old} is now ${i + 1}`, (await g(i + 1)) === v);
ok("a page that's nobody's main source still lands somewhere", !main.includes(29) && (await g(best[28])) === 1); ok("a newer mark isn't replaced", (await g(604)) === 1);
ok("the old marks are kept", await p.evaluate(() => { const o = __t.get("old:indopak"); return o[77].g === 3 && o[29].g === 1 && __t.get("grade:indopak:77") === null; }));
ok("opens where the reader was", (await p.evaluate(() => __t.get("last").n)) === best[76]); ok("bookmark kept", await p.evaluate(() => __t.get("bm:3:195") === 1));
await p.evaluate(() => __t.merge?.([["grade:indopak:100", { g: 1, at: 2e12 }, Date.now()]])); await p.waitForTimeout(300);
if (await p.evaluate(() => !!__t.merge)) ok("a late mark from another device moves too", (await g(main.indexOf(100) + 1)) === 1);
await p.reload(); await p.waitForFunction(() => window.__t?.get("last")); ok("nothing changes the second time", (await g(best[28])) === 1 && (await g(604)) === 1);
console.log(bad ? bad + " failed" : "all passed"); await b.close(); srv.close();
