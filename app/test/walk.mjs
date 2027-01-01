// Opens every screen at iPhone Pro Max size with stand-in network answers, taking a picture of each.
import { serve, chromium } from "./shot.mjs"; import fs from "node:fs";
const s = await serve(process.argv[2] === "night" ? 8127 : 8124), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
export const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 1, colorScheme: process.argv[2] === "night" ? "dark" : "light", hasTouch: true });
const p = await ctx.newPage(); let errs = 0; p.setDefaultTimeout(4000);
p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && (errs++, console.log("console:", m.text()))); p.on("pageerror", (e) => (errs++, console.log("ERR", e.stack)));
const I = JSON.parse(fs.readFileSync("dist/data/index.json"));
const wav = (sec) => { const n = sec * 8000, b = Buffer.alloc(44 + n, 128); b.write("RIFF"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); return b; };
const J = (r, d) => r.fulfill({ json: d, headers: { "access-control-allow-origin": "*" } });
await ctx.route(/api\.quran\.com.*translations\/\d+/, (r) => J(r, { translations: Array.from({ length: 6236 }, (_, i) => ({ text: `Stand-in translation for ayah ${i + 1}, long enough to wrap over a couple of lines on the phone.<sup foot_note=1>1</sup>` })) }));
await ctx.route(/api\.quran\.com.*resources\/translations/, (r) => J(r, { translations: [{ id: 20, name: "Saheeh International", author_name: "Saheeh International", language_name: "english" }, { id: 203, name: "x", author_name: "", language_name: "english" }, { id: 234, name: "Fatah Muhammad Jalandhari", author_name: "Fatah Muhammad Jalandhari", language_name: "urdu" }] }));
await ctx.route(/api\.quran\.com.*recitations/, (r) => { const c = +new URL(r.request().url()).searchParams.get("chapter_number"); J(r, { audio_files: Array.from({ length: I.surahs[c - 1][3] }, (_, i) => ({ verse_key: `${c}:${i + 1}`, url: `X/${c}-${i + 1}.mp3`, segments: Array.from({ length: 6 }, (_, k) => [k, k + 1, k * 150, k * 150 + 140]) })) }); });
await ctx.route(/jsdelivr/, (r) => J(r, { quran: Array.from({ length: 6236 }, (_, i) => ({ text: `Clear stand-in ${i + 1}` })) }));
await ctx.route(/verses\.quran\.com|everyayah/, (r) => r.fulfill({ body: wav(1), contentType: "audio/wav" }));
export const wait = (t = 450) => p.waitForTimeout(t); const out = `test/shots/${process.argv[2] === "night" ? "n-" : ""}`;
const shot = async (n) => { await wait(); await p.screenshot({ path: `${out}${n}.png` }); };
const tap = (t) => p.getByRole("button", { name: t }).first().click();
const page = async (n) => { await p.evaluate((n) => __t.go(n), n); await wait(500); };
await p.addInitScript(() => addEventListener("DOMContentLoaded", () => document.head.insertAdjacentHTML("beforeend", "<style>#safe{padding:59px 0 34px!important}:root{--sat:59px!important;--sab:34px!important}</style>")));
await p.goto("http://localhost:" + (process.argv[2] === "night" ? 8127 : 8124) + "/"); await wait(700);
export { p, shot, tap, page, b, s };
if (process.argv[1].endsWith("walk.mjs")) {
  await page(3); await p.mouse.click(220, 930); await shot("dock");
  await tap("Smooth"); await tap("Hide"); await p.locator("input[type=range]").fill("40"); await shot("hide"); await tap("Close");
  await p.mouse.move(300, 400); await p.mouse.down(); await wait(500); await p.mouse.up(); await shot("menu");
  await tap("Translation"); await shot("tr"); await tap("Choose translations"); await shot("trpick"); await tap("Close");
  await p.evaluate(() => { __t.set("set:hide", 0); __t.go(4); }); await wait();
  const hold = async (x, y) => { await p.mouse.move(x, y); await p.mouse.down(); await wait(500); await p.mouse.up(); await wait(); };
  await hold(300, 400); await p.locator(".menu .top").click(); await wait(); for (let i = 0; i < 6 && !(await p.getByRole("button", { name: /Root appears/ }).count()); i++) { await tap("Next word"); await wait(200); } await shot("word"); await tap(/Root appears/); await shot("root"); await tap("Close");
  await p.evaluate(() => __t.goAyah ? 0 : __t.go(__t.B.pageOf(2, 6), { s: 2, a: 6 })); await wait(); await hold(400, 110); await tap("Similar"); await shot("similar"); await tap("Close");
  await p.mouse.click(220, 930); await tap("Listen"); await shot("listen"); await p.getByRole("button", { name: /Shuraim/ }).click(); await shot("reciter"); await tap("Back"); await tap("Play"); await wait(500); await shot("playing"); await tap("Stop");
  for (const [t, n] of [["Go to", "goto"], ["More", "more"], ["Quizzes", "test"]]) { await wait(); await p.mouse.click(220, 930); await wait(); await tap(t); await shot(n); await tap("Close"); await wait(); }
  await p.mouse.click(220, 930); await wait(); await tap("Go to"); await p.getByRole("radio", { name: "Page" }).click(); await p.locator("input.f").fill("250"); await shot("gotopage"); await tap("Open page"); await wait();
  await p.mouse.click(220, 930); await wait(); await tap("Jump by voice"); await shot("voice"); await tap("Close"); await wait();
  const t = async (n, f) => { await p.mouse.click(220, 930); await wait(); await tap("Quizzes"); await wait(); await tap(n); await wait(600); await f(); };
  await t("What comes next", async () => { await shot("q-next"); await tap("Show"); await shot("q-next2"); await tap("Got it"); await wait(); await tap("End the test"); await wait(400); await tap("Close"); await wait(400); });
  await t("Carry on from here", async () => { await shot("q-carry"); await tap("Check on the page"); await shot("q-carry2"); await tap("End the test"); await wait(400); await tap("Close"); await wait(400); });
  await t("Which page is it on", async () => { await p.locator("input.f").fill("300"); await tap("Check"); await shot("q-which"); await tap("Close"); await wait(); });
  await t("Similar ayahs", async () => { await shot("q-similar"); await p.locator(".opt").first().click(); await shot("q-similar2"); await tap("Close"); await wait(); });
  await p.mouse.click(220, 930); await wait(); await tap("More"); await wait(); await tap("Your pages"); await wait(); await tap("I know this juz"); await shot("pages"); await tap("Back"); await wait(); await tap("Report a bug"); await shot("report"); await tap("Back"); await tap("Backup"); await shot("backup"); await tap("Close");
  for (const l of ["madani", "uthmani"]) { await p.evaluate((l) => { __t.set("set:layout", l); __t.H.forgetAll(); __t.pager.redraw(); }, l); await page(3); await shot(l); }
  console.log("errors", errs); await b.close(); s.close();
}
