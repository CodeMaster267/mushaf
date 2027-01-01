// Quizzes, on a page of their own. The ones about places in the mushaf happen on the mushaf's page and come back here after.
import * as B from "./book.js";
import { app, beeps, go, goAyah, pagesSheet, showBar, reportSheet, similarSheet } from "./main.js";
import { get, set, knownPages } from "./state.js";
import * as S from "./sync.js";
import { answered } from "./log.js";
import * as R from "./recite.js";
import { scramble, match } from "./puzzle.js";
import { prepare, make, TYPES } from "../worker/quizmaker.js";
import { el, btn, chips, sheet, closeSheet, toast, icon } from "./ui.js";
export let active = null; // on-page test: {mask(page, word) -> 0..1, tap(page, word)}
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const paper = (title, body, o) => sheet(title, body, { ...o, full: true });
const shuffle = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
let score = [0, 0], asked = null; // asked: which question of a made quiz is showing
/** Every answer goes through here. more: what kind of question it was, and what was picked by mistake. */
const note = (s, a, ok, more) => { score[1]++; if (ok) score[0]++; else asked?.miss(); const { miss, ...about } = asked || {}; answered({ s, a, ok: ok ? 1 : 0, ...about, ...more }); const k = `quiz:${s}:${a}`, v = get(k) || { ok: 0, miss: 0 }; set(k, { ok: v.ok + (ok ? 1 : 0), miss: v.miss + (ok ? 0 : 1), at: Date.now() }); };

function pages(scope = get("set:scope")) {
  const f = app.page?.first, n = B.count(), span = (a, b) => Array.from({ length: Math.max(1, b - a + 1) }, (_, i) => a + i);
  if (scope === "page" || !f) return [app.n];
  if (scope === "surah") return span(B.pageOf(f.s, 1), f.s < 114 ? B.pageOf(f.s + 1, 1) - (B.pageOf(f.s + 1, 1) > B.pageOf(f.s, 1) ? 1 : 0) : n);
  if (scope === "juz") { const j = B.juzOf(f.s, f.a); return span(B.pageOf(...B.index.juz[j - 1]), j < 30 ? B.pageOf(...B.index.juz[j]) : n); }
  return knownPages();
}
/** Finished quizzes, newest first. From before this list was kept: the last score of each quiz that's still here. */
const scores = () => get("quizpast") || S.quizzes.map((q) => ({ t: q.title, ...get(`quizdone:${q.id}`) })).filter((x) => x.score).sort((a, b) => b.at - a.at);
export function home() {
  const known = knownPages().length; if (get("set:scope") === "known" && !known) set("set:scope", "juz");
  score = [0, 0]; asked = null; if (looking) { looking = false; showBar(null); }
  const row = (t, d, f) => el("button", { type: "button", class: "row", onclick: f }, el("span", { class: "grow" }, t, el("small", {}, d)), icon("go"));
  const mine = el("div", { class: "list" }), draw = () => mine.replaceChildren(...(S.quizzes.length ? S.quizzes.map((q) => row(q.title, halfway(q) ? `Carry on from question ${halfway(q).at + 1} of ${q.questions.length}` : `${q.questions.length} questions${get(`quizdone:${q.id}`)?.score ? `, last time ${get(`quizdone:${q.id}`).score[0]} right` : ""}${q.note ? `. ${q.note}` : ""}`, () => resume(q))) : [el("p", {}, S.account.chatgpt ? "None yet. Ask ChatGPT for one and it shows up here." : "None yet. Ask for one and it's here after Claude's next daily check.")]));
  draw(); const again = () => (mine.isConnected ? draw() : S.changed.delete(again)); S.changed.add(again);
  const list = scores(), past = list.length > 0 && el("div", { class: "list" }), few = (n) => past.replaceChildren(...list.slice(0, n).map((x) => el("div", { class: "row" }, el("span", { class: "grow" }, x.t, el("small", {}, new Date(x.at).toLocaleDateString(undefined, { day: "numeric", month: "long" }))), el("b", { class: "num" }, `${x.score[0]} of ${x.score[1]}`))), list.length > n ? el("button", { type: "button", class: "row", onclick: () => few(99) }, el("span", { class: "grow" }, `Show all ${list.length}`), icon("go")) : "");
  if (past) few(3);
  paper("Quizzes", [
    el("section", {}, el("h3", {}, "Made for you"), mine,
      S.account.chatgpt ? el("small", { style: "margin-top:10px" }, "Want another? In ChatGPT, type @Quran and say what to test.") : el("div", { style: "margin-top:10px" }, btn("Ask for a quiz", ask, "b"))),
    el("section", {}, el("h3", {}, "Test yourself"), chips([["known", known ? `Pages I know, ${known}` : "Pages I know"], ["page", "This page"], ["surah", "This surah"], ["juz", "This juz"]], get("set:scope"), (v) => { if (v === "known" && !knownPages().length) { toast("Mark the pages you know first"); return pagesSheet(home); } set("set:scope", v); }),
      el("div", { class: "list", style: "margin-top:6px" },
        row("Mixed test", "Every kind of question, or the ones you choose.", mixedSheet),
        row("What comes next", "One ayah shows on the page. Recite the one after it.", () => next()),
        row("Carry on from here", "An ayah you know, with no hint where it is.", () => carryOn()),
        row("Which page is it on", "Name the page an ayah sits on.", which),
        row("Similar ayahs", "Two start the same. Choose the right ending.", similar))),
    past && el("section", {}, el("h3", {}, "Past scores"), past),
    el("div", { class: "list" }, R.ready && R.checks.test && beeps(), row("Your pages", "See what's smooth, shaky or forgotten", () => pagesSheet(home))),
  ]);
}
function ask() {
  const t = el("textarea", { class: "f", placeholder: "For example: the endings I mix up in juz 30", "aria-label": "What to test" });
  paper("Ask Claude for a quiz", [t, btn("Ask", () => { const text = t.value.trim(); if (!text) return t.focus(); set(`outbox:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { kind: "quiz", text, context: { page: app.n, layout: get("set:layout") }, at: Date.now() }); S.sync(); toast(S.account.signedIn ? "Asked. Look here tomorrow." : "Saved. It's sent once Backup is on."); home(); }, "b main")], { back: home });
}
/** Shows an ayah on its page, with a way back to where the reader was. */
let looking = false;
function look(s, a, back) {
  closeSheet(true); goAyah(s, a); looking = true; const done = (f) => () => { looking = false; showBar(null); f?.(); };
  showBar({ el: el("div", { class: "bar" }, el("span", { class: "grow" }, el("b", { class: "num" }, B.ref(s, a))), btn("Back to the quiz", done(back), "b main"), el("button", { type: "button", class: "ib", "aria-label": "Stay on this page", onclick: done() }, icon("close"))) });
}
const tally = () => (score[1] ? `${score[0]} of ${score[1]} right` : "");

/* ---------- on the page ---------- */
let bar;
function quizBar(text, ...buttons) {
  const b = { el: el("div", { class: "bar" }, el("span", { class: "grow" }, el("b", { style: "white-space:normal" }, text), tally() && el("small", { class: "num" }, tally())), ...buttons, el("button", { type: "button", class: "ib", "aria-label": "End the test", onclick: finish }, icon("close"))) };
  showBar((bar = b));
}
export function finish() { const t = tally(); active = null; bar = null; showBar(null); home(); if (t) toast(t); }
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
/** Recite n ayahs after [s, a] aloud. n = 0: as far as the reader likes. cue: what to say instead of "carry on from", when the ayah before would give it away. shows(s, a, w): whether the question showed that word, so it stays on the page. */
function aloud(s, a, n, done, back, cue, shows) { active = null; bar = null; closeSheet(true); R.begin([s, a + 1], null, { to: B.gid(s, n ? a + n : B.surah(s).ayahs), open: !n, done, back, cue, shows }); }
async function next() {
  const list = shuffle(pages()); if (!list.length) return home();
  for (const n of list.slice(0, 40)) {
    const m = await ayahsOn(n).catch(() => null); if (!m) continue;
    const ok = [...m].filter(([g, v]) => v.starts && v.ends && m.get(g + 1)?.starts && m.get(g + 1).s === v.s).map(([g]) => g);
    if (!ok.length) continue;
    const g = pickNew(ok), [s, a] = B.fromGid(g); closeSheet(true);
    const mark = (ok, w, more) => { note(s, a + 1, ok, { k: "what_comes_next", w, ...more }); next(); }, ask = () => { onPage(g, g, {}); go(n); quizBar("What comes next?", small("Show", show, !R.ready), R.ready && small("Recite", () => aloud(s, a, 1, mark, ask), true)); };
    const show = () => { active.show(g + 1); quizBar(`Ayah ${a + 1}`, small("Missed", () => mark(false)), small("Got it", () => mark(true), true)); };
    ask(); return;
  }
  toast("These pages have no two ayahs in a row. Choose more pages."); home();
}
async function randomAyah(test = () => true) {
  for (const n of shuffle(pages()).slice(0, 40)) { const m = await ayahsOn(n).catch(() => null); const ok = m ? [...m].filter(([g, v]) => v.starts && test(v.s, v.a, g)).map(([g]) => g) : []; if (ok.length) { const g = pickNew(ok); return [...B.fromGid(g), g, n]; } }
  return null;
}
async function carryOn(again) {
  const r = Array.isArray(again) ? again : await randomAyah((s, a) => a < B.surah(s).ayahs); if (!r) return none();
  const [s, a, g, n] = r, mark = (ok, w, more) => { note(s, a, ok, { k: "carry_on", w, ...more }); active = null; showBar(null); carryOn(); }, c = await B.ayahCanvas(s, a, 398, { em: 27 });
  paper("Carry on from here", [tally() && el("p", { class: "lab num" }, tally()), c, el("p", { class: "lab" }, R.ready ? `Recite as far as you can${R.checks.test ? " and have it checked" : " and the words appear as you say them"}, or check it yourself on the page.` : "Recite as far as you can, then check it on the page. Tap the gaps to uncover them."),
    R.ready && btn("Recite", () => aloud(s, a, 0, mark, () => carryOn(r)), "b main wide"),
    el("div", { class: "pair" }, btn("Another", () => carryOn(), "b"), btn("Check on the page", async () => {
      const m = await ayahsOn(n), endsHere = m.get(g)?.ends && m.has(g + 1), at = endsHere ? n : n + 1; closeSheet(true); onPage(g, g, { first: 0 }); go(at);
      quizBar(`After ${s}:${a}`, small("Show", () => { active.show(1e9); quizBar("How was it?", small("Missed", () => mark(false)), small("Got it", () => mark(true), true)); }, true));
    }, R.ready ? "b" : "b main"))], { back: home });
}
const none = () => { toast("Choose more pages for this one"); home(); };
async function which() {
  const r = await randomAyah(); if (!r) return none();
  const [s, a, , n] = r, c = await B.ayahCanvas(s, a, 398, { em: 27, lines: 6 }), i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: "Page number", "aria-label": "Page number" }), out = el("div", { class: "out" });
  const check = btn("Check", () => {
    const v = +i.value; if (!v) return i.focus(); const d = Math.abs(v - n), ok = d === 0; note(s, a, ok, { k: "which_page", ...(!ok && { g: v }) }); i.disabled = true; acts.remove();
    out.replaceChildren(el("p", { class: "num" }, ok ? `Right, page ${n}.` : `It's page ${n}. You were ${d} ${d === 1 ? "page" : "pages"} off.`), el("small", { class: "num" }, `${B.ref(s, a)}. ${tally()}`), el("div", { class: "pair", style: "margin-top:12px" }, btn("See it", () => look(s, a, view), "b"), btn("Next", which, "b main")));
  }, "b main");
  const acts = el("div", { class: "acts" }, check); i.addEventListener("keydown", (e) => e.key === "Enter" && check.click());
  const view = () => paper("Which page is it on?", [c, i, !i.disabled && acts, out], { back: home, cls: "ask" }); view();
}
async function similar() {
  const sim = await B.json("similar").catch(() => null); if (!sim) return none();
  const words = await B.json("text/hafs"), len = (s, a) => words[s - 1][a - 1].split(" ").length, W = (s, a, i, n) => words[s - 1][a - 1].split(" ").slice(i, i + n).join(" ");
  const good = (s, a) => (sim[`${s}:${a}`] || []).filter(([k, i, j, n]) => { const [x, y] = k.split(":").map(Number); return i + n < len(s, a) && j + n < len(x, y) && W(s, a, i + n, 1) !== W(x, y, j + n, 1); });
  const r = await randomAyah((s, a) => good(s, a).length > 0); if (!r) return none();
  const [s, a] = r, opts = good(s, a), [, i, , n] = opts[0], seen = new Set([W(s, a, i + n, 5)]), choices = [{ s, a, from: i + n, right: true }];
  for (const [k, i2, j, m] of opts) { const [x, y] = k.split(":").map(Number); if (i2 + m !== i + n) continue; const t = W(x, y, j + m, 5); if (seen.has(t)) continue; seen.add(t); choices.push({ s: x, a: y, from: j + m }); if (choices.length === 3) break; }
  if (choices.length < 2) return similar();
  const start = await B.ayahCanvas(s, a, 398, { em: 26, only: [0, i + n] }), out = el("div", { class: "out" }); let done = false;
  const row = shuffle(choices).map((c) => { const b = el("button", { type: "button", class: "opt", onclick: () => { if (done) return; done = true; note(s, a, !!c.right, { k: "similar_ayahs", ...(!c.right && { p: [c.s, c.a] }) }); b.classList.add(c.right ? "right" : "wrong"); btns.find((x) => x.c.right).b.classList.add("right"); btns.forEach((x) => x.b.prepend(el("small", { class: "num" }, B.ref(x.c.s, x.c.a)))); out.replaceChildren(el("p", { class: "lab num" }, tally()), el("div", { class: "pair" }, btn("See it", () => look(s, a, view), "b"), btn("Compare", () => similarSheet(s, a, view), "b"), btn("Next", similar, "b main"))); } }); B.ayahCanvas(c.s, c.a, 370, { em: 25, only: [c.from, c.from + 7] }).then((x) => b.append(x)); return { b, c }; }), btns = row;
  const view = () => paper(`${B.ref(s, a)}`, [el("p", { class: "lab" }, "It starts like this. How does it go on?"), start, el("div", {}, row.map((x) => x.b)), out], { back: home, cls: "ask" }); view();
}

/* ---------- quizzes made by ChatGPT or Claude ----------
 choose: {q, ayah?: [s,a], only?: [from,to], options: ["text" | {ayah:[s,a], only?:[from,to]}], answer: index, why?, kind?, from?: [[s,a]] the ayah behind each option}
 recite: {type: "recite", ayah, count}: the ayah shows, recite the next ones    page: {type: "page", ayah}: name its page
 before: {type: "before", ayah}: recite the one before it    gaps: {type: "gaps", ayah, hide}: hide % of its words, new ones each time
 order: {type: "order", ayah, count}: that many ayahs from there, mixed up    finish: {type: "finish", ayah, only}: its first words show, recite the rest
 scramble: {type: "scramble", ayah}: its words mixed up    match: {type: "match", ayah, count}: beginnings and endings of that many ayahs
 In choose, gap is a word left out of the ayah, an option can be {ayah, one: word}, and of is the ayah tested when it isn't the one shown. */
const kindOf = (q) => q.kind || { recite: q.count === 1 ? "what_comes_next" : "carry_on", page: "which_page", before: "what_comes_before", gaps: "missing_words", order: "put_in_order", finish: "finish_the_ayah", scramble: "scrambled_words", match: "match_endings" }[q.type] || (typeof q.options[0] === "object" ? "similar_ayahs" : "question");
const ASKED = { what_comes_next: "What comes next", carry_on: "Carry on", which_page: "Which page", what_comes_before: "What comes before", missing_words: "Missing words", put_in_order: "Put in order", similar_ayahs: "Similar ayahs", which_surah: "Which surah", pick_what_comes_next: "Pick what comes next", finish_the_ayah: "Finish the ayah", scrambled_words: "Scrambled words", which_word: "Which word", match_endings: "Match the endings", question: "Question" };
/** A quiz left halfway is kept, and carries on from the same question. Going over missed ones, and tests made here, aren't. */
const halfway = (quiz) => { const v = !quiz.mine && get(`quizat:${quiz.id}`); return v && v.at > 0 && v.at < quiz.questions.length ? v : null; };
function resume(quiz) { const v = halfway(quiz); if (!v) return custom(quiz); score = [...v.score]; custom(quiz, v.at, { list: quiz.questions.map((_, i) => i), missed: [...v.missed], id: v.id }); }
let filled = 0; // how full the bar was, so it can grow from there
function progress(at, of) { const i = el("i", {}), to = at / of, from = at ? filled : 0; i.style.transform = `scaleX(${from})`; filled = to; requestAnimationFrame(() => requestAnimationFrame(() => (i.style.transform = `scaleX(${to})`))); return el("div", { class: "prog", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": of, "aria-valuenow": at, "aria-label": "Questions done" }, i); }
let turn = 0;
async function custom(quiz, at = 0, run) {
  const mine = ++turn;
  if (!run) { score = [0, 0]; run = { list: quiz.questions.map((_, i) => i), missed: [], id: Date.now().toString(36) }; }
  const i = run.list[at], q = quiz.questions[i], of = run.list.length, on = () => custom(quiz, at + 1, run), again = () => custom(quiz, at, run), nextLabel = at + 1 < of ? "Next" : "Finish";
  if (!q) return finished(quiz, run);
  if (!quiz.mine && !run.again && at) set(`quizat:${quiz.id}`, { at, missed: [...run.missed], score: [...score], id: run.id });
  const mark = (asked = { k: kindOf(q), ...(!quiz.mine && { q: quiz.id, r: run.id, i }), ...(run.again && { again: 1 }), ...(q.count > 1 && { n: q.count }), miss: () => run.missed.push(i) });
  const hide = q.type === "gaps" ? (run.gaps?.at === at ? run.gaps : (run.gaps = Object.assign(await gapsIn(q), { at }))) : q.gap != null ? new Set([q.gap]) : null, whole = q.type === "gaps" && hide.size === hide.of, drawn = q.ayah && !["order", "scramble", "match"].includes(q.type) && !whole, c = drawn && (await B.ayahCanvas(...q.ayah, 398, { em: 26, only: q.only, hide, rule: q.gap != null }).catch(() => null));
  if (mine !== turn) return;
  if (drawn && !c) { toast("That didn't load. Try again."); return home(); }
  let leave; const out = el("div", { class: "out" }), show = (text, ...rest) => mine === turn && paper(quiz.title, [el("div", {}, progress(at, of), el("div", { class: "place" }, el("span", { class: "lab num" }, `${at + 1} of ${of}`), el("span", { class: "lab" }, ASKED[mark.k]))), el("p", { class: "num" }, text), c, ...rest, out], { back: home, cls: "ask", done: () => leave?.() });
  const t = { show, out, next: on, again, label: nextLabel, left: (f) => (leave = f), done: (ok, more) => note(...q.ayah, ok, more) };
  if (q.type === "scramble" || q.type === "match") { if (!(await (q.type === "match" ? match : scramble)(q, t))) home(); return; }
  if (q.type === "recite") return recite(q, out, show, on, again);
  if (q.type === "page") return onWhich(q, out, show, on, nextLabel);
  if (q.type === "before") { const [s, a] = q.ayah; return reveal(show, out, on, again, "Recite the ayah that comes before this one.", [s, a - 1], { em: 26 }, undefined, (x, y, w) => x === s && y === a); }
  if (q.type === "gaps") return reveal(show, out, on, again, whole ? `Recite ${B.ref(...q.ayah)}.` : `Recite ${B.ref(...q.ayah)} and fill the gaps.`, q.ayah, { em: 26, lit: whole ? null : hide }, c, !whole && ((x, y, w) => x === q.ayah[0] && y === q.ayah[1] && !hide.has(w)));
  if (q.type === "finish") return reveal(show, out, on, again, `${B.ref(...q.ayah)} starts like this. Recite it to the end.`, q.ayah, { em: 26, lit: new Set(Array.from({ length: 200 }, (_, i) => i).slice(q.only[1])) }, c, (x, y, w) => x === q.ayah[0] && y === q.ayah[1] && w >= 0 && w < q.only[1]);
  if (q.type === "order") return order(q, out, show, on, nextLabel);
  if (!Array.isArray(q.options)) { toast("Update the app to take this quiz. Close it and open it again."); return home(); } // made for a newer version
  let done = false; const from = (k) => q.from?.[k] || q.options[k].ayah, tested = q.of || q.ayah;
  const rows = q.options.map((o, k) => { const b = el("button", { type: "button", class: "opt", dir: "auto", onclick: () => { if (done) return; done = true; const ok = k === q.answer; if (q.ayah) note(...tested, ok, !ok && from(k) ? { p: from(k) } : {}); else { score[1]++; if (ok) score[0]++; else asked?.miss(); } b.classList.add(ok ? "right" : "wrong"); rows[q.answer].classList.add("right"); if (q.gap != null) B.ayahCanvas(...q.ayah, 398, { em: 26, only: q.only, lit: hide }).then((full) => c.replaceWith(full)).catch(() => {}); out.replaceChildren(q.why ? el("p", {}, q.why) : "", el("div", { style: "margin-top:12px" }, btn(nextLabel, on, "b main"))); out.scrollIntoView({ block: "nearest" }); } }, typeof o === "string" ? o : ""); if (typeof o === "object") B.ayahCanvas(...o.ayah, 370, { em: 25, only: o.only, one: o.one }).then((c) => b.append(c)).catch(() => {}); return b; });
  show(q.q, el("div", { class: q.gap != null ? "choices" : "" }, rows));
}
function finished(quiz, run) {
  const first = !run.all; if (first) { run.all = [...score]; run.was = !run.again && !quiz.mine && get(`quizdone:${quiz.id}`)?.score; } // shown again after looking at an ayah
  score = [...run.all]; const was = run.was, better = was && was[1] === score[1] ? score[0] - was[0] : 0;
  if (first && !run.again) set("quizpast", [{ t: quiz.title, score: [...score], at: Date.now() }, ...scores()].slice(0, 40));
  if (first && !run.again && !quiz.mine) { set(`quizdone:${quiz.id}`, { score, at: Date.now() }); if (get(`quizat:${quiz.id}`)) set(`quizat:${quiz.id}`, null); }
  const n = run.missed.length, seen = run.missed.map((i) => quiz.questions[i]).filter((q) => q.ayah), all = [...score]; asked = null;
  paper(quiz.title, [progress(1, 1), el("div", { class: "big" }, el("b", { class: "num" }, `${all[0]} of ${all[1]}`), el("span", {}, n ? "right" : "right, nothing missed")), was && el("p", { class: "num" }, better > 0 ? `${better} more than last time.` : better < 0 ? `Last time it was ${was[0]}.` : "The same as last time."),
    seen.length > 0 && el("div", {}, el("p", { class: "lab" }, "To go over"), el("div", { class: "list" }, seen.map((q) => { const at = q.of || (q.type === "before" ? [q.ayah[0], q.ayah[1] - 1] : q.ayah); return el("button", { type: "button", class: "row", onclick: () => look(...at, () => finished(quiz, run)) }, el("span", { class: "grow num" }, B.ref(...at), el("small", {}, ASKED[kindOf(q)])), el("span", { class: "end" }, `Page ${B.pageOf(...at)}`)); }))),
    el("div", { class: "acts" }, n > 0 && btn(n === 1 ? "Try the one you missed" : `Try the ${n} you missed`, () => { score = [0, 0]; custom(quiz, 0, { list: run.missed, missed: [], id: Date.now().toString(36), again: true }); }, "b main wide"),
    el("div", { class: "pair", style: "margin-top:10px" }, quiz.mine ? btn("New test", quiz.mine, "b") : btn("Whole quiz again", () => custom(quiz), "b"), btn("Done", () => home(), n ? "b" : "b main")))], { back: home, cls: "ask" });
}

/* ---------- a test of every kind, made on the phone by the same rules ---------- */
let rules; const wanted = () => { const v = get("set:mix") || {}; return { n: [5, 10, 20].includes(v.n) ? v.n : 10, k: (v.k || []).filter((k) => TYPES.includes(k)) }; }; // k: the kinds picked, none for every kind
function kinds(want, change) {
  const row = el("div", { class: "chips", role: "group", "aria-label": "Kinds of question" }), chip = (label, on, f) => el("button", { type: "button", role: "checkbox", "aria-checked": String(on), class: on ? "on" : "", onclick: f }, label), list = [[null, chip("Every kind", !want.k.length, () => pickKind(null))], ...TYPES.map((k) => [k, chip(ASKED[k], want.k.includes(k), () => pickKind(k))])];
  const pickKind = (k) => { want.k = k ? (want.k.includes(k) ? want.k.filter((x) => x !== k) : [...want.k, k]) : []; if (want.k.length === TYPES.length) want.k = []; for (const [x, b] of list) { const on = x ? want.k.includes(x) : !want.k.length; b.className = on ? "on" : ""; b.setAttribute("aria-checked", String(on)); } change(); };
  row.append(...list.map((x) => x[1])); return row;
}
function mixedSheet() {
  const want = wanted(), keep = () => set("set:mix", want);
  paper("Mixed test", [el("div", {}, el("p", { class: "lab" }, "How many"), chips([[5, "5"], [10, "10"], [20, "20"]], want.n, (v) => { want.n = v; keep(); })),
    el("div", {}, el("p", { class: "lab" }, "Kinds of question, as many as you like"), kinds(want, keep)), el("div", { class: "acts" }, btn("Start", mixed, "b main"))], { back: home, cls: "ask" });
}
async function mixed() {
  rules ??= await Promise.all([B.json("text/hafs"), B.json("similar")]).then(([t, s]) => prepare(t, s, B.index)).catch(() => null); if (!rules) return toast("This isn't on the phone yet. Connect once to download it.");
  const on = new Set(pages()), P = B.index.pages[get("set:layout")], all = P.flatMap((l, s) => l.flatMap((p, a) => (on.has(p) ? [`${s + 1}:${a + 1}`] : []))), missed = new Set(all.filter((k) => { const v = get(`quiz:${k}`); return v && v.miss > v.ok; }));
  const like = all.filter((k) => rules.similar[k]), used = new Set(), questions = [], want = wanted(), kinds = shuffle(want.k.length ? want.k : TYPES);
  for (let i = 0, dry = 0; questions.length < want.n && dry < kinds.length; i++) { // ayahs missed before come first for a third of the questions
    const type = kinds[i % kinds.length], pool = ["similar_ayahs", "which_surah", "which_word"].includes(type) ? like : all, first = questions.length % 3 === 0 ? shuffle(pool.filter((k) => missed.has(k))) : []; let q;
    for (const ayah of [...first, ...shuffle(pool).slice(0, 150)]) { if (used.has(ayah)) continue; q = make(rules, [{ type, ayah }]).questions?.[0]; if (q) { used.add(ayah); break; } }
    if (q) { questions.push(q); dry = 0; } else dry++;
  }
  if (!questions.length) { toast(`No question of ${want.k.length > 1 ? "these kinds" : "this kind"} fits these pages. Choose more pages.`); return mixedSheet(); }
  custom({ id: "mine", mine: mixed, title: "Mixed test", questions: shuffle(questions) });
}
/** Words to leave out: a fresh draw every time. */
async function gapsIn(q) { const { words } = await B.ayahWords(...q.ayah, get("set:layout")).catch(() => ({ words: [] })), l = shuffle(words.filter((w) => w.w >= 0).map((w) => w.w)); return Object.assign(new Set(l.slice(0, Math.max(1, Math.round((l.length * q.hide) / 100)))), { of: l.length }); }
/** Recite it, look, then say how it went. In place of `instead` if given. shows: see aloud. */
function reveal(show, out, on, again, text, [s, a], opts, instead, shows) {
  const mark = (ok, w, more) => { note(s, a, ok, { w, ...more }); on(); }, open = btn("Show", async () => {
    open.disabled = true; const c = await B.ayahCanvas(s, a, 398, opts).catch(() => null); if (!c) { open.disabled = false; return toast("That didn't load. Try again."); }
    const said = el("div", { class: "pair", style: "margin-top:12px" }, btn("Missed", () => mark(false), "b"), btn("Got it", () => mark(true), "b main"));
    acts.remove(); if (instead) { instead.replaceWith(c); out.replaceChildren(said); } else out.replaceChildren(el("p", { class: "lab num" }, B.ref(s, a)), c, said);
  }, R.ready ? "b" : "b main"), acts = el("div", { class: R.ready ? "pair acts" : "acts" }, open, R.ready && btn("Recite", () => aloud(s, a - 1, 1, mark, again, `Recite ${instead === undefined ? `the ayah before ${s}:${a + 1}` : B.ref(s, a)}`, shows || undefined), "b main"));
  show(text, acts);
}
async function order(q, out, show, on, nextLabel) {
  const [s, a] = q.ayah, right = Array.from({ length: q.count }, (_, i) => a + i); let mixed = shuffle(right); if (mixed.every((x, i) => x === right[i])) mixed = [...right.slice(1), right[0]];
  const pics = await Promise.all(mixed.map((x) => B.ayahCanvas(s, x, 326, { em: 24, only: [0, 8] }))).catch(() => null); if (!pics) { toast("That didn't load. Try again."); return home(); }
  const put = []; let done = false;
  const rows = mixed.map((x, k) => { const no = el("span", { class: "no num" }), b = el("button", { type: "button", class: "opt nth", "aria-label": `Ayah ${k + 1} of the list`, onclick: () => { if (done) return; const p = put.indexOf(x); if (p >= 0) put.length = p; else put.push(x); draw(); } }, el("span", { class: "word" }, no, pics[k])); return { x, no, b }; });
  const check = btn("Check", () => {
    done = true; const ok = put.every((x, i) => x === right[i]); note(s, a, ok); check.parentNode.remove();
    rows.forEach((r) => { const p = put.indexOf(r.x); r.b.classList.add(right[p] === r.x ? "right" : "wrong"); r.no.textContent = r.x; });
    box.replaceChildren(...[...rows].sort((m, n) => m.x - n.x).map((r) => r.b));
    out.replaceChildren(el("p", { class: "num" }, ok ? "Right, that's the order." : "This is the order. The red ones were out of place."), el("div", { style: "margin-top:12px" }, btn(nextLabel, on, "b main")));
  }, "b main");
  const draw = () => { rows.forEach((r) => { const p = put.indexOf(r.x); r.no.textContent = p < 0 ? "" : p + 1; r.b.setAttribute("aria-pressed", String(p >= 0)); }); check.disabled = put.length < right.length; };
  const box = el("div", {}, rows.map((r) => r.b)); draw(); show(`From ${B.surah(s).name}. Tap these in the order they come.`, box, el("div", { class: "acts" }, check));
}
function recite(q, out, show, on, again) {
  const [s, a] = q.ayah, n = q.count, mark = (ok, w, more) => { note(s, n === 1 ? a + 1 : a, ok, { w, ...more }); on(); };
  const open = btn("Show", async () => {
    open.disabled = true; const l = await Promise.all(Array.from({ length: n }, (_, i) => B.ayahCanvas(s, a + 1 + i, 398, { em: 26 }))).catch(() => null);
    if (!l) { open.disabled = false; return toast("That didn't load. Try again."); }
    acts.remove(); out.replaceChildren(el("p", { class: "lab num" }, n === 1 ? B.ref(s, a + 1) : `${B.ref(s, a + 1)} to ${a + n}`), ...l, el("div", { class: "pair", style: "margin-top:12px" }, btn("Missed", () => mark(false), "b"), btn("Got it", () => mark(true), "b main")));
  }, R.ready ? "b" : "b main"), acts = el("div", { class: R.ready ? "pair acts" : "acts" }, open, R.ready && btn("Recite", () => aloud(s, a, n, mark, again), "b main"));
  show(n === 1 ? "Recite the ayah that comes next." : `Carry on from here. Recite the next ${n} ayahs.`, acts);
}
function onWhich(q, out, show, on, nextLabel) {
  const [s, a] = q.ayah, n = B.pageOf(s, a), i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: "Page number", "aria-label": "Page number" });
  const check = btn("Check", () => {
    const v = +i.value; if (!v) return i.focus(); const d = Math.abs(v - n); note(s, a, d === 0, d ? { g: v } : {}); i.disabled = true; acts.remove();
    out.replaceChildren(el("p", { class: "num" }, d ? `It's page ${n}. You were ${d} ${d === 1 ? "page" : "pages"} off.` : `Right, page ${n}.`), el("small", { class: "num" }, B.ref(s, a)), el("div", { style: "margin-top:12px" }, btn(nextLabel, on, "b main")));
  }, "b main");
  const acts = el("div", { class: "acts" }, check); i.addEventListener("keydown", (e) => e.key === "Enter" && check.click());
  show("Which page is this ayah on?", i, acts);
}

export const tests = { which, similar };
