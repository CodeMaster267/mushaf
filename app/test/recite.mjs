// Reciting on the page with a stand-in listener that "hears" exactly what the test says. The real listener is tested on the deployed site's files with recordings.
import { serve, chromium } from "./shot.mjs"; import fs from "node:fs";
const s = await serve(8131), b = await chromium.launch(); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, v ? "" : x); };
const dark = process.argv[2] === "night", c = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, colorScheme: dark ? "dark" : "light", hasTouch: true }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", (e) => ok("no errors", false, e.stack));
fs.mkdirSync("test/shots", { recursive: true }); const shot = (n) => p.screenshot({ path: `test/shots/recite-${n}${dark ? "-night" : ""}.png` });
await p.goto("http://localhost:8131/"); await p.addStyleTag({ content: "#safe{padding:59px 0 34px!important}:root{--sat:59px!important;--sab:34px!important}" }); await p.waitForFunction(() => window.__t?.app.page); await p.evaluate(() => __t.pager.size());
const chunk = fs.readdirSync("dist/c").find((f) => f.startsWith("listen-"));
await p.evaluate(async (chunk) => {
  const real = await import("/c/" + chunk), { forms } = await real.reference();
  window.said = ""; window.ref = forms; window.buzzes = 0; navigator.vibrate = () => (window.buzzes++, true);
  __t.R.use({ describe: real.describe, recite(o) {
    const P = new real.Passage(o.layout, forms, o.start); let next = o.first; const more = async () => { while (P.wantsMore && next <= o.count) P.add(await o.page(next++)); };
    const L = { get heard() { return window.said; }, get sounds() { return [...window.said].map((p, i) => ({ p, start: i, end: i + 1 })); }, margin: () => 99, vowels: () => [], slip: (f, from, to) => (window.slipAt && from <= window.slipAt && to > window.slipAt ? { vowels: [], letter: { kind: "letter", at: 0, expected: "ن", heard: "ي", score: 9 } } : { vowels: [] }) };
    window.P = P; window.tick = async (done) => { await more(); P.check(L, new Map(), done); o.onChange(P); };
    more().then(() => o.onLive()); return { stop: async () => { await window.tick(true); return P; } };
  } });
  window.words = async (from, to) => { const out = []; let n = __t.B.pageOf(...from); for (; n <= __t.B.count(); n++) { const pg = await __t.B.loadPage(n); for (const w of pg.words) if (w.a > 0 && w.w >= 0) { const g = __t.B.gid(w.s, w.a); if (g >= __t.B.gid(...from) && g <= __t.B.gid(...to)) out.push([`${w.s}:${w.a}:${w.w + 1}`, n, w.i]); if (g > __t.B.gid(...to)) return out; } } return out; };
}, chunk);
const say = (list) => p.evaluate(async (list) => { for (const k of list) { said += k.includes(":") ? ref(k)[0] : k; await tick(); } await tick(); await new Promise((r) => setTimeout(r, 250)); }, list);
const count = () => p.evaluate(() => [...P.mistakes].map((x) => [x.word.key, x.kind]));
const hiddenNow = () => p.evaluate(() => __t.app.page.words.filter((w) => w.a > 0 && w.w >= 0 && __t.R.active.mask(__t.app.page, w) >= 1).length);
const start = (s, a) => p.evaluate(([s, a]) => __t.R.begin([s, a]).then(() => new Promise((r) => setTimeout(r, 500))), [s, a]);
const tap = (n) => p.getByRole("button", { name: n, exact: true }).click();

await p.mouse.click(220, 700); await p.waitForTimeout(400); await shot("dock"); await tap("Recite"); await p.waitForTimeout(400); await shot("sheet"); await tap("Start"); await p.waitForTimeout(700);
ok("everything is hidden to begin with", (await hiddenNow()) > 20); await shot("start");
let W = await p.evaluate(() => words([1, 1], [1, 7])); await say(W.slice(0, 9).map((x) => x[0])); await shot("some"); const h = await hiddenNow(); ok("words appear as they're said", h > 0 && h < W.length - 6, h); ok("no marks when right", !(await count()).length);
await say(W.slice(9).map((x) => x[0])); await tap("Finish"); await p.getByText("You recited").waitFor(); await p.waitForTimeout(400); await shot("clean"); ok("a clean surah has no mistakes", await p.getByText("No mistakes found").count()); ok("no buzz when right", (await p.evaluate(() => buzzes)) === 0);
const key = () => p.evaluate(() => Object.keys(JSON.parse(localStorage["quran.v1"])).filter((k) => /^(grade|quiz)/.test(k)).length); ok("results change no marks of theirs", (await key()) === 0); await tap("Done"); await p.waitForTimeout(400); ok("the page is given back", await p.evaluate(() => !__t.R.active && !document.querySelector(".bar")));

// Mistakes of each kind, on a full page.
await p.evaluate(() => { said = ""; }); await start(2, 6); W = await p.evaluate(() => words([2, 6], [2, 20])); let k = W.map((x) => x[0]);
await say([...k.slice(0, 8), ...k.slice(9, 14), "قaمaرuن", ...k.slice(15, 24), "شaمسuنكaبīرaتuن", ...k.slice(24, 40)]); const m = await count();
ok("missed, wrong and extra words are marked", JSON.stringify(m) === JSON.stringify([[k[8], "missed"], [k[14], "wrong"], [k[23], "added"]]), JSON.stringify(m)); ok("one buzz for each", (await p.evaluate(() => buzzes)) === 3, await p.evaluate(() => buzzes)); await shot("marks");
await p.evaluate(() => { window.slipAt = said.length + 3; }); await say(k.slice(40, 50)); ok("a slip is only a maybe", (await count()).at(-1)?.[1] === "maybe"); await shot("maybe");
const n0 = await p.evaluate(() => __t.app.n); await say(k.slice(50)); const n1 = await p.evaluate(() => __t.app.n); ok("the page turns with the reader", n1 > n0, `${n0} ${n1}`); await p.waitForTimeout(500); await shot("turned");
await tap("Finish"); await p.getByText("You recited").waitFor(); await p.waitForTimeout(500); await shot("results"); ok("results list them all", (await p.locator(".sheet .opt").count()) === 4); await p.locator(".sheet .opt").first().click(); await p.waitForTimeout(800); await shot("review"); ok("a result opens its page", (await p.evaluate(() => __t.app.n)) === W[8][1]);
const box = await p.evaluate(([i]) => { const g = __t.geo(__t.app.page), w = __t.app.page.words[i], b = __t.B.boxOf(g, w); return [b.x + b.w / 2, b.y + b.h / 2]; }, [W[14][2]]); await p.mouse.click(...box); await p.waitForTimeout(500); await shot("why"); ok("tapping a mark says why", await p.getByRole("heading", { name: "Wrong word" }).count()); await p.getByRole("button", { name: "Close" }).last().click(); await p.waitForTimeout(350); await p.evaluate(() => __t.R.active && document.querySelector('.bar [aria-label=Close]').click()); await p.waitForTimeout(300);

// Read on, then gone back, as reciters do at a pause.
await p.evaluate(() => { said = ""; slipAt = 0; }); await start(2, 14); k = (await p.evaluate(() => words([2, 14], [2, 16]))).map((x) => x[0]); { const i = k.indexOf("2:14:7"); await say([...k.slice(0, i + 5), ...k.slice(i, i + 5), ...k.slice(i + 5)]); } ok("going back over words isn't a mistake", !(await count()).length, JSON.stringify(await count())); await p.evaluate(() => document.querySelector(".bar [aria-label=Close]")?.click()); await p.evaluate(() => __t.R.stop?.());
await tap("Finish"); await p.getByText("You recited").waitFor(); await tap("Done"); await p.waitForTimeout(400);

// Tests that listen: a made quiz, then the two on-page ones.
const note = (k) => p.evaluate((k) => __t.get(k), k), quizzes = [{ id: "t1", title: "Listening quiz", questions: [{ type: "recite", ayah: [78, 1], count: 3 }, { type: "recite", ayah: [78, 10], count: 1 }] }];
await p.evaluate((q) => localStorage.setItem("quran.quizzes", JSON.stringify(q)), quizzes); await p.evaluate(() => { said = ""; __t.S.quizzes.length = 0; }); await p.evaluate((q) => __t.S.quizzes.push(...q), quizzes);
const test = async () => { await p.evaluate(() => __t.Q.home()); await p.waitForTimeout(400); };
await test(); await p.getByText("Listening quiz").click(); await p.waitForTimeout(600); await shot("quiz"); ok("can be answered without the microphone", await p.getByRole("button", { name: "Show", exact: true }).count()); await tap("Recite"); await p.waitForTimeout(800); await shot("quiz-listen");
ok("only the ayah asked about shows", (await p.evaluate(() => { const g = __t.app.page; return g.words.filter((w) => w.a > 0 && w.w >= 0 && __t.R.active.mask(g, w) < 1).every((w) => w.s === 78 && w.a === 1); })));
k = (await p.evaluate(() => words([78, 2], [78, 4]))).map((x) => x[0]); await say(k); await p.getByRole("heading", { name: "Right" }).waitFor(); await p.waitForTimeout(400); await shot("quiz-right"); ok("it stops by itself and says right", true);
await tap("Next"); await p.waitForTimeout(500); ok("a right answer is kept", (await note("quiz:78:1"))?.ok === 1); ok("then asks the next question", await p.getByText("2 of 2").count());
await p.evaluate(() => { said = ""; }); await tap("Recite"); await p.waitForTimeout(700); await tap("Cancel").catch(() => p.locator(".bar [aria-label=Close], .bar button").first().click()); await p.waitForTimeout(700);
if (await p.getByText("Try again, or look").count()) { ok("nothing heard says so", true); await tap("Try again"); await p.waitForTimeout(700); } else { await tap("Recite"); await p.waitForTimeout(700); }
k = (await p.evaluate(() => words([78, 11], [78, 12]))).map((x) => x[0]); await say([k[0], "قaمaرuن", ...k.slice(2)]); await p.getByRole("heading", { name: "1 to check" }).waitFor(); await p.waitForTimeout(400); await shot("quiz-wrong"); await tap("Next"); await p.waitForTimeout(500); ok("a wrong answer is kept", (await note("quiz:78:11"))?.miss === 1, JSON.stringify(await note("quiz:78:11"))); ok("the score counts both", await p.getByText("1 of 2 right").count()); await tap("Done"); await p.waitForTimeout(300);
await p.getByRole("button", { name: "Close" }).last().click(); await p.waitForTimeout(400); await p.evaluate(() => { said = ""; __t.set("set:scope", "page"); __t.go(5); }); await p.waitForTimeout(500);
await test(); await p.getByText("What comes next").first().click(); await p.waitForTimeout(600); await shot("next"); await tap("Recite"); await p.waitForTimeout(800); { const at = await p.evaluate(() => __t.R.active.start); k = (await p.evaluate((a) => words(a, a), at)).map((x) => x[0]); await say(k); await p.getByRole("heading", { name: "Right" }).waitFor(); await tap("Count as missed"); await p.waitForTimeout(600); ok("the reader has the last word", (await note(`quiz:${at[0]}:${at[1]}`))?.miss >= 1); }
await tap("End the test"); await p.evaluate(() => { said = ""; }); await test(); await p.getByText("Carry on from here").first().click(); await p.waitForTimeout(600); await shot("carry"); await tap("Recite"); await p.waitForTimeout(800); { const at = await p.evaluate(() => __t.R.active.start); k = (await p.evaluate((a) => words(a, a), at)).map((x) => x[0]); await say(k); await tap("Finish"); await p.getByRole("heading", { name: "Right" }).waitFor(); ok("may stop when they like", true); await tap("Next"); await p.waitForTimeout(500); ok("and gets another", await p.getByRole("heading", { name: "Carry on from here" }).count()); }
await p.getByRole("button", { name: "Close" }).last().click(); await p.waitForTimeout(400);
// The kinds that name an ayah to recite: nothing on the page may give it away, and a marked word is kept.
await p.evaluate(() => { said = ""; __t.S.quizzes.push({ id: "t2", title: "Aloud", questions: [{ type: "before", ayah: [78, 12] }, { type: "gaps", ayah: [78, 10], hide: 50 }] }); });
await test(); await p.getByText("Aloud").click(); await p.waitForTimeout(600); await tap("Recite"); await p.waitForTimeout(800); await shot("before-listen"); ok("the ayah before isn't given away", (await p.evaluate(() => { const g = __t.app.page; return g.words.every((w) => !(w.a > 0 && w.w >= 0) || __t.R.active.mask(g, w) === 1); })) && (await p.getByText("Recite the ayah before").count()));
k = (await p.evaluate(() => words([78, 11], [78, 11]))).map((x) => x[0]); await say([k[0], "قaمaرuن", ...k.slice(2)]); await p.getByRole("heading", { name: "1 to check" }).waitFor(); await tap("Next"); await p.waitForTimeout(600); { const l2 = await p.evaluate(() => Object.entries(JSON.parse(localStorage["quran.v1"])).filter(([k]) => k.startsWith("log:")).map(([, v]) => v[0].at(-1))[0]); ok("the marked word is kept", l2?.k === "what_comes_before" && l2.a === 11 && !l2.ok && l2.w?.[0].join() === "78,11,1", JSON.stringify(l2)); }
await p.evaluate(() => { said = ""; }); await tap("Recite"); await p.waitForTimeout(800); k = (await p.evaluate(() => words([78, 10], [78, 10]))).map((x) => x[0]); await say(k); await p.getByRole("heading", { name: "Right" }).waitFor(); ok("an ayah with gaps can be recited", true); await tap("Next"); await p.waitForTimeout(500); ok("and it ends", await p.getByText("Finished. 1 of 2 right.").count()); await tap("Done"); await p.waitForTimeout(300); await p.getByRole("button", { name: "Close" }).last().click(); await p.waitForTimeout(400);

// Across surahs, with the basmalah in between, a long way, on each mushaf: nothing may be marked.
for (const l of ["indopak", "madani", "uthmani"]) for (const [a, z] of [[[108, 1], [114, 6]], [[37, 125], [37, 134]], [[72, 13], [72, 20]], [[15, 4], [15, 12]], [[2, 255], [2, 264]]]) {
  await p.evaluate((l) => { slipAt = 0; said = ""; __t.set("set:layout", l); }, l); await start(...a); W = await p.evaluate(([a, z]) => words(a, z), [a, z]); const seen = new Set(); k = [];
  for (const [x] of W) { const [s, y, w] = x.split(":").map(Number); if (y === 1 && w === 1 && s !== a[0]) k.push("بiسمiلāهiرaحمāنiرaحīم"); for (const n of l === "indopak" && s === 37 && y === 130 && w === 3 ? [3, 4] : l === "indopak" && s === 72 && y === 16 ? [w < 3 ? 1 : w - 1] : [w]) { const q = `${s}:${y}:${n}`; if (!seen.has(q)) { seen.add(q); k.push(q); } } }
  const t = Date.now(); const r = await p.evaluate(async (k) => { let slow = 0, marks = 0; for (const x of k) { said += x.includes(":") ? ref(x)[0] : x; const t = performance.now(); await tick(); slow = Math.max(slow, performance.now() - t); marks = Math.max(marks, P.mistakes.length); } await tick(true); return [marks, P.mistakes.length, P.all.filter((x) => x.said).length, P.base, Math.round(slow), P.mistakes.slice(0, 3).map((x) => [x.word.key, x.kind, x.heard])]; }, k);
  console.log('   ', Date.now() - t, 'ms for', k.length, 'words, slowest check', r[4]);
  ok(`${l} ${a.join(":")} to ${z.join(":")} is clean`, r[0] === 0 && r[2] === seen.size, JSON.stringify([...r, seen.size])); if (r[4] > 150) console.log("slow check", r[4], "ms");
}
await p.evaluate(() => __t.set("set:layout", "indopak"));
console.log(bad ? `${bad} FAILED` : "all passed"); await b.close(); s.close();
