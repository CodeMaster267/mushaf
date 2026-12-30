// Recite from memory on the page: words appear as they're said, and mistakes are marked. The judging is in recite/.
import * as B from "./book.js";
import * as H from "./hide.js";
import { app, go, showBar, paint, GRADES } from "./main.js";
import { get, grade, setGrade } from "./state.js";
import { buzz, ready as buzzer } from "./buzz.js";
import { el, btn, sheet, closeSheet, sheetOpen, toast, icon } from "./ui.js";
export const ready = location.hostname === "localhost"; // shown to everyone once it has passed its tests with real recordings
export let active = null; // {mask, tap, mistake, now}: the page belongs to the recitation
let run, passage, shown, peeks, follow, live, told, describe, module, lock, ui;

/** For tests: another listener in place of the real one. */
export const use = (m) => (module = Promise.resolve(m));
export const warm = () => (module ??= import("./recite/listen.js").catch(() => { module = null; }));
const at = (p, w) => `${p.n}:${w.i}`;
const fade = (t) => Math.max(0, 1 - (performance.now() - t) / 180);
const kindOf = (p, w) => { const e = passage?.cell(p.n, w.i); return e && marks.get(e.i); };
let marks = new Map();

export async function begin(start, feed) {
  buzzer(); // sound has to be allowed inside the tap
  closeSheet(true); await stopQuietly();
  const [s, a] = start, first = B.pageOf(s, a), hide = get("set:recite"), g0 = B.gid(s, a), layout = get("set:layout");
  passage = null; shown = new Map(); marks = new Map(); peeks = 0; told = new Set(); follow = first; live = false;
  active = {
    start, layout,
    mask(p, w) {
      if (B.gid(w.s, w.a) < g0 || hide === "none") return 0;
      const t = shown.get(at(p, w)); if (t != null) return fade(t);
      return hide === "all" ? 1 : H.amount(p, w);
    },
    tap(p, w) {
      if (active.mask(p, w) >= 1) { shown.set(at(p, w), performance.now()); if (live) peeks++; return true; }
      const e = passage?.cell(p.n, w.i), x = e && passage.all.find((y) => y.word === e); if (x && (marks.has(e.i) || !live)) one(x);
      return false;
    },
    mistake: kindOf,
    now(p) { const e = live && passage?.at >= 0 && passage.words[passage.at]; return e && e.page === p.n && hide !== "all" ? { s: e.s, a: e.a, w: e.w } : null; },
  };
  go(first); bar("Getting ready", "", btn("Cancel", stopQuietly, "b"));
  const m = await warm(); if (!active) return;
  if (!m) return failed();
  describe = m.describe;
  run = m.recite({
    start, layout, first, count: B.count(), page: (n) => B.loadPage(n, layout), feed,
    onStatus: (t) => ui?.text(t),
    onLive: () => { live = true; bar("Listening", "Recite when you're ready", btn("Finish", finish, "b main")); awake(); paint(); },
    onLevel: (db) => ui?.level(Math.max(0, Math.min(1, (db + 60) / 50))),
    onChange: update, onError: failed,
  });
}
function update(x) {
  if (!active) return; passage = x;
  const t = performance.now(); let fresh = false;
  for (const [cell, e] of x.cells) { if (e.i > x.at || shown.has(cell)) continue; const y = x.judged(e.i); if (y && (y.said || y.sure)) { shown.set(cell, t); fresh = true; } }
  marks = new Map(x.mistakes.map((y) => [y.word.i, y.kind])); const n = marks.size;
  if (live) { const news = [...marks.keys()].filter((i) => !told.has(i)); if (news.length) { news.forEach((i) => told.add(i)); if (get("set:buzz")) buzz(); ui?.pulse(); } }
  if (live && x.at >= 0) ui?.note(n ? `${n} to check` : "No mistakes so far");
  paint(fresh ? 200 : 0);
  const page = x.words[x.at]?.page; // turn with the reader, unless they've gone elsewhere
  if (live && page && page !== follow) { if (app.n === follow && !sheetOpen()) go(page, { animate: true }); follow = page; }
}
async function finish() {
  if (!run) return; const r = run; run = null; live = false; bar("Checking the last words", "");
  let x; try { x = await r.stop(); } catch (e) { return failed(e); } finally { asleep(); }
  if (!active) return;
  if (!x || x.at < 0) { end(); return sheet("Recite", [el("p", {}, "That didn't match the ayahs from where you started. Check the starting ayah and try again.")]); }
  update(x); for (const c of x.cells.keys()) if (!shown.has(c)) shown.set(c, performance.now()); paint(200);
  const n = marks.size; bar(n ? `${n} to check` : "No mistakes found", n ? "Tap a marked word to see why" : "", btn("Results", results, "b main")); results();
}
/** Ends without results. */
async function stopQuietly() { const r = run; run = null; end(); if (r) await r.stop().catch(() => {}); }
function end() { active = passage = null; live = false; marks = new Map(); ui = null; showBar(null); asleep(); }
function failed(e) {
  if (e) console.warn(e); run = null; end();
  sheet("Recite", [el("p", {}, e?.reason === "denied" ? "The microphone is blocked. Allow it for this app in your settings, then try again." : navigator.onLine ? "Listening didn't start or was cut off. Try again." : "This needs a connection the first time.")]);
}
function bar(text, note, ...buttons) {
  const b = el("b", {}, text), s = el("small", { class: "num" }, note), l = el("i", {});
  showBar({ el: el("div", { class: "bar" }, el("span", { class: "level" }, l), el("span", { class: "grow", role: "status" }, b, s), ...buttons, !live && run == null && el("button", { type: "button", class: "ib", "aria-label": "Close", onclick: stopQuietly }, icon("close"))) });
  ui = { text: (t) => (b.textContent = t), note: (t) => s.textContent !== t && (s.textContent = t), pulse: () => { const e = b.parentNode; e.classList.remove("pulse"); e.offsetWidth; e.classList.add("pulse"); }, level: (v) => (l.style.transform = `scaleX(${v})`) };
}

/* ---------- results ---------- */
function detail(x) { const d = describe(x); return [el("span", { class: `tag ${x.kind === "maybe" ? "maybe" : ""}` }, d.title), el("small", { class: "num" }, B.ref(x.word.s, x.word.a)), d.why && el("small", {}, d.why), d.heard && el("small", {}, "Heard: ", el("bdi", { lang: "ar", style: "font-size:18px" }, d.heard))]; }
async function one(x) {
  const c = await B.ayahCanvas(x.word.s, x.word.a, 370, { em: 25, mark: [x.word.w, x.word.w + 1] }).catch(() => null);
  if (!active) return; sheet(x.kind ? describe(x).title : B.ref(x.word.s, x.word.a), [x.kind ? el("div", {}, detail(x).slice(1)) : el("p", {}, "This word wasn't marked."), c], { dim: false });
}
function results() {
  if (!passage) return; const x = passage, said = x.all.filter((y) => y.said), a = said[0].word, z = said.at(-1).word, bad = x.mistakes;
  const list = el("div", {}, bad.map((y) => { const b = el("button", { type: "button", class: "opt", onclick: () => { closeSheet(); go(y.word.page, { s: y.word.s, a: y.word.a }); } }, el("span", { class: "word" }, el("span", { class: "grow" }, detail(y)))); B.ayahCanvas(y.word.s, y.word.a, 200, { one: y.word.w, em: 34 }).then((c) => b.firstChild.append(c)).catch(() => {}); return b; }));
  const pages = [...new Set(said.map((y) => y.word.page))];
  const rate = (n) => { const box = el("div", { class: "grades", role: "group", "aria-label": `How well you know page ${n}` }), fill = () => box.replaceChildren(...[3, 2, 1].map((v) => el("button", { type: "button", class: `g${v} ${grade(n) === v ? "on" : ""}`, "aria-pressed": String(grade(n) === v), onclick: () => { setGrade(n, grade(n) === v ? null : v); fill(); } }, GRADES[v]))); fill(); return el("div", {}, el("p", { class: "lab num", style: "margin:0" }, `Page ${n}`), box); };
  sheet(bad.length ? `${bad.length} to check` : "No mistakes found", [
    el("p", { class: "num" }, `You recited ${B.ref(a.s, a.a)}${z.s !== a.s ? ` to ${B.ref(z.s, z.a)}` : z.a !== a.a ? ` to ${z.a}` : ""}.${peeks ? ` You uncovered ${peeks} ${peeks === 1 ? "word" : "words"}.` : ""}`),
    bad.length > 0 && list, el("div", { class: "gap" }, el("p", { class: "lab" }, "How well do you know it?"), pages.map(rate)),
    el("div", { class: "pair" }, btn("Again", () => begin(active.start), "b"), btn("Done", () => { closeSheet(); end(); }, "b main")),
    el("small", {}, "It can miss a mistake, and it marks about 1 right word in 100."),
  ], { tall: bad.length > 2 });
}

/* ---------- the phone ---------- */
async function awake() { try { lock = await navigator.wakeLock?.request("screen"); if (!live) asleep(); } catch {} }
function asleep() { lock?.release().catch(() => {}); lock = null; }
document.addEventListener("visibilitychange", () => { if (document.hidden && run) live ? finish() : stopQuietly(); }); // iPhone cuts the microphone off
