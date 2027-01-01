// Recite from memory on the page: words appear as they're said, and mistakes are marked. The judging is in recite/.
import * as B from "./book.js";
import * as H from "./hide.js";
import { app, go, showBar, paint, GRADES } from "./main.js";
import { get, grade, setGrade } from "./state.js";
import * as S from "./sync.js";
import * as sound from "./sound.js";
import { open as openMic } from "./mic.js";
import { someWords } from "./audio.js";
import { el, btn, sheet, closeSheet, sheetOpen, toast, icon } from "./ui.js";
export const ready = true;
/** Whether mistakes are looked for. Both off for now: it only follows along. on: in Recite, off at the reader's wish since 31 December 2026. test: in the answers of a test, off since 1 January 2027; the reader says how it went.
 * A fast reader once got buzzed for marks the second listening would have removed, so the beep is only for words that are surely wrong or missing, and never while the listener is slowing a fast reader down. */
export const checks = { on: false, test: false };
export let active = null; // {mask, tap, mistake, now}: the page belongs to the recitation
let mic, misses = 0; // mic: opened in the tap, until the listener takes it over
let over, helped, asking, asked, giving, waiting, fetching, still, following, run, checking, passage, shown, peeks, follow, live, told, describe, module, lock, ui, quiz, ending;

/** For a question that listens by itself: lets sound play, and through which context. */
export const warmSound = sound.ready, lend = sound.lend;
export { openMic };
/** For tests: another listener in place of the real one. */
export const use = (m) => (module = Promise.resolve(m));
/** listener: also starts the listener itself, if this phone has it, so it hears them sooner after the tap. */
export const warm = (listener) => { module ??= import("./recite/listen.js").catch(() => { module = null; }); if (listener && localStorage.getItem("quran.listener")) module.then((m) => m?.warmUp?.()); return module; };
const at = (p, w) => `${p.n}:${w.i}`;
const fade = (t) => Math.max(0, 1 - (performance.now() - t) / 180);
const kindOf = (p, w) => { const e = passage?.cell(p.n, w.i); return e && marks.get(e.i); };
let marks = new Map();

/** quiz: {to: last ayah to recite, as its place in the mushaf, open: may stop sooner, shows(surah, ayah, word): whether the question showed that word, done(ok, words, more): the answer, with the words it marked as [surah, ayah, word] and more.h, how many words they were helped with, cue: what to say in place of "carry on from", back(): the question again} */
export async function begin(start, feed, q) {
  const own = feed ? null : openMic(); sound.ready(); // both only work inside the tap, before anything is waited for
  closeSheet(true); await stopQuietly(true); mic = own; quiz = q; clearTimeout(ending); ending = null;
  const [s, a] = start, first = B.pageOf(s, a), follows = (following = !(q ? checks.test : checks.on)), hide = q ? "all" : follows ? "page" : get("set:recite"), g0 = B.gid(s, a), layout = get("set:layout");
  passage = null; shown = new Map(); marks = new Map(); peeks = 0; over = null; helped = new Set(); told = new Set(); follow = first; live = false;
  active = {
    start, layout,
    mask(p, w) {
      const g = B.gid(w.s, w.a); if (q) { if (q.shows?.(w.s, w.a, w.w)) return 0; if (g < g0 - (q.cue ? 0 : 1) || g > q.to) return 1; if (over && g >= g0) return fade(over); } // what the question showed, and the ayah that was asked about
      if ((g < g0 && (q || !follows)) || hide === "none") return 0;
      if (follows && !q) { if (shown.has(at(p, w))) H.reveal(p, w); return H.amount(p, w); } // the page as it was, and what's been said stays
      const t = shown.get(at(p, w)); if (t != null) return fade(t);
      return hide === "all" ? 1 : H.amount(p, w);
    },
    tap(p, w) {
      if (q && (B.gid(w.s, w.a) < g0 || B.gid(w.s, w.a) > q.to)) return true;
      if (active.mask(p, w) >= 1) { shown.set(at(p, w), performance.now()); if (live) peeks++; return true; }
      const e = passage?.cell(p.n, w.i), x = e && passage.all.find((y) => y.word === e); if (x && (marks.has(e.i) || !live)) one(x);
      return false;
    },
    mistake: kindOf,
    now(p) { const e = giving || (live && passage?.at >= 0 && passage.words[passage.at]); return e && !e.optional && e.page === p.n && (follows || hide !== "all") ? { s: e.s, a: e.a, w: e.w } : null; },
  };
  go(first); bar("Getting ready", "Start when it says Listening", btn("Cancel", () => stopQuietly(), "b"));
  const m = await warm(); if (mic !== own || !active) return own?.release();
  if (!m) return failed();
  describe = m.describe; mic = null;
  run = m.recite({
    opened: own,
    start, follow: follows, until: q && B.fromGid(q.to), layout, first, count: B.count(), page: (n) => B.loadPage(n, layout), feed,
    onStatus: (t) => ui?.text(t), onAgain: (n) => again(n),
    onLive: () => { live = true; misses = 0; try { localStorage.setItem("quran.listener", 1); } catch {} sound.lend(run?.context); if (follows) listening(); else bar("Listening", q ? q.cue || `Carry on from ${s}:${a - 1}` : "Recite when you're ready", btn("Finish", finish, "b main")); awake(); paint(); },
    onSay: (x) => { x.help ? ask() : give(x.words); },
    onLevel: (db) => ui?.level(Math.max(0, Math.min(1, (db + 60) / 50))),
    onChange: update, onError: failed,
  });
}
function update(x) {
  if (!active) return; passage = x;
  const t = performance.now(); let fresh = false;
  for (const [cell, e] of x.cells) { if ((e.i > x.at && !following) || shown.has(cell)) continue; const y = x.judged(e.i); if (y && (y.said || y.sure)) { shown.set(cell, t); fresh = true; } }
  marks = new Map(inside(x.mistakes).map((y) => [y.word.i, y.kind])); const n = marks.size;
  if (live && quiz && !quiz.open && !ending && !giving && (following ? x.done : saidAll(x))) ending = setTimeout(following ? howWasIt : finish, following ? 900 : 1300); // the last word needs a moment to be heard whole
  if (live) { const news = [...marks.keys()].filter((i) => !told.has(i)); if (news.length) { news.forEach((i) => told.add(i)); if (get("set:beep") && !x.fast && news.some((i) => marks.get(i) !== "maybe")) sound.beep(); ui?.pulse(); } }
  if (asking && x.at > asked + 2) listening(); // carried on without help
  if (following && live && x.at >= 0 && !asking && !giving) { if (x.at !== still?.at || x.heard !== still.heard) still = { at: x.at, heard: x.heard, t }; else if (t - still.t > 2500) ready2(); }
  if (live && x.at >= 0 && !asking && !giving) ui?.note(following ? B.ref(x.words[x.at].s, x.words[x.at].a) : n ? `${n} to check` : "No mistakes so far");
  paint(fresh ? 200 : 0);
  const e = x.words[x.at], page = following && e && x.ended && x.words[x.at + 1]?.page > e.page ? e.page + 1 : e?.page; // turn with the reader, unless they've gone elsewhere
  if (live && page && page !== follow && !giving) { if (app.n === follow && !sheetOpen()) go(page, { animate: true }); follow = page; }
}
const inside = (l) => (quiz ? l.filter((y) => B.gid(y.word.s, y.word.a) <= quiz.to) : l);
const saidAll = (x) => { const i = x.words.findLastIndex((e) => B.gid(e.s, e.a) === quiz.to); return i >= 0 && x.at >= i; };
async function finish() {
  clearTimeout(ending); if (!run) return; const r = (checking = run); run = null; live = false; bar("Checking the last words", "");
  let x; try { x = await r.stop(); } catch (e) { return checking === r && failed(e); } finally { asleep(); }
  if (checking !== r) return; checking = null;
  if (!x || x.at < 0) { if (quiz) return stuck("That didn't match what comes next. Try again, or look at the answer."); end(); return sheet("Recite", [el("p", {}, "That didn't match the ayahs from where you started. Check the starting ayah and try again.")]); }
  update(x); for (const c of x.cells.keys()) if (!shown.has(c)) shown.set(c, performance.now()); paint(200);
  const n = marks.size; bar(n ? `${n} to check` : "No mistakes found", n ? "Tap a marked word to see why" : "", btn("Results", results, "b main")); results();
}
/** The end of an answer that wasn't judged: all of it shows, and the reader says how it went. */
function howWasIt() {
  if (!active || !quiz) return; clearTimeout(ending); ending = null; const r = run, q = quiz, from = active.start, n = helped.size, h = n + peeks; hush(); sound.lend(null); run = null; live = false; r?.stop(true).catch(() => {}); asleep(); over = performance.now();
  const leave = (ok) => { quiz = null; end(); q.done(ok, [], h ? { h } : {}); }, count = (k) => `${k} ${k === 1 ? "word" : "words"}`;
  bar("How was it?", [n && `Helped with ${count(n)}`, peeks && `${n ? "u" : "U"}ncovered ${peeks}`].filter(Boolean).join(", "), el("button", { type: "button", class: "ib", "aria-label": "Recite it again", onclick: () => begin(from, null, q) }, icon("repeat")), btn("Missed", () => leave(false), "b"), btn("Got it", () => leave(true), "b main")); paint(200);
}
/** Ends without results. A test goes back to its question, unless another recitation is starting. */
async function stopQuietly(on) { const r = run, q = quiz; run = quiz = null; end(); if (q && !on) q.back(); if (r) await r.stop(true).catch(() => {}); }
function stuck(text, again = "Try again", go) { const q = quiz, from = active.start; quiz = null; end(); sheet("Recite", [el("p", {}, text), el("div", { class: "pair" }, btn("Without the microphone", q.back, "b"), btn(again, go || (() => begin(from, null, q)), "b main"))], { back: q.back }); }
function end() { mic?.release(); mic = null; hush(); sound.lend(null); checking?.skip?.(); checking = null; active = passage = null; live = false; marks = new Map(); ui = null; showBar(null); asleep(); }
/** A fast recitation is heard twice, which takes a few seconds. */
function again(n) { if (!checking || !active) return; if (!ui.again) { bar("That was fast. Checking again", "", btn("Skip", () => checking?.skip(), "b")); ui.again = true; } ui.note(`${n}%`); }
const WHY = { denied: "The microphone is blocked. Allow it for this app in your settings, then try again.", missing: "This phone didn't offer a microphone. Try again.", waiting: "The microphone wasn't allowed yet. Try again, and tap Allow when your phone asks.", silent: "No sound is coming from the microphone. Another app or a call may be using it." };
/** Trying again runs in a tap of its own, which is what an iPhone wants. If that doesn't help either, starting the app again does. */
function failed(e) {
  if (e) console.warn(e); run = checking = null; const fresh = navigator.onLine && e?.reason !== "denied" && ++misses > 1, why = WHY[e?.reason] || (navigator.onLine ? "Listening didn't start or was cut off." : "This needs a connection the first time.");
  const again = fresh ? "Open the app again" : "Try again", reopen = () => { try { sessionStorage.setItem("quran.recite", quiz ? "" : "1"); } catch {} location.reload(); };
  if (quiz && active) return stuck(why, again, fresh && reopen);
  const x = passage?.words[passage.at], from = x ? [x.s, x.a] : active?.start; quiz = null; end(); sheet("Recite", [el("p", {}, why), from && btn(again, fresh ? reopen : () => begin(from), "b main")]);
}
function bar(text, note, ...buttons) {
  const b = el("b", {}, text), s = el("small", { class: "num" }, note), l = el("i", {});
  showBar({ el: el("div", { class: "bar" }, el("span", { class: "level" }, l), el("span", { class: "grow", role: "status" }, b, s), ...buttons, !live && run == null && !over && el("button", { type: "button", class: "ib", "aria-label": "Close", onclick: () => stopQuietly() }, icon("close"))) });
  ui = { text: (t) => (b.textContent = t), note: (t) => s.textContent !== t && (s.textContent = t), pulse: () => { const e = b.parentNode; e.classList.remove("pulse"); e.offsetWidth; e.classList.add("pulse"); }, level: (v) => (l.style.transform = `scaleX(${v})`) };
}

/* ---------- help for someone who's stuck ---------- */
const listening = () => { clearTimeout(waiting); asking = false; run?.asking?.(false); bar("Listening", passage?.at >= 0 ? B.ref(passage.words[passage.at].s, passage.words[passage.at].a) : quiz ? quiz.cue || `Carry on from ${active.start[0]}:${active.start[1] - 1}` : "Read from anywhere on this page", btn("Help", ask, "b"), stopper()); };
/** An answer that's finished is looked at; anything else just ends. */
const stopper = () => (quiz ? btn("Done", howWasIt, "b main") : btn("Stop", () => stopQuietly(), "b main"));
/** The next n words to help with. In an answer that's the next ones still hidden. */
function coming(n) {
  if (!passage) return []; const l = passage.next?.(quiz ? 80 : n, app.n) || []; if (!quiz) return l; const open = new Set(); for (const [cell, e] of passage.cells) if (shown.has(cell)) open.add(e);
  const left = l.filter((e) => B.gid(e.s, e.a) <= quiz.to), i = left.findIndex((e) => !open.has(e) && !quiz.shows?.(e.s, e.a, e.w)); return i < 0 ? [] : left.slice(i, i + n);
}
const numbered = (words) => words.map((e) => [e.s, e.a, +e.key.split(":")[2]]);
/** Has the next words at hand, so they play the moment they're asked for. */
function ready2() {
  const words = coming(3), key = words[0]?.key; if (!key || fetching === key) return; fetching = key;
  someWords(numbered(words)).then((l) => Promise.all(l.map((x) => sound.fetched(x.url)))).catch(() => { if (fetching === key) fetching = null; });
}
/** How many words? Said or tapped. */
function ask() {
  if (!live || !following || giving) return; clearTimeout(waiting); waiting = setTimeout(listening, 7000); ready2(); if (asking) return;
  asking = true; asked = passage?.at ?? -1; run.asking?.(true); bar("How many words?", "Say it, or tap", ...[1, 2, 3].map((n) => el("button", { type: "button", class: "b n num", "aria-label": `${n} ${n === 1 ? "word" : "words"}`, onclick: () => give(n) }, n)));
}
/** For a question that listens by itself: says these words, each [surah, ayah, word from 1], and calls light(i) as each begins. mine(): whether it's still wanted. */
export async function speak(words, mine, light) {
  const list = await someWords(words); if (!mine()) return; const p = await sound.stretch(list, mine); if (!mine()) return p.stop(); hush(p); let i = 0;
  if (light) list.forEach((g, k) => g.words.forEach((w) => { const j = i++; p.timers.push(setTimeout(() => mine() && light(j), p.start[k] + g.at(w[2]) * 1000)); })); await p.done; hush();
}
export const quiet = () => hush();
/** Plays the next words. They stay hidden if they were: the reader still has to say them. */
async function give(n) {
  if (!live || !following || giving) return; const r = run, x = passage, words = coming(n); if (!words.length) return listening();
  clearTimeout(ending); ending = null; if (quiz) words.forEach((w) => helped.add(w));
  clearTimeout(waiting); asking = false; r.asking?.(false); r.rest?.(true); giving = words[0]; x.gave(words);
  const page = words[0].page; if (page !== app.n && !sheetOpen()) go(page, { animate: true }); follow = page;
  bar(n === 1 ? "The next word" : `The next ${words.length} words`, "", stopper()); paint();
  const mine = () => run === r && live; let late = false; const soon = (x) => Promise.race([x, new Promise((_, no) => setTimeout(() => { late = true; no(Error("slow")); }, 6000))]);
  try {
    const list = await soon(someWords(numbered(words))); if (!mine()) return; ui.note(list[0].name);
    const p = await soon(sound.stretch(list, () => mine() && !late)); if (!mine()) return p.stop(); hush(p);
    list.forEach((g, i) => g.words.forEach((w) => { const e = words.find((y) => y.s === w[0] && y.a === w[1] && +y.key.split(":")[2] === w[2]); p.timers.push(setTimeout(() => { if (mine() && giving) { giving = e; if (e.page !== follow) { follow = e.page; if (!sheetOpen()) go(e.page, { animate: true }); } paint(); } }, p.start[i] + g.at(w[2]) * 1000)); }));
    await p.done; if (!mine()) return;
  } catch (e) { // no sound: show them
    if (!mine()) return; console.warn(e); for (const w of words) for (const [cell, y] of x.cells) if (y === w) shown.set(cell, performance.now()); x.seen?.add(words[0].i);
    ui.text(n === 1 ? "Here's the word" : "Here are the words"); ui.note(navigator.onLine ? "The reciter didn't load" : "No connection for the reciter"); paint(200); await new Promise((y) => setTimeout(y, 2500)); if (!mine()) return;
  }
  hush(); r.rest?.(false); still = null; listening(); paint();
}
let speaking;
function hush(p) { clearTimeout(waiting); if (speaking && speaking !== p) { speaking.timers.forEach(clearTimeout); speaking.stop(); } speaking = p || null; if (p) p.timers ??= []; else { asking = false; giving = null; } }

/* ---------- results ---------- */
function detail(x) { const d = describe(x); return [el("span", { class: `tag ${x.kind === "maybe" ? "maybe" : ""}` }, d.title), el("small", { class: "num" }, B.ref(x.word.s, x.word.a)), d.why && el("small", {}, d.why), d.heard && el("small", {}, "Heard: ", el("bdi", { lang: "ar", style: "font-size:18px" }, d.heard))]; }
async function one(x) {
  const c = await B.ayahCanvas(x.word.s, x.word.a, 370, { em: 25, mark: [x.word.w, x.word.w + 1] }).catch(() => null);
  if (!active) return; sheet(x.kind ? describe(x).title : B.ref(x.word.s, x.word.a), [x.kind ? el("div", {}, detail(x).slice(1)) : el("p", {}, "This word wasn't marked."), c, !live && passage?.clip && wrong(x)], { dim: false });
}
/** The reader disagrees with the checker. Their voice only leaves the phone if they tap Send here. */
const sentAlready = new WeakSet();
function wrong(x) {
  const box = el("div", {}), clip = passage.clip(x); if (!clip) return null;
  const ask = btn(x.kind ? "This mark is wrong" : "I made a mistake here", () => {
    if (!S.account.signedIn) return box.replaceChildren(el("p", {}, "To send this, turn on Backup first, under More."));
    const send = btn("Send", async () => {
      send.disabled = true; const slip = x.slip && { kind: x.slip.kind, expected: x.slip.expected, heard: x.slip.heard, last: x.slip.last, score: x.slip.score ?? x.slip.fit };
      try { await S.sendClip({ says: x.kind ? "wrong mark" : "missed mistake", word: x.word.key, from: active?.start?.join(":"), state: x.kind || "said", slip, heard: x.heard, expected: x.word.forms.slice(0, 4), at: +clip.at.toFixed(2), pace: clip.pace, rate: 16000, version: window.VERSION, layout: get("set:layout") }, clip.pcm); sentAlready.add(x.word); box.replaceChildren(el("p", {}, "Sent. It'll be used to make the checker better.")); }
      catch (e) { send.disabled = false; toast(navigator.onLine ? e.message : "This needs a connection"); }
    }, "b main");
    box.replaceChildren(el("p", { style: "margin-bottom:10px" }, `Send ${Math.round(clip.pcm.length / 16000)} seconds of your voice around this word? Claude uses it to make the checker better. It's kept with your backup.`), el("div", { class: "pair" }, btn("Don't send", () => box.replaceChildren(ask), "b"), send));
  }, "b wide");
  box.append(sentAlready.has(x.word) ? el("p", {}, "You sent this one.") : ask); return box;
}
function results() {
  if (!passage) return; const x = passage, said = inside(x.all).filter((y) => y.said), a = said[0].word, z = said.at(-1).word, bad = inside(x.mistakes); if (!said.length) return quiz && stuck("That didn't match what comes next. Try again, or look at the answer.");
  const list = el("div", {}, bad.map((y) => { const b = el("button", { type: "button", class: "opt", onclick: () => { closeSheet(); go(y.word.page, { s: y.word.s, a: y.word.a }); } }, el("span", { class: "word" }, el("span", { class: "grow" }, detail(y)))); B.ayahCanvas(y.word.s, y.word.a, 200, { one: y.word.w, em: 34 }).then((c) => b.firstChild.append(c)).catch(() => {}); return b; }));
  if (quiz) {
    // A guess about one letter or harakah doesn't cost the answer, and the reader has the last word.
    const q = quiz, whole = q.open || saidAll(x), good = whole && !peeks && !bad.some((y) => y.kind !== "maybe"), leave = (ok) => { quiz = null; closeSheet(true); end(); q.done(ok, bad.filter((y) => y.kind !== "maybe").slice(0, 12).map((y) => [y.word.s, y.word.a, y.word.w])); };
    return sheet(good ? "Right" : whole ? `${bad.length || peeks} to check` : "Not finished", [
      el("p", { class: "num" }, `You recited ${B.ref(a.s, a.a)}${z.a !== a.a ? ` to ${z.a}` : ""}.${peeks ? ` You uncovered ${peeks} ${peeks === 1 ? "word" : "words"}.` : ""}`), bad.length > 0 && list, !good && el("p", { class: "lab" }, "This counts as missed, unless you say otherwise."),
      el("div", { class: "pair" }, btn(good ? "Count as missed" : "Count as right", () => leave(!good), "b"), btn("Next", () => leave(good), "b main")), btn("Recite it again", () => begin(active.start, null, q), "b wide"),
      el("small", {}, "It can miss a mistake, and it marks about 2 right words in 100."),
    ], { tall: bad.length > 2 });
  }
  const pages = [...new Set(said.map((y) => y.word.page))];
  const rate = (n) => { const box = el("div", { class: "grades", role: "group", "aria-label": `How well you know page ${n}` }), fill = () => box.replaceChildren(...[3, 2, 1].map((v) => el("button", { type: "button", class: `g${v} ${grade(n) === v ? "on" : ""}`, "aria-pressed": String(grade(n) === v), onclick: () => { setGrade(n, grade(n) === v ? null : v); fill(); } }, GRADES[v]))); fill(); return el("div", {}, el("p", { class: "lab num", style: "margin:0" }, `Page ${n}`), box); };
  sheet(bad.length ? `${bad.length} to check` : "No mistakes found", [
    el("p", { class: "num" }, `You recited ${B.ref(a.s, a.a)}${z.s !== a.s ? ` to ${B.ref(z.s, z.a)}` : z.a !== a.a ? ` to ${z.a}` : ""}.${peeks ? ` You uncovered ${peeks} ${peeks === 1 ? "word" : "words"}.` : ""}`),
    bad.length > 0 && list, el("div", { class: "gap" }, el("p", { class: "lab" }, "How well do you know it?"), pages.map(rate)),
    bad.length > 0 && el("small", {}, "If a mark is wrong, close this, tap the word and say so."),
    el("div", { class: "pair" }, btn("Again", () => begin(active.start), "b"), btn("Done", () => { closeSheet(); end(); }, "b main")),
    el("small", {}, "It can miss a mistake, and it marks about 2 right words in 100."),
  ], { tall: bad.length > 2 });
}

/* ---------- the phone ---------- */
async function awake() { try { lock = await navigator.wakeLock?.request("screen"); if (!live) asleep(); } catch {} }
function asleep() { lock?.release().catch(() => {}); lock = null; }
document.addEventListener("visibilitychange", () => { if (document.hidden && (run || mic)) live && !following ? finish() : stopQuietly(); }); // iPhone cuts the microphone off
