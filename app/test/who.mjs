// The question at the start, and each person's own marks on a phone. Run with: node test/who.mjs [night]
import { serve, chromium } from "./shot.mjs"; import fs from "node:fs";
const night = process.argv[2] === "night", s = await serve(8143), b = await chromium.launch({ as: null }); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, v ? "" : JSON.stringify(x)); };
fs.mkdirSync("test/shots", { recursive: true }); const shot = (p, n) => p.screenshot({ path: `test/shots/who-${n}${night ? "-night" : ""}.png` }), U = "http://localhost:8143/";
const phone = async (o = {}) => { const c = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, colorScheme: night ? "dark" : "light", hasTouch: true, serviceWorkers: "block", ...o }), p = await c.newPage(); p.setDefaultTimeout(5000); p.calls = []; p.on("request", (r) => r.url().includes("/api/") && p.calls.push(new URL(r.url()).pathname)); p.on("pageerror", (e) => ok("no errors", false, e.stack)); return p; };
const wait = (p, ms) => p.waitForTimeout(ms), data = (p, k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), k), ready = (p) => p.waitForFunction(() => window.__t?.pager && !document.querySelector(".who"));
const old = { "grade:madina:77": [{ g: 3, at: 1e12 }, 1e12], "grade:madina:5": [{ g: 1, at: 1e12 }, 1e12], "bm:2:255": [1e12, 1e12], "set:hide": [40, 1e12], "set:look": [night ? "night" : "day", 1e12], last: [{ s: 2, a: 255, n: 42, layout: "indopak", v: 2 }, 1e12] };

{ // Muhammad's phone as it is today: full of marks, and never asked
  const p = await phone(); await p.goto(U + "icon-192.png"); await p.evaluate((d) => { localStorage.setItem("quran.v1", JSON.stringify(d)); localStorage.setItem("quran.rev", 812); localStorage.setItem("quran.sent", 1e12); localStorage.setItem("quran.quizzes", "[]"); }, old); await p.goto(U);
  await p.getByRole("dialog", { name: "Are you Muhammad or Samina?" }).waitFor(); await wait(p, 400); await shot(p, "ask");
  ok("nothing of the app runs before the answer", (await p.evaluate(() => !window.__t && !document.querySelector("canvas"))) && !p.calls.length, p.calls);
  ok("asking writes nothing", (await p.evaluate(() => Object.keys(localStorage).sort().join())) === "quran.quizzes,quran.rev,quran.sent,quran.v1");
  await p.getByRole("button", { name: "I'm Muhammad" }).click(); await wait(p, 60); await shot(p, "picked"); await ready(p); await wait(p, 300); await shot(p, "page");
  ok("Muhammad opens where they left off", (await p.evaluate(() => __t.pager.n)) === 42); const d = await data(p, "quran.v1");
  ok("every mark is still there", Object.keys(old).every((k) => k === "last" || JSON.stringify(d[k]) === JSON.stringify(old[k])), d); ok("and the place in the backup too", (await p.evaluate(() => localStorage.getItem("quran.rev") + localStorage.getItem("quran.sent"))) === "8121000000000000");
  ok("their backup is where it always was", p.calls.length && p.calls.every((x) => !x.includes("samina")), p.calls);
  await p.reload(); await ready(p); ok("it asks once", !(await p.locator(".who").count()));

  p.calls.length = 0; await p.mouse.click(220, 930); await p.getByRole("button", { name: "More" }).click(); await p.getByRole("button", { name: /Reading as Muhammad/ }).scrollIntoViewIfNeeded(); await wait(p, 350); await shot(p, "more"); await p.getByRole("button", { name: /Reading as Muhammad/ }).click(); await wait(p, 350); await shot(p, "switch");
  const was = await p.evaluate(() => localStorage.getItem("quran.v1")); await Promise.all([p.waitForNavigation(), p.getByRole("button", { name: "Switch to Samina" }).click()]); await ready(p);
  ok("Samina starts with nothing of Muhammad's", await p.evaluate(() => __t.pager.n === 1 && __t.get("set:hide") === 0 && !__t.get("grade:madina:77") && !__t.get("bm:2:255")));
  await p.evaluate(() => { __t.set("grade:madina:9", { g: 2, at: Date.now() }); __t.set("set:hide", 70); __t.go(9); }); await wait(p, 900);
  ok("Samina's marks go to a place of their own", (await data(p, "quran.samina.v1"))["grade:madina:9"]?.[0].g === 2); ok("Muhammad's aren't touched", (await p.evaluate(() => localStorage.getItem("quran.v1"))) === was);
  ok("Samina only reaches Samina's backup", p.calls.length && p.calls.filter((x) => x.includes("samina")).length && p.calls.at(-1) === "/api/samina/me", p.calls);
  await p.mouse.click(220, 930); await p.getByRole("button", { name: "More" }).click(); await p.getByRole("button", { name: /^Backup/ }).click(); await wait(p, 500); await shot(p, "backup"); ok("the backup sheet says whose it is", await p.getByRole("heading", { name: "Samina's backup" }).count());
  await p.getByRole("button", { name: "Back" }).click(); await p.getByRole("button", { name: /Reading as Samina/ }).click(); await Promise.all([p.waitForNavigation(), p.getByRole("button", { name: "Switch to Muhammad" }).click()]); await ready(p);
  ok("switching back brings it all back", await p.evaluate(() => __t.pager.n === 42 && __t.get("set:hide") === 40 && __t.get("grade:madina:77").g === 3 && !__t.get("grade:madina:9")));
}
{ // Samina's new phone
  const p = await phone(); await p.goto(U); await p.getByRole("button", { name: "I'm Samina" }).click(); await ready(p); await wait(p, 600);
  ok("a new phone opens at the first page, with IndoPak, tajweed and ash-Shuraim", await p.evaluate(() => __t.pager.n === 1 && __t.get("set:layout") === "indopak" && __t.get("set:tajweed") === true && __t.get("set:reciter") === "q10")); ok("nothing is kept under Muhammad's name", await p.evaluate(() => localStorage.getItem("quran.v1") === null && localStorage.getItem("quran.rev") === null));
  await p.evaluate(() => __t.set("set:look", "night")); await wait(p, 300); await p.reload({ waitUntil: "commit" }); await p.waitForSelector("#phone", { state: "attached" }); ok("dark from the first moment, by Samina's own setting", await p.evaluate(() => document.documentElement.dataset.theme === "night"));
}
for (const [W, H] of [[375, 667], [1366, 680]]) { const p = await phone({ viewport: { width: W, height: H }, hasTouch: W < 600 }); await p.goto(U); await p.getByText("Are you").waitFor(); await wait(p, 400); await shot(p, `${W}`); ok(`fits ${W} by ${H}`, await p.evaluate(() => { const r = document.querySelector("#phone").getBoundingClientRect(); return [...document.querySelectorAll(".who > *")].every((e) => { const q = e.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1 && q.top >= r.top && q.bottom <= r.bottom + 1 && e.scrollWidth <= e.clientWidth + 1; }); })); }
console.log(bad ? bad + " FAILED" : "all passed"); await b.close(); s.close();
