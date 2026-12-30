// Similar ayahs: every pair lines up fairly, and the screens that show them work.
import assert from "node:assert/strict"; import fs from "node:fs"; import { compare, plain } from "../src/alike.js";
import { serve, chromium } from "./shot.mjs";
const J = (n) => JSON.parse(fs.readFileSync(`public/data/${n}.json`)), text = J("text/hafs"), d = J("alike"), words = (k) => { const [s, a] = k.split(":"); return text[s - 1][a - 1].split(" "); };
let pairs = 0; for (const k in d.ayahs) for (const [o] of d.ayahs[k]) {
  const x = words(k), y = words(o), c = compare(x, y); pairs++; assert.notEqual(k, o); assert.ok(d.ayahs[o], `${o} missing`);
  for (const [w, s] of [[x, c.a], [y, c.b]]) { assert.ok(s.only[0] >= 0 && s.only[1] <= w.length && s.only[0] < s.only[1], k + o); for (const i of s.diff) assert.ok(i >= s.only[0] && i < s.only[1], `${k} ${o} lit outside`); }
  const un = (w, s) => plain(w).filter((_, i) => i >= s.only[0] && i < s.only[1] && !s.diff.has(i)).join(" "); if (c.kind !== "other") assert.equal(un(x, c.a), un(y, c.b), `${k} ${o}: the unlit words must match`);
}
for (const [n, l] of d.phrases) { const p = l.map(([k, j]) => plain(words(k)).slice(j, j + n).join(" ")); assert.equal(new Set(p).size, 1); }
const c = compare(words("23:83"), words("27:68")); assert.equal(c.kind, "order"); assert.equal(compare(words("55:13"), words("55:16")).kind, "same");
console.log(pairs, "pairs line up");
const night = process.argv[2] === "night", s = await serve(8129), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 2, colorScheme: night ? "dark" : "light", hasTouch: true }); let bad = 0; p.setDefaultTimeout(4000);
p.on("pageerror", (e) => (bad++, console.log("ERR", e.stack))); fs.mkdirSync("test/shots", { recursive: true });
await p.addInitScript(() => addEventListener("DOMContentLoaded", () => document.head.insertAdjacentHTML("beforeend", "<style>#safe{padding:59px 0 34px!important}:root{--sat:59px!important;--sab:34px!important}</style>")));
const wait = (t = 700) => p.waitForTimeout(t), shot = async (n) => { await wait(); await p.screenshot({ path: `test/shots/${night ? "n-" : ""}alike-${n}.png` }); }, tap = (t) => p.getByRole("button", { name: t }).first().click();
await p.goto("http://localhost:8129/"); await wait(900);
const at = async (s, a) => { await p.evaluate(([s, a]) => __t.go(__t.B.pageOf(s, a)), [s, a]); await wait(500); const [x, y] = await p.evaluate(([s, a]) => { const w = __t.app.page.words.find((w) => w.s === s && w.a === a && w.w === 1), b = __t.B.boxOf(__t.geo(__t.app.page), w); return [b.x + b.w / 2, b.y + b.h / 2]; }, [s, a]); await p.mouse.move(x, y); await p.mouse.down(); await wait(500); await p.mouse.up(); await wait(300); await tap("Similar"); };
await at(2, 62); await shot("2-62"); await p.locator(".body").evaluate((e) => (e.scrollTop = 700)); await shot("2-62b"); await tap("Close"); await wait(); await shot("page");
await at(55, 13); await shot("55-13"); await tap("Close"); await wait();
await at(23, 83); await shot("23-83"); await tap("Close"); await wait();
const more = async () => { await p.mouse.click(220, 930); await wait(400); await tap("More"); await wait(400); };
await p.evaluate(() => __t.go(20)); await wait(); await more(); await shot("more"); await tap(/^Similar ayahs/); await shot("browse");
await p.locator(".body").evaluate((e) => (e.scrollTop = 900)); await wait(); const top = await p.locator(".body").evaluate((e) => e.scrollTop); await p.locator(".opt.peek").nth(9).click(); await wait(); await tap("Back"); await wait();
const now = await p.locator(".body").evaluate((e) => e.scrollTop); if (Math.abs(now - top) > 2) bad++, console.log("FAIL back loses the place", top, now);
await p.getByRole("radio", { name: "Juz" }).click(); await p.locator("select.f").selectOption("30"); await shot("juz"); await p.getByRole("radio", { name: "Phrases" }).click(); await shot("phrases"); await p.locator(".list .row").nth(1).click(); await shot("phrase"); await tap("Back"); await wait();
await tap("Back"); await wait(); await p.getByRole("switch", { name: /Mark similar/ }).click(); await tap("Close"); await shot("unmarked");
console.log(bad ? `${bad} FAILED` : "all passed"); await b.close(); s.close(); process.exit(bad ? 1 : 0);
