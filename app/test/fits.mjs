// Nothing in a question or a sheet spills out of its button or can be dragged sideways, on every width an iPhone has, in all three mushafs. Run with: node test/fits.mjs [shots]
import { serve, chromium } from "./shot.mjs"; import fs from "node:fs";
import { prepare, make, TYPES } from "../worker/quizmaker.js";
const J = (n) => JSON.parse(fs.readFileSync(new URL(`../public/data/${n}.json`, import.meta.url))), d = prepare(J("text/hafs"), J("similar"), J("index"));
const s = await serve(8146), b = await chromium.launch(); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; if (!v || !String(n).startsWith(" ")) console.log(v ? "ok  " : "FAIL", n, v ? "" : JSON.stringify(x)); };
const asks = TYPES.flatMap((type) => ["2:255", "2:8", "18:1", "3:190", "2:62", "4:23", "26:105", "55:14"].map((ayah) => make(d, [{ type, ayah }]).questions?.[0]).filter(Boolean).slice(0, 3)); fs.mkdirSync("test/shots", { recursive: true });
/** What sticks out of the sheet or of its own button, or is drawn squeezed. */
const out = () => { const l = [], B = document.querySelector(".sheet.in .body"); if (!B) return ["no sheet"]; if (B.scrollWidth > B.clientWidth) l.push(`the sheet is ${B.scrollWidth} wide and ${B.clientWidth} fit`); B.scrollLeft = 50; if (B.scrollLeft) l.push("it can be dragged sideways"); B.scrollLeft = 0;
  for (const c of B.querySelectorAll("canvas")) { const r = c.getBoundingClientRect(), box = c.closest("button,.tile,.line,.tray"), o = (box || B).getBoundingClientRect(); if (!r.width) continue; if (r.left < o.left - 0.5 || r.right > o.right + 0.5 || (box && (r.top < o.top - 8 || r.bottom > o.bottom + 8))) l.push(["spills", ...[r.left, r.right, o.left, o.right].map(Math.round)]); const k = r.width / r.height / (c.width / c.height); if (Math.abs(k - 1) > 0.02) l.push(["squeezed", +k.toFixed(2)]); } return [...new Set(l.map(String))]; };
for (const w of [360, 375, 393, 402, 430, 440]) for (const layout of w === 393 || w === 440 ? ["indopak", "madani", "uthmani"] : ["indopak"]) {
  const c = await b.newContext({ viewport: { width: w, height: 852 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, serviceWorkers: "block" }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => ok("no errors", false, e.stack));
  await p.goto("http://localhost:8146/"); await p.waitForFunction(() => window.__t?.app.page); if (layout !== "indopak") { await p.evaluate((l) => __t.set("set:layout", l), layout); await p.reload(); await p.waitForFunction(() => window.__t?.app.page); } const before = bad;
  for (const [i, q] of asks.entries()) {
    await p.evaluate(([i, q]) => { __t.S.quizzes.length = 0; __t.S.quizzes.push({ id: "f" + i, title: "Fits", questions: [q] }); __t.Q.home(); }, [i, q]); await p.getByText("Fits").first().click(); await p.waitForFunction(() => document.querySelector(".sheet.in .place")); await p.waitForTimeout(120);
    const l = await p.evaluate(out); ok(` ${w} ${layout} ${q.type} ${q.ayah}`, !l.length, l); if (process.argv[2] === "shots") await p.screenshot({ path: `test/shots/fits-${w}-${q.type}-${i}.png` });
    const show = p.getByRole("button", { name: "Show", exact: true }); if (await show.count()) { await show.click(); await p.waitForTimeout(150); const m = await p.evaluate(out); ok(` ${w} ${layout} ${q.type} ${q.ayah}, shown`, !m.length, m); }
  }
  for (const [n, f] of [["an ayah's translation", () => __t.sheets.trSheet(2, 255)], ["similar ayahs", () => __t.sheets.similarSheet(2, 8)], ["Listen", () => __t.sheets.listenSheet({ from: 262, to: 263, w0: 4, w1: 6 })], ["Which page", () => __t.sheets.which()], ["Similar test", () => __t.sheets.similar()]]) { await p.evaluate(`(${f})()`); await p.waitForTimeout(500); const l = await p.evaluate(out); ok(` ${w} ${layout} ${n}`, !l.length, l); }
  ok(`${w} wide, ${layout}: ${asks.length} questions and 5 sheets`, bad === before); await c.close();
}
console.log(bad ? bad + " FAILED" : "all passed"); await b.close(); s.close();
