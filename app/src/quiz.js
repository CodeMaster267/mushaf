// Tests. The ones about places on a page happen on the page; the others are cards.
import * as B from "./book.js";
import { app, go, goAyah, pagesSheet, showBar, reportSheet, similarSheet } from "./main.js";
import { get, set, knownPages } from "./state.js";
import * as S from "./sync.js";
import * as R from "./recite.js";
import { el, btn, chips, sheet, closeSheet, toast, icon } from "./ui.js";
export let active = null; // on-page test: {mask(page, word) -> 0..1, tap(page, word)}
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const shuffle = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
let score = [0, 0];
const note = (s, a, ok) => { score[1]++; if (ok) score[0]++; const k = `quiz:${s}:${a}`, v = get(k) || { ok: 0, miss: 0 }; set(k, { ok: v.ok + (ok ? 1 : 0), miss: v.miss + (ok ? 0 : 1), at: Date.now() }); };

function pages(scope = get("set:scope")) {
  const f = app.page?.first, n = B.count(), span = (a, b) => Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i);
  if (scope === "page" || !f) return [app.n];
  if (scope === "surah") return span(B.pageOf(f.s, 1), f.s < 114 ? B.pageOf(f.s + 1, 1) - (B.pageOf(f.s + 1, 1) > B.pageOf(f.s, 1) ? 1 : 0) : n);
  if (scope === "juz") { const j = B.juzOf(f.s, f.a); return span(B.pageOf(...B.index.juz[j - 1]), j < 30 ? B.pageOf(...B.index.juz[j]) : n); }
  return knownPages();
}
export function home() {
  const known = knownPages().length; if (get("set:scope") === "known" && !known) set("set:scope", "juz");
  score = [0, 0];
  const row = (t, d, f) => el("button", { type: "button", class: "row", onclick: f }, el("span", { class: "grow" }, t, el("small", {}, d)), icon("go"));
  const mine = el("div", { class: "list" }), draw = () => mine.replaceChildren(...(S.quizzes.length ? S.quizzes.map((q) => row(q.title, `${q.questions.length} questions${q.note ? `. ${q.note}` : ""}`, () => custom(q))) : [el("p", {}, S.account.chatgpt ? "None yet. Ask ChatGPT for one and it shows up here." : "None yet. Ask for one and it's here after Claude's next daily check.")]));
  draw(); const again = () => (mine.isConnected ? draw() : S.changed.delete(again)); S.changed.add(again);
  sheet("Test yourself", [
    el("div", {}, el("p", { class: "lab" }, "From"), chips([["known", known ? `Pages I know, ${known}` : "Pages I know"], ["page", "This page"], ["surah", "This surah"], ["juz", "This juz"]], get("set:scope"), (v) => { if (v === "known" && !knownPages().length) { toast("Mark the pages you know first"); return pagesSheet(home); } set("set:scope", v); })),
    el("div", { class: "list" },
      row("What comes next", "One ayah shows on the page. Recite the one after it.", () => next()),
      row("Carry on from here", "An ayah you know, with no hint where it is.", () => carryOn()),
      row("Which page is it on", "Name the page an ayah sits on.", which),
      row("Similar ayahs", "Two start the same. Choose the right ending.", similar)),
    el("div", {}, el("p", { class: "lab" }, "Made for you"), mine,
      S.account.chatgpt ? el("small", { style: "margin-top:10px" }, "Want another? In ChatGPT, type @Quran and say what to test.") : el("div", { style: "margin-top:10px" }, btn("Ask for a quiz", ask, "b"))),
    row("Your pages", "See what's smooth, shaky or forgotten", () => pagesSheet(home)),
  ], { tall: true });
}
function ask() {
  const t = el("textarea", { class: "f", placeholder: "For example: the endings I mix up in juz 30", "aria-label": "What to test" });
  sheet("Ask Claude for a quiz", [t, btn("Ask", () => { const text = t.value.trim(); if (!text) return t.focus(); set(`outbox:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { kind: "quiz", text, context: { page: app.n, layout: get("set:layout") }, at: Date.now() }); S.sync(); toast(S.account.signedIn ? "Asked. Look here tomorrow." : "Saved. It's sent once Backup is on."); home(); }, "b main")], { back: home });
}
const tally = () => (score[1] ? `${score[0]} of ${score[1]} right` : "");

/* ---------- on the page ---------- */
let bar;
function quizBar(text, ...buttons) {
  const b = { el: el("div", { class: "bar" }, el("span", { class: "grow" }, el("b", { style: "white-space:normal" }, text), tally() && el("small", { class: "num" }, tally())), ...buttons, el("button", { type: "button", class: "ib", "aria-label": "End the test", onclick: finish }, icon("close"))) };
  showBar((bar = b));
}
export function finish() { const t = tally(); active = null; bar = null; showBar(null); if (t) toast(t); }
const small = (t, f, main) => btn(t, f, main ? "b main" : "b");
async function ayahsOn(n) { const p = await B.loadPage(n), m = new Map(); for (const w of p.words) if (w.a > 0) { const k = B.gid(w.s, w.a); const v = m.get(k) || { s: w.s, a: w.a }; if (w.w === 0) v.starts = true; if (w.w === -1) v.ends = true; m.set(k, v); } return m; }
let recent = [];
const pickNew = (list) => { const fresh = list.filter((g) => !recent.includes(g)), g = pick(fresh.length ? fresh : list); recent.push(g); if (recent.length > 30) recent.shift(); return g; };
function onPage(g, shown, bars) {
  // shown: last ayah that is visible; words after it can be tapped open
  const open = new Map(); let upto = shown, from = 0, at = 0;
  active = {
    mask(p, w) { const x = B.gid(w.s, w.a); if (x >= (bars.first ?? g) && x <= upto) return x > from ? 0 : 0; const t = open.get(w.s * 1e6 + w.a * 1e3 + w.w); return t == null ? 1 : Math.max(0, 1 - (performance.now() - t) / 180); },
    tap(p, w) { const k = w.s * 1e6 + w.a * 1e3 + w.w; if (open.has(k) || B.gid(w.s, w.a) <= upto) return false; open.set(k, performance.now()); return true; },
    show(to) { upto = Math.max(upto, to); go(app.n); },
  };
}
/** Recite n ayahs after [s, a] aloud and have them checked. n = 0: as far as the reader likes. */
function aloud(s, a, n, done, back) { active = null; bar = null; closeSheet(true); R.begin([s, a + 1], null, { to: B.gid(s, n ? a + n : B.surah(s).ayahs), open: !n, done, back }); }
async function next() {
  const list = shuffle(pages()); if (!list.length) return home();
  for (const n of list.slice(0, 40)) {
    const m = await ayahsOn(n).catch(() => null); if (!m) continue;
    const ok = [...m].filter(([g, v]) => v.starts && v.ends && m.get(g + 1)?.starts && m.get(g + 1).s === v.s).map(([g]) => g);
    if (!ok.length) continue;
    const g = pickNew(ok), [s, a] = B.fromGid(g); closeSheet(true);
    const mark = (ok) => { note(s, a + 1, ok); next(); }, ask = () => { onPage(g, g, {}); go(n); quizBar("What comes next?", small("Show", show, !R.ready), R.ready && small("Recite", () => aloud(s, a, 1, mark, ask), true)); };
    const show = () => { active.show(g + 1); quizBar(`Ayah ${a + 1}`, small("Missed", () => mark(false)), small("Got it", () => mark(true), true)); };
    ask(); return;
  }
  toast("These pages have no two ayahs in a row. Choose more pages."); finish(); home();
}
async function randomAyah(test = () => true) {
  for (const n of shuffle(pages()).slice(0, 40)) { const m = await ayahsOn(n).catch(() => null); const ok = m ? [...m].filter(([g, v]) => v.starts && test(v.s, v.a, g)).map(([g]) => g) : []; if (ok.length) { const g = pickNew(ok); return [...B.fromGid(g), g, n]; } }
  return null;
}
async function carryOn(again) {
  const r = Array.isArray(again) ? again : await randomAyah((s, a) => a < B.surah(s).ayahs); if (!r) return none();
  const [s, a, g, n] = r, mark = (ok) => { note(s, a, ok); active = null; showBar(null); carryOn(); }, c = await B.ayahCanvas(s, a, 398, { em: 27 });
  sheet("Carry on from here", [tally() && el("p", { class: "lab num" }, tally()), c, el("p", { class: "lab" }, R.ready ? "Recite as far as you can and have it checked, or check it yourself on the page." : "Recite as far as you can, then check it on the page. Tap the gaps to uncover them."),
    R.ready && btn("Recite", () => aloud(s, a, 0, mark, () => carryOn(r)), "b main wide"),
    el("div", { class: "pair" }, btn("Another", () => carryOn(), "b"), btn("Check on the page", async () => {
      const m = await ayahsOn(n), endsHere = m.get(g)?.ends && m.has(g + 1), at = endsHere ? n : n + 1; closeSheet(true); onPage(g, g, { first: 0 }); go(at);
      quizBar(`After ${s}:${a}`, small("Show", () => { active.show(1e9); quizBar("How was it?", small("Missed", () => mark(false)), small("Got it", () => mark(true), true)); }, true));
    }, R.ready ? "b" : "b main"))], { back: home });
}
const none = () => { toast("Choose more pages for this one"); home(); };
async function which() {
  const r = await randomAyah(); if (!r) return none();
  const [s, a, , n] = r, c = await B.ayahCanvas(s, a, 398, { em: 27, lines: 6 }), i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: "Page number", "aria-label": "Page number" }), out = el("div", {});
  const check = btn("Check", () => {
    const v = +i.value; if (!v) return i.focus(); const d = Math.abs(v - n), ok = d === 0; note(s, a, ok); i.disabled = true; check.remove();
    out.replaceChildren(el("p", { class: "num" }, ok ? `Right, page ${n}.` : `It's page ${n}. You were ${d} ${d === 1 ? "page" : "pages"} off.`), el("small", { class: "num" }, `${B.ref(s, a)}. ${tally()}`), el("div", { class: "pair", style: "margin-top:12px" }, btn("See it", () => { closeSheet(); goAyah(s, a); }, "b"), btn("Next", which, "b main")));
  }, "b main");
  i.addEventListener("keydown", (e) => e.key === "Enter" && check.click());
  sheet("Which page is it on?", [c, i, check, out], { back: home });
}
async function similar() {
  const sim = await B.json("similar").catch(() => null); if (!sim) return none();
  const words = await B.json("text/hafs"), len = (s, a) => words[s - 1][a - 1].split(" ").length, W = (s, a, i, n) => words[s - 1][a - 1].split(" ").slice(i, i + n).join(" ");
  const good = (s, a) => (sim[`${s}:${a}`] || []).filter(([k, i, j, n]) => { const [x, y] = k.split(":").map(Number); return i + n < len(s, a) && j + n < len(x, y) && W(s, a, i + n, 1) !== W(x, y, j + n, 1); });
  const r = await randomAyah((s, a) => good(s, a).length > 0); if (!r) return none();
  const [s, a] = r, opts = good(s, a), [, i, , n] = opts[0], seen = new Set([W(s, a, i + n, 5)]), choices = [{ s, a, from: i + n, right: true }];
  for (const [k, i2, j, m] of opts) { const [x, y] = k.split(":").map(Number); if (i2 + m !== i + n) continue; const t = W(x, y, j + m, 5); if (seen.has(t)) continue; seen.add(t); choices.push({ s: x, a: y, from: j + m }); if (choices.length === 3) break; }
  if (choices.length < 2) return similar();
  const start = await B.ayahCanvas(s, a, 398, { em: 26, only: [0, i + n] }), out = el("div", {}); let done = false;
  const row = shuffle(choices).map((c) => { const b = el("button", { type: "button", class: "opt", onclick: () => { if (done) return; done = true; note(s, a, !!c.right); b.classList.add(c.right ? "right" : "wrong"); btns.find((x) => x.c.right).b.classList.add("right"); btns.forEach((x) => x.b.prepend(el("small", { class: "num" }, B.ref(x.c.s, x.c.a)))); out.replaceChildren(el("p", { class: "lab num" }, tally()), el("div", { class: "pair" }, btn("See it", () => { closeSheet(); goAyah(s, a); }, "b"), btn("Compare", () => similarSheet(s, a, similar), "b"), btn("Next", similar, "b main"))); } }); B.ayahCanvas(c.s, c.a, 370, { em: 25, only: [c.from, c.from + 7] }).then((x) => b.append(x)); return { b, c }; }), btns = row;
  sheet(`${B.ref(s, a)}`, [el("p", { class: "lab" }, "It starts like this. How does it go on?"), start, el("div", {}, row.map((x) => x.b)), out], { back: home });
}

/* ---------- quizzes made by ChatGPT or Claude ----------
 choose: {q, ayah?: [s,a], only?: [from,to], options: ["text" | {ayah:[s,a], only?:[from,to]}], answer: index, why?}
 recite: {type: "recite", ayah, count}: the ayah shows, recite the next ones    page: {type: "page", ayah}: name its page */
async function custom(quiz, at = 0) {
  if (at === 0) score = [0, 0];
  const q = quiz.questions[at], on = () => custom(quiz, at + 1), nextLabel = at + 1 < quiz.questions.length ? "Next" : "Finish";
  if (!q) { set(`quizdone:${quiz.id}`, { score, at: Date.now() }); return sheet(quiz.title, [el("p", { class: "num" }, `Finished. ${tally()}.`), el("div", { class: "pair" }, btn("Again", () => custom(quiz), "b"), btn("Done", () => home(), "b main"))]); }
  const out = el("div", {}), c = q.ayah && (await B.ayahCanvas(...q.ayah, 398, { em: 26, only: q.only }).catch(() => null));
  const show = (text, ...rest) => sheet(quiz.title, [el("p", { class: "lab num" }, `${at + 1} of ${quiz.questions.length}`), el("p", {}, text), c, ...rest, out], { back: home });
  if (q.type === "recite") return recite(q, out, show, on, () => custom(quiz, at));
  if (q.type === "page") return onWhich(q, out, show, on, nextLabel);
  let done = false;
  const rows = q.options.map((o, k) => { const b = el("button", { type: "button", class: "opt", dir: "auto", onclick: () => { if (done) return; done = true; const ok = k === q.answer; if (q.ayah) note(...q.ayah, ok); else { score[1]++; if (ok) score[0]++; } b.classList.add(ok ? "right" : "wrong"); rows[q.answer].classList.add("right"); out.replaceChildren(q.why ? el("p", {}, q.why) : "", el("div", { style: "margin-top:12px" }, btn(nextLabel, on, "b main"))); out.scrollIntoView({ block: "nearest" }); } }, typeof o === "string" ? o : ""); if (typeof o === "object") B.ayahCanvas(...o.ayah, 370, { em: 25, only: o.only }).then((c) => b.append(c)); return b; });
  show(q.q, el("div", {}, rows));
}
function recite(q, out, show, on, again) {
  const [s, a] = q.ayah, n = q.count, mark = (ok) => { note(s, n === 1 ? a + 1 : a, ok); on(); };
  const open = btn("Show", async () => {
    open.disabled = true; const l = await Promise.all(Array.from({ length: n }, (_, i) => B.ayahCanvas(s, a + 1 + i, 398, { em: 26 }))).catch(() => null);
    if (!l) { open.disabled = false; return toast("That didn't load. Try again."); }
    acts.remove(); out.replaceChildren(el("p", { class: "lab num" }, n === 1 ? B.ref(s, a + 1) : `${B.ref(s, a + 1)} to ${a + n}`), ...l, el("div", { class: "pair", style: "margin-top:12px" }, btn("Missed", () => mark(false), "b"), btn("Got it", () => mark(true), "b main")));
  }, R.ready ? "b" : "b main"), acts = el("div", { class: R.ready ? "pair" : "" }, open, R.ready && btn("Recite", () => aloud(s, a, n, mark, again), "b main"));
  show(n === 1 ? "Recite the ayah that comes next." : `Carry on from here. Recite the next ${n} ayahs.`, acts);
}
function onWhich(q, out, show, on, nextLabel) {
  const [s, a] = q.ayah, n = B.pageOf(s, a), i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: "Page number", "aria-label": "Page number" });
  const check = btn("Check", () => {
    const v = +i.value; if (!v) return i.focus(); const d = Math.abs(v - n); note(s, a, d === 0); i.disabled = true; check.remove();
    out.replaceChildren(el("p", { class: "num" }, d ? `It's page ${n}. You were ${d} ${d === 1 ? "page" : "pages"} off.` : `Right, page ${n}.`), el("small", { class: "num" }, B.ref(s, a)), el("div", { style: "margin-top:12px" }, btn(nextLabel, on, "b main")));
  }, "b main");
  i.addEventListener("keydown", (e) => e.key === "Enter" && check.click());
  show("Which page is this ayah on?", i, check);
}
