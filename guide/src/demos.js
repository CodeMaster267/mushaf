// The parts you can touch on the guide itself. Quran text is always drawn from the app's data by ayah number.
import * as B from "../../app/src/book.js";
import { get, set } from "../../app/src/state.js";
import { el, icon, btn, chips, toggle, sheet, closeSheet, toast } from "../../app/src/ui.js";
import { player, play, stop, toggle as playPause, skip, speed, current, word as sounded, voice as heardFrom, prime, reciter, someWords } from "../../app/src/audio.js";
import * as sound from "../../app/src/sound.js";
import { compare } from "../../app/src/alike.js";
import { READERS } from "../../app/src/readers.js";
import { scramble, match } from "../../app/src/puzzle.js";
import { speak, quiet, warmSound } from "./recite-demo.js";
import { arabic } from "../../app/src/ayahs.js";
import { Scene, Gaps, fullPage, calm, live } from "./scene.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const lab = (t) => el("p", { class: "lab" }, t);
const swap = (box, ...kids) => { box.replaceChildren(...kids.flat().filter(Boolean)); if (!calm.matches) box.animate({ opacity: [0, 1] }, { duration: 220, easing: "ease-out" }); };

/* ---------- who is reading ---------- */
export function who(box) {
  const [one, two] = READERS, marks = { [one.id]: { 1: 3, 2: 3, 4: 2, 5: 3, 6: 1, 7: 2, 8: 3, 9: 3, 10: 2 }, [two.id]: { 1: 3, 2: 2, 3: 3, 12: 1, 13: 2, 14: 3, 15: 3, 16: 3 } };
  const phone = el("div", { class: "asks" }); box.append(phone); ask();
  function ask() {
    const name = (r) => el("button", { type: "button", "aria-label": `I'm ${r.name}`, onclick: async (e) => { if (q.classList.contains("picked")) return; e.currentTarget.classList.add("on"); q.classList.add("picked"); app(r, q); await wait(calm.matches ? 0 : 620); q.classList.add("out"); await wait(400); q.remove(); } }, r.name);
    const q = el("section", { class: "who", "aria-label": `Are you ${one.name} or ${two.name}?` }, el("p", {}, "Are you"), name(one), el("div", { class: "or", "aria-hidden": "true" }, el("i", {}, "or")), name(two), el("small", {}, "It asks once on this phone. You can switch under More.")); phone.replaceChildren(q);
  }
  function app(r, over) {
    const other = r === one ? two : one, mine = marks[r.id], grid = el("div", { class: "grid" }), inside = el("div", { class: "inside" }, el("h3", {}, `${r.name}'s pages`), lab("Juz 1. Tap a page to change its mark."), grid,
      el("button", { type: "button", class: "row", onclick: () => app(other) }, icon("who"), el("span", { class: "grow" }, `Reading as ${r.name}`, el("small", {}, `Switch to ${other.name}`)), icon("go")), btn("Ask me again", ask, "b"));
    const draw = () => grid.replaceChildren(...Array.from({ length: 21 }, (_, i) => i + 1).map((x) => el("button", { type: "button", class: mine[x] ? "g" + mine[x] : "", "aria-label": `Page ${x}${mine[x] ? ", " + GRADES[mine[x]] : ""}`, onclick: () => { mine[x] = { 0: 3, 3: 2, 2: 1, 1: 0 }[mine[x] || 0]; draw(); } }, x))); draw();
    if (over) return phone.prepend(inside); phone.replaceChildren(inside); if (!calm.matches) inside.animate({ opacity: [0, 1] }, { duration: 260 });
  }
}

/* ---------- turning and finding ---------- */
export async function turn(box) {
  const strip = el("div", { class: "strip", dir: "rtl", tabindex: 0, "aria-label": "Pages of Al-Kahf" }), at = el("p", { class: "at num" }, " ");
  box.append(strip, at, el("h3", {}, "Jump by voice"), voice());
  const W = Math.round(Math.min(330, box.clientWidth * 0.8)), H = Math.round(W * 1.78), first = B.pageOf(18, 1), pages = [0, 1, 2, 3, 4].map((i) => first + i);
  strip.style.setProperty("--w", W + "px"); strip.style.setProperty("--side", (box.clientWidth - W) / 2 + "px");
  const cards = pages.map((n) => { const c = el("canvas", { class: "sheetlet" }); c.style.cssText = `width:${W}px;height:${H}px`; strip.append(c); return c; });
  let raf = 0;
  const move = () => { raf = 0; const mid = strip.getBoundingClientRect().left + strip.clientWidth / 2; let best = 0, near = 1e9; cards.forEach((c, i) => { const r = c.getBoundingClientRect(), d = (r.left + r.width / 2 - mid) / W; if (Math.abs(d) < near) { near = Math.abs(d); best = i; } c.style.opacity = 1 - Math.min(0.72, Math.abs(d) * 0.72); }); at.textContent = `Al-Kahf, page ${pages[best]}`; };
  strip.addEventListener("scroll", () => (raf ||= requestAnimationFrame(move)), { passive: true });
  for (const [i, c] of cards.entries()) { await fullPage(c, pages[i], W, H); if (!i) move(); }
  let x0 = null, s0; // a mouse can drag it too
  strip.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") { x0 = e.clientX; s0 = strip.scrollLeft; strip.style.scrollSnapType = "none"; strip.setPointerCapture(e.pointerId); } });
  strip.addEventListener("pointermove", (e) => { if (x0 != null) strip.scrollLeft = s0 - (e.clientX - x0); });
  const up = (e) => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; const i = Math.round(-s0 / (W + 14)) + (Math.abs(dx) > 40 ? Math.sign(dx) : 0); strip.scrollTo({ left: -Math.max(0, Math.min(4, i)) * (W + 14), behavior: "smooth" }); setTimeout(() => (strip.style.scrollSnapType = ""), 500); };
  strip.addEventListener("pointerup", up); strip.addEventListener("pointercancel", up);
}
function voice() {
  const stage = el("div", { class: "stage" }), say = el("p", {}, "Recite any part of an ayah and the app opens its page. This example plays by itself, so your microphone stays off."), level = el("i", {}), go = btn("Show an example", run, "b", "mic");
  const box = el("div", { class: "voice" }, say, el("div", { class: "meter" }, level), stage, go, el("small", {}, "In the app, tap the page and then the microphone. The first time it downloads about 42 MB. Your voice never leaves the phone."));
  let busy;
  async function run() {
    if (busy) return; busy = true; go.disabled = true; say.textContent = "Listening. Recite any ayah.";
    const holder = el("div", {}); swap(stage, holder);
    const s = await new Scene(holder, { span: [67, 5, 5], write: false }).ready, heard = s.words().filter((w) => w.a === 5);
    s.hide(() => true, true);
    const beat = setInterval(() => (level.style.width = 30 + Math.random() * 60 + "%"), 110);
    for (const w of heard.slice(0, 7)) { await wait(330); s.reveal(w); }
    await wait(450); clearInterval(beat); level.style.width = 0;
    const page = el("div", {}); swap(stage, page); const p = new Scene(page, { span: [67, 4, 7], max: 6 }); p.flash = { s: 67, a: 5 }; await p.ready;
    say.textContent = `Found it: ${B.ref(67, 5)}, page ${B.pageOf(67, 5)}.`; go.disabled = false; go.lastChild.textContent = "Show it again"; busy = false;
  }
  return box;
}

/* ---------- hiding ---------- */
/* ---------- bigger text, and ayah by ayah ---------- */
/** The words of one ayah with their pages, the way ayahs.js wants them. */
const wordsOf = async (s, a) => { const p = await B.loadPage(B.pageOf(s, a)); return p.words.filter((w) => w.s === s && w.a === a).map((w) => ({ p, w })); };
const meant = async (s, a, words) => B.meanings(await B.json(`words/${s}`), a, words.filter((x) => x.w.w >= 0).length);
export async function view(box) {
  // a small phone: everything in it is laid out for 440 points, like the real one, and then shrunk
  const V = 440, W = Math.round(Math.min(box.clientWidth, (innerHeight * 0.8) / 1.72)), H = Math.round(W * 1.72), k = W / V, S = 67, sizes = { page: 1, ayah: 1 }; let mode = "page", gloss = false, showtr = true;
  const shelf = el("div", { class: "views", tabindex: 0, role: "region", "aria-label": "Example page", style: `width:${W + 2}px;height:${H + 2}px` }), slab = el("div", { class: "slab inset panel" }), pick = chips([["page", "Mushaf page"], ["ayah", "Ayah by ayah"]], mode, (v) => { mode = v; panel(); draw(true); });
  let draw = () => {}; // until the page is here
  const panel = () => {
    const [lo, hi] = mode === "page" ? [100, 250] : [70, 220], big = el("b", {}), note = el("span", {}), r = el("input", { type: "range", min: lo, max: hi, step: 5, value: sizes[mode] * 100, "aria-label": "Text size" });
    const say = () => { const v = Math.round(sizes[mode] * 100); big.textContent = v + "%"; note.textContent = mode === "ayah" ? "Text size" : v > 100 ? "Scroll down the page" : "As printed"; r.style.setProperty("--p", `${((v - lo) / (hi - lo)) * 100}%`); };
    r.addEventListener("input", () => { sizes[mode] = +r.value / 100; say(); draw(); }); say();
    slab.replaceChildren(pick, el("div", { class: "big" }, big, note), r, ...(mode === "ayah" ? [toggle("Word by word", gloss, (v) => { gloss = v; draw(); }, "The English meaning under each word"), toggle("Translations", showtr, (v) => { showtr = v; draw(); })] : []));
  };
  box.append(shelf, slab); panel(); // at its full height from the start, so what comes after it never moves
  const n = B.pageOf(S, 1), page = await B.loadPage(n), canvas = el("canvas", { role: "img", "aria-label": `Page ${n}, ${B.surah(S).name}` }), ayahs = el("div", { class: "ayahs", style: `width:${V}px;zoom:${k}` }); let parts = [];
  const words = await Promise.all([1, 2, 3, 4].map((a) => wordsOf(S, a))), means = await Promise.all(words.map((w, i) => meant(S, i + 1, w))), said = new Map();
  const paper = () => { const size = sizes.page, g = B.geometry(page, { W: V, H: H / k, sat: 0, sab: 0, size }), d = Math.min(size > 1.4 ? 2 : 3, Math.max(2, devicePixelRatio || 1)) * k; canvas.width = Math.round(V * d); canvas.height = Math.round(g.h * d); canvas.style.cssText = `width:${W}px;height:${Math.round(g.h * k)}px`; B.drawPage(canvas.getContext("2d"), page, g, { theme: B.theme(), tajweed: true }, { S: d, tx: 0, ty: 0 }); };
  const translated = (a) => SOURCES.map(([name, url, read], i) => { const key = `${a}:${i}`, p = el("p", {}, said.get(key) || "Loading"); if (!said.has(key)) fetch(url(S, a)).then((r) => { if (!r.ok) throw 0; return r.json(); }).then((j) => { said.set(key, clean(read(j))); p.textContent = said.get(key); }).catch(() => { p.textContent = "This one didn't load. Check your connection."; }); return el("div", { class: "tr" }, el("small", {}, name), p); });
  const list = () => { parts = words.map((w, i) => arabic(w, V - 40, { em: 30 * sizes.ayah, means: gloss ? means[i] : null })); ayahs.style.setProperty("--tr", Math.max(16, Math.min(25, 13.5 + 3.9 * sizes.ayah)) + "px"); ayahs.replaceChildren(...words.map((_, i) => el("article", {}, el("header", {}, el("span", { class: "num ref" }, `${S}:${i + 1}`)), el("div", { class: "ar", role: "img", "aria-label": B.ref(S, i + 1) }, parts[i].nodes), showtr && translated(i + 1)))); parts.forEach((x) => x.parts.forEach((p) => p.paint())); };
  /** Draws it again, with what's at the top staying there. */
  draw = (fresh) => { const was = shelf.scrollHeight - H > 1 ? shelf.scrollTop / shelf.scrollHeight : 0, kid = mode === "page" ? canvas : ayahs; if (shelf.firstChild !== kid) shelf.replaceChildren(kid); mode === "page" ? paper() : list(); shelf.scrollTop = fresh ? 0 : was * shelf.scrollHeight; };
  live.add({ paint: () => (mode === "page" ? paper() : parts.forEach((x) => x.refresh(true))) }); draw(true);
}
/** One ayah with the meaning under each word. */
async function glossed(s, a) {
  const w = await wordsOf(s, a), m = await meant(s, a, w).catch(() => null); if (!m) return toast("Word meanings didn't load");
  const ar = arabic(w, Math.min(480, innerWidth) - 40, { em: 31, means: m }); sheet(B.ref(s, a), [lab("Tap a word for more about it"), el("div", { class: "gloss", role: "img", "aria-label": `${B.ref(s, a)}, word by word`, onclick: (e) => { const o = ar.at(e.clientX, e.clientY); if (o && o.w.w >= 0) word(s, a, o.w.w); } }, ar.nodes), btn("Translation", () => translation(s, a), "b", "tr")]); ar.parts.forEach((p) => p.paint());
}

export async function hide(box) {
  const host = el("div", { class: "page" }), pct = el("b", {}, "100%"), note = el("span", {}), r = el("input", { type: "range", min: 0, max: 100, value: 100, "aria-label": "Percent of words hidden" });
  const slab = el("div", { class: "slab inset" }, el("div", { class: "big" }, pct, note), r, el("div", {}, lab("Always show the start of each ayah"), chips([[0, "No"], [1, "1 word"], [2, "2 words"], [3, "3 words"]], 1, (v) => { gaps.keep = v; gaps.apply(); })), el("div", {}, lab("Always show the end of each ayah"), chips([[0, "No"], [1, "1 word"], [2, "2 words"], [3, "3 words"]], 0, (v) => { gaps.tail = v; gaps.apply(); })), el("div", { class: "pair" }, btn("New gaps", () => { gaps.fresh(); gaps.apply(); }, "b"), btn("Show words", () => gaps.all(), "b")));
  box.append(host, slab);
  const s = await new Scene(host, { span: [2, 6, 10], max: 7, write: false }).ready, gaps = new Gaps(s, { pct: 100, keep: 1 });
  gaps.tell = (n, t) => { note.textContent = n ? `${n} of ${t} words hidden` : `${t} words, all showing`; };
  r.style.setProperty("--p", "100%"); r.addEventListener("input", () => { gaps.pct = +r.value; pct.textContent = r.value + "%"; r.style.setProperty("--p", r.value + "%"); gaps.apply(); });
  s.touch({ tap: (w) => gaps.tap(w) }); gaps.apply(true);
  new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); s.hide(() => false, true); setTimeout(() => gaps.apply(), 900); } }, { threshold: 0.7 }).observe(host); // watch it empty out once
}

/* ---------- holding an ayah ---------- */
const sounding = new Set();
player.listeners.add(() => { const c = current(); sounding.forEach((s) => { s.hl = c && !player.gap ? { s: c[0], a: c[1], w: sounded() } : s.first || null; s.paint(); }); });
const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];
/** The app's small player, for what plays from one surah. draw(on) is told when it should come and go. */
function playerBar(surah, draw) {
  const name = el("b", { class: "num" }), sub = el("small", { class: "num" }), pp = el("button", { type: "button", class: "ib", onclick: playPause }), sp = el("button", { type: "button", class: "ib num", "aria-label": "Speed", onclick: () => speed(SPEEDS[(SPEEDS.indexOf(get("set:speed")) + 1) % SPEEDS.length]) });
  const bar = el("div", { class: "bar still" }, el("div", { class: "grow" }, name, sub), sp, el("button", { type: "button", class: "ib", "aria-label": "Previous ayah", onclick: () => skip(-1) }, icon("prev", true)), pp, el("button", { type: "button", class: "ib", "aria-label": "Next ayah", onclick: () => skip(1) }, icon("next", true)), el("button", { type: "button", class: "ib", "aria-label": "Stop", onclick: stop }, icon("close")));
  let st;
  player.listeners.add(() => {
    const on = player.on && current()[0] === surah; draw(on); if (!on) return;
    name.textContent = B.ref(...current()); sub.className = player.error ? "err num" : "num"; const n = get("set:times") ?? 1;
    sub.textContent = player.error || (player.gap ? "Your turn" : heardFrom().name + (n !== 1 ? `, ${player.round}${n ? ` of ${n}` : ""}` : "")); sp.textContent = (get("set:speed") || 1) + "×";
    const i = player.playing || player.loading ? "pause" : "play"; if (i !== st) { st = i; pp.replaceChildren(icon(i, i === "play")); pp.setAttribute("aria-label", i === "play" ? "Play" : "Pause"); }
  });
  return bar;
}
/** Two words to play between, tapped on a scene. show(bar or null) puts its bar on the guide. */
function partPicker(s, show) {
  let on = false, first = null; const name = el("b", {}), sub = el("small", { class: "num" }), at = (w) => B.gid(w.s, w.a) * 1e3 + (w.w < 0 ? 999 : w.w);
  const end = () => { on = false; first = s.first = s.hl = null; s.paint(); show(null); }, bar = el("div", { class: "bar still" }, el("div", { class: "grow", role: "status" }, name, sub), el("button", { type: "button", class: "ib", "aria-label": "Cancel", onclick: end }, icon("close")));
  const draw = () => { name.textContent = first ? "Tap the last word" : "Tap the first word"; sub.textContent = first ? `From ${B.ref(first.s, first.a)}, word ${first.w + 1}` : "On the page above"; s.hl = s.first = first; s.paint(); show(bar); }; // the player can still be stopping, so the scene keeps this word itself
  const from = (w) => { first = { s: w.s, a: w.a, w: Math.max(0, w.w) }; draw(); };
  return { get on() { return on; }, end, start(w) { stop(); prime(); on = true; first = null; w ? from(w) : draw(); },
    tap(w) { if (!on) return; if (!first) return from(w); const [a, z] = [first, w].sort((x, y) => at(x) - at(y)); end(); play(B.gid(a.s, a.a), B.gid(z.s, z.a), a.w > 0 ? a.w : null, z.w < 0 ? null : z.w); } };
}
export async function hold(box) {
  const host = el("div", { class: "page" }); box.append(host);
  const s = await new Scene(host, { span: [2, 6, 9], max: 6 }).ready; sounding.add(s); let menu;
  const foot = el("div", { class: "foot" }), part = partPicker(s, (b) => foot.replaceChildren(...(b ? [b] : []))), bar = playerBar(2, (on) => { if (on ? foot.firstChild !== bar : foot.firstChild === bar) foot.replaceChildren(...(on ? [bar] : [])); }); box.append(foot);
  B.json("alike").then((d) => { s.alike = new Set(Object.keys(d.ayahs).filter((k) => d.ayahs[k].some((x) => x[1]))); s.wake(); }).catch(() => {});
  const close = () => { if (!menu) return; const m = menu; menu = null; m.classList.remove("in"); setTimeout(() => m.remove(), 200); s.flash = null; s.paint(); };
  addEventListener("pointerdown", (e) => { if (menu && !menu.contains(e.target)) close(); });
  s.touch({ tap: (w) => part.tap(w), hold: async (w, e) => {
    if (part.on) return part.tap(w); close(); navigator.vibrate?.(8); const { s: su, a } = w, key = `${su}:${a}`, marked = s.marked.has(key); s.flash = { s: su, a }; s.paint();
    const act = (i, t, f, solid) => el("button", { type: "button", onclick: () => { close(); f(); } }, icon(i, solid), t);
    const top = el("button", { type: "button", class: "top", disabled: w.w < 0, onclick: () => { close(); word(su, a, w.w); } }, el("span", { class: "grow" }, el("b", { class: "num", style: "font-weight:600" }, B.ref(su, a)), el("small", { class: "mean" }, " ")));
    const m = (menu = el("div", { class: "menu", role: "dialog", "aria-label": B.ref(su, a) }, top, el("div", { class: "acts" }, act("tr", "Translation", () => translation(su, a)), act("gloss", "Word by word", () => glossed(su, a)), act("play", "Play", () => play(B.gid(su, a), B.gid(su, a))), act("part", "Play part", () => part.start(w)), act("same", "Similar", () => similarTo(su, a)),
      act("mark", marked ? "Unmark" : "Bookmark", () => { marked ? s.marked.delete(key) : s.marked.add(key); s.paint(); toast(marked ? "Bookmark removed" : `Bookmarked ${B.ref(su, a)}`); }, marked), act("copy", "Copy", () => toast("In the app, this copies the ayah")), act("view", "Ayah view", () => toast("In the app, this opens the surah ayah by ayah")))));
    box.append(m); const y = e.clientY - box.getBoundingClientRect().top, h = m.offsetHeight; m.style.top = (e.clientY - h - 50 > 40 ? y - h - 44 : y + 44) + "px"; m.offsetHeight; m.classList.add("in");
    if (w.w >= 0) { const [d, c] = await Promise.all([B.json(`words/${su}`).catch(() => null), B.ayahCanvas(su, a, 300, { one: w.w, em: 27 }).catch(() => null)]); top.querySelector(".mean").textContent = d?.[a - 1][w.w]?.[0] || "Word meaning"; if (c) top.append(c); }
  } });
}
const SOURCES = [["Muhsin Khan", (s, a) => `https://api.quran.com/api/v4/quran/translations/203?verse_key=${s}:${a}`, (j) => j.translations[0].text], ["The Clear Quran", (s, a) => `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/eng-mustafakhattaba/${s}/${a}.json`, (j) => j.text], ["Saheeh International", (s, a) => `https://api.quran.com/api/v4/quran/translations/20?verse_key=${s}:${a}`, (j) => j.translations[0].text]];
const clean = (s) => new DOMParser().parseFromString(s.replace(/<sup[^>]*>.*?<\/sup>/gs, ""), "text/html").body.textContent.trim();
function translation(s, a) {
  sheet(B.ref(s, a), [lab("3 translations"), el("div", {}, SOURCES.map(([name, url, read]) => { const p = el("p", {}, "Loading"); fetch(url(s, a)).then((r) => { if (!r.ok) throw 0; return r.json(); }).then((j) => (p.textContent = clean(read(j)))).catch(() => { p.className = "err"; p.textContent = "This one didn't load. Check your connection and try again."; }); return el("div", { class: "tr" }, el("small", {}, name), p); }))]);
}
async function word(s, a, w) {
  const d = await B.json(`words/${s}`).catch(() => null); if (!d) return toast("Word meanings didn't load");
  const [mean, latin, root, lemma] = d[a - 1][w], c = await B.ayahCanvas(s, a, 380, { one: w, em: 52 }); c.style.margin = "0 auto";
  const step = (x) => d[a - 1][w + x] && word(s, a, w + x), nav = (i, t, x) => el("button", { type: "button", class: "ib", "aria-label": t, disabled: !d[a - 1][w + x], onclick: () => step(x) }, icon(i));
  const field = (l, v, ar) => v && el("div", { class: "row" }, el("span", { class: "lab", style: "margin:0;width:120px" }, l), el("span", { class: ar ? "grow ar" : "grow", dir: "auto", style: ar ? "color:var(--ink);text-align:right;font-size:25px" : "" }, v));
  sheet(B.ref(s, a), [el("div", { style: "display:flex;align-items:center" }, nav("back", "Next word", 1), el("div", { class: "grow" }, c), nav("go", "Previous word", -1)), el("div", { class: "list" }, field("Meaning", mean), field("Said as", latin), field("Root", root.replace(/ا/g, "أ"), true), field("Dictionary form", lemma, true))]);
}
const NOTE = { same: "Word for word the same", order: "Same words in a different order", vowel: "Only the vowels differ" };
/** Two ayahs with the words that differ lit, the way the app shows them. lit: start with the light on. */
async function pairCard(x, y, width, lit) {
  const c = compare(x.words, y.words), one = async (o, side) => { const plain = await B.ayahCanvas(o.s, o.a, width, { em: 23, ...side, diff: new Set(), gaps: new Set() }), full = await B.ayahCanvas(o.s, o.a, width, { em: 23, ...side }); return el("div", { class: "cmp" }, plain, full); };
  const [a, b] = await Promise.all([one(x, c.a), one(y, c.b)]), card = el("div", { class: `opt two pairs ${lit ? "lit" : ""}` }, el("small", { class: "num" }, B.ref(x.s, x.a)), a, el("div", { class: "to" }, el("small", { class: "num grow" }, B.ref(y.s, y.a))), b);
  return { card, note: NOTE[c.kind] };
}
async function similarTo(s, a) {
  const got = await Promise.all([B.json("alike"), B.json("text/hafs")]).catch(() => null); if (!got) return toast("Similar ayahs didn't load");
  const [d, text] = got, all = (d.ayahs[`${s}:${a}`] || []).slice(0, 3), W = Math.min(480, innerWidth) - 66, of = (x, y) => ({ s: x, a: y, words: text[x - 1][y - 1].split(" ") });
  if (!all.length) return sheet(`Similar to ${s}:${a}`, [el("p", {}, "No other ayah reads much like this one.")]);
  const box = el("div", {}); sheet(`Similar to ${s}:${a}`, [lab("The words that differ are lit. A thin line shows where a word is missing."), box], { tall: true });
  for (const [k] of all) { const [x, y] = k.split(":").map(Number), p = await pairCard(of(s, a), of(x, y), W, true); if (p.note) p.card.append(el("small", {}, p.note)); box.append(p.card); }
}
export async function similar(box) {
  const stage = el("div", {}), go = btn("Show the difference", () => { const on = stage.firstChild.classList.toggle("lit"); go.lastChild.textContent = on ? "Hide the difference" : "Show the difference"; }, "b wide"); let pairs;
  let at = 0; const show = async (i) => { at = i; const { card } = await pairCard(...pairs[i], box.clientWidth - 28); go.lastChild.textContent = "Show the difference"; swap(stage, card); };
  box.append(chips([[0, "Al-Baqarah"], [1, "Al-Isra"], [2, "Al-Mu'minun"]], 0, show), stage, go);
  pairs = await (await fetch("pairs.json")).json(); await show(0);
  addEventListener("theme", () => show(at));
}

/* ---------- reciting ---------- */
export async function recite(box) {
  const host = el("div", { class: "page" }), level = el("i", {}), head = el("b", {}, "Listening"), note = el("small", { class: "num" }, " "), foot = el("div", {}), said = lab("A made-up recitation plays, so your microphone stays off.");
  const start = btn("Watch an example", run, "b main", "recite"), bar = el("div", { class: "bar still" }, el("span", { class: "level" }, level), el("span", { class: "grow", role: "status" }, head, note)); foot.append(start); box.append(host, foot, said);
  const s = await new Scene(host, { span: [67, 1, 3], max: 6, write: false }).ready, all = s.words(), last = all.findIndex((x) => x.a === 3 && x.w === 4), end = last < 0 ? all.length - 1 : last, gone = (w) => all.indexOf(w) % 3 === 1; let busy;
  s.hide(gone, true);
  const stuck = all.findIndex((x) => x.a === 2), light = (w) => { s.hl = { s: w.s, a: w.a, w: w.w }; s.paint(); };
  /** The reader is stuck, asks for two words, and hears them. */
  async function helped(two) {
    said.textContent = "Stuck? Say “help, two”, and a reciter says the next two words."; head.textContent = "How many words?"; note.textContent = "Say it, or tap"; await wait(1500); head.textContent = "The next 2 words"; note.textContent = reciter().name; light(two[0]);
    try { const list = await someWords(two.map((w) => [w.s, w.a, w.w + 1])), p = await sound.stretch(list); setTimeout(() => light(two[1]), list[0].at(two[1].w + 1) * 1000); await p.done; } catch { await wait(700); light(two[1]); await wait(700); }
    head.textContent = "Listening"; said.textContent = "Then you carry on, and it follows again."; await wait(500);
  }
  async function run() {
    if (busy) return; busy = true; sound.ready(); s.hide(gone); foot.replaceChildren(bar); head.textContent = "Listening"; note.textContent = "Read from anywhere on this page"; await wait(700);
    said.textContent = "The word being read lights up, and hidden words come back once they're said.";
    const beat = setInterval(() => (level.style.transform = `scaleX(${0.2 + Math.random() * 0.7})`), 100);
    for (const [i, w] of all.slice(0, end + 1).entries()) { if (i === stuck + 3) await helped([w, all[i + 1]]); s.hl = { s: w.s, a: w.a, w: w.w }; s.reveal(w); s.paint(); note.textContent = B.ref(w.s, w.a); await wait(380); }
    clearInterval(beat); level.style.transform = "scaleX(0)"; s.hl = null; s.paint(); await wait(300); foot.replaceChildren(start); start.lastChild.textContent = "Watch it again"; busy = false;
  }
}

/* ---------- listening ---------- */
export async function listen(box) {
  const host = el("div", { class: "page" }), foot = el("div", {}), from = B.gid(114, 1), to = B.gid(114, 6);
  set("set:times", 1); set("set:gap", 0); set("set:speed", 1);
  box.append(host, foot, el("div", {}, lab("Repeat"), chips([[1, "Once"], [2, "2"], [3, "3"], [5, "5"], [0, "Until I stop"]], 1, (v) => set("set:times", v))), el("div", {}, lab("Silence after each ayah, for you to repeat it"), chips([[0, "None"], [1, "Same length"], [1.5, "Longer"]], 0, (v) => set("set:gap", v))));
  let part, drawn; const ready = new Promise((r) => (drawn = r)), start = el("div", { class: "pair" }, btn("Tap two words", () => ready.then(() => part.start()), "b", "part"), btn("Play An-Nas", () => play(from, to), "b main", "play")); foot.append(start);
  const bar = playerBar(114, (on) => { if (!on && part?.on) return; const want = on ? bar : start; if (foot.firstChild !== want) foot.replaceChildren(want); });
  const s = await new Scene(host, { span: [114, 0, 6], pitch: 2.15 }).ready; sounding.add(s);
  part = partPicker(s, (b) => foot.replaceChildren(b || start)); s.touch({ tap: (w) => part.tap(w) }); drawn();
}

/* ---------- marking pages ---------- */
const GRADES = { 3: "Smooth", 2: "Shaky", 1: "Forgot" };
export async function mark(box) {
  const marks = { 1: 3, 2: 3, 4: 2, 5: 3, 6: 1, 7: 2, 8: 3 }, todo = [3, 9, 10, 11, 12]; let n = todo[0], busy;
  const card = el("div", { class: "marked" }), bar = el("div", { class: "grades", role: "group", "aria-label": "How well you know this page" }), grid = el("div", { class: "grid" });
  box.append(card, bar, el("h3", {}, "Your pages"), lab("Juz 1. Tap a page to open it here."), grid);
  const W = Math.round(box.clientWidth * 0.44), H = Math.round(W * 1.78), c = el("canvas", { class: "sheetlet" }), where = el("p", { class: "num" }); card.append(c, el("div", {}, el("b", { class: "num pg" }), where));
  const show = async (x) => { n = x; draw(); const p = await B.loadPage(x); card.querySelector(".pg").textContent = `Page ${x}`; where.textContent = `${B.surah(p.first.s).name}, ayah ${p.first.a} to ${p.last.a}`; await fullPage(c, x, W, H); if (!calm.matches) c.animate({ transform: ["translateX(-24px)", "none"], opacity: [0, 1] }, { duration: 260, easing: "cubic-bezier(.2,.8,.3,1)" }); };
  const draw = (hit) => {
    bar.replaceChildren(...[3, 2, 1].map((v) => el("button", { type: "button", class: `g${v} ${marks[n] === v ? "on" : ""}`, "aria-pressed": String(marks[n] === v), onclick: async () => { if (busy) return; busy = true; marks[n] = v; draw(n); await wait(750); const next = todo.find((x) => !marks[x]); if (next) await show(next); busy = false; } }, GRADES[v])));
    grid.replaceChildren(...Array.from({ length: 21 }, (_, i) => i + 1).map((x) => { const b = el("button", { type: "button", class: `${marks[x] ? "g" + marks[x] : ""} ${x === n ? "here" : ""}`, "aria-label": `Page ${x}${marks[x] ? ", " + GRADES[marks[x]] : ""}`, onclick: () => busy || show(x) }, x); if (x === hit && !calm.matches) b.animate({ transform: ["scale(1.7)", "none"] }, { duration: 420, easing: "cubic-bezier(.2,.8,.3,1)" }); return b; }));
  };
  await show(n);
}

/* ---------- questions, the way the app asks them ---------- */
let score = [0, 0];
const tally = () => (score[1] ? `${score[0]} of ${score[1]} right` : "");
const note = (ok) => { score[1]++; if (ok) score[0]++; };
async function choose(out, q, next, nextLabel = "Next") {
  const W = Math.min(out.clientWidth || 480, 454), gap = q.gap != null && new Set([q.gap]), c = await B.ayahCanvas(...q.ayah, W, { em: 26, only: q.only, hide: gap || null, rule: !!gap }), after = el("div", {}); let picked = false;
  const rows = q.options.map((o, k) => { const b = el("button", { type: "button", class: "opt", onclick: () => { if (picked) return; picked = true; const ok = k === q.answer; note(ok); b.classList.add(ok ? "right" : "wrong"); rows[q.answer].classList.add("right"); if (gap) B.ayahCanvas(...q.ayah, W, { em: 26, only: q.only, lit: gap }).then((full) => c.replaceWith(full)); swap(after, el("p", {}, `${ok ? "Right." : "Not that one."} ${q.why}`), btn(nextLabel, next, "b main")); } }); if (typeof o === "string") b.append(o); else B.ayahCanvas(...o.ayah, W - 30, { em: 25, only: o.only, one: o.one }).then((x) => b.append(x)); return b; });
  swap(out, el("p", {}, q.q), c, el("div", { class: gap ? "choices" : "" }, rows), after);
}
async function which(out, q, next, nextLabel = "Next") {
  const [s, a] = q.ayah, n = B.pageOf(s, a), c = await B.ayahCanvas(s, a, Math.min(out.clientWidth || 480, 454), { em: 26, lines: 4 }), i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: `Page number, 1 to ${B.count()}`, "aria-label": "Page number" }), after = el("div", {});
  const check = btn("Check", () => { const v = +i.value; if (!v) return i.focus(); const d = Math.abs(v - n); note(!d); i.disabled = true; swap(after, el("p", { class: "num" }, d ? `It's page ${n}. You were ${d} ${d === 1 ? "page" : "pages"} off.` : `Right, page ${n}.`), el("small", { class: "num" }, B.ref(s, a)), btn(nextLabel, next, "b main")); }, "b main");
  i.addEventListener("keydown", (e) => e.key === "Enter" && check.click()); after.append(check);
  swap(out, el("p", {}, "Which page is this ayah on?"), c, i, after);
}
const aloud = () => el("small", {}, "In the app you can also tap Recite, and the words appear as you say them.");
async function carryOn(out, q, next) {
  const [s, a] = q.ayah, W = Math.min(out.clientWidth || 480, 454), c = await B.ayahCanvas(s, a, W, { em: 26 }), after = el("div", {}), end = (ok) => () => { note(ok); next(); };
  const open = btn("Show", async () => { const l = await Promise.all(Array.from({ length: q.count }, (_, i) => B.ayahCanvas(s, a + 1 + i, W, { em: 26 }))); swap(after, l, el("div", { class: "pair" }, btn("Missed", end(false), "b"), btn("Got it", end(true), "b main"))); }, "b main"); after.append(open, aloud());
  swap(out, el("p", {}, q.count === 1 ? "Recite the ayah that comes next." : `Carry on from here. Recite the next ${q.count} ayahs.`), c, after);
}
/** The app's own scrambled words and matching, in this page. */
async function byHand(out, q, next, label = "Next") {
  let leave; const t = { out: el("div", { class: "out" }), label, next, left: (f) => (leave = f), done: note, show: (text, ...rest) => swap(out, el("p", { class: "num" }, text), ...rest, t.out) };
  await (q.type === "match" ? match : scramble)(q, t); return () => leave?.();
}
let made; const samples = () => (made ??= fetch("quizzes.json").then((r) => r.json()));

/* ---------- testing ---------- */
export async function test(box) {
  const out = el("div", { class: "quiz" }), sum = el("p", { class: "lab num tally" }, " "); score = [0, 0]; let turnNo = 0, at = 0, heard = 0, s;
  const count = () => (sum.textContent = tally() || "Answers here aren't saved.");
  const scene = async () => { const host = el("div", { class: "page" }); s = new Scene(host, { span: [67, 1, 6], max: 9, write: false }); return host; };
  const onPage = async (a, carry) => {
    const mine = ++turnNo, host = await scene(), line = el("p", {}, carry ? "Carry on from this ayah. Recite as far as you can." : "Recite the ayah after this one."), foot = el("div", { class: "pair" }), told = lab("Tap Recite to watch a made-up recitation. Your microphone stays off.");
    swap(out, line, host, foot, told); await s.ready; if (mine !== turnNo) return; const me = s; me.hide((w) => w.a !== a, true); let tapped = (w) => me.isHidden(w) && me.reveal(w); me.touch({ tap: (w) => tapped(w) });
    const go = (ok) => () => { note(ok); count(); carry ? onPage(a === 2 ? 4 : 2, true) : onPage((a % 5) + 1); };
    const recite = async () => { // the first time the made-up reader gets stuck, so the help can be seen
      warmSound(); const said = me.words().filter((w) => w.a === a + 1), helped = new Set(), count = (n) => `${n} ${n === 1 ? "word" : "words"}`; let at = 0, busy = false, uncovered = 0, stuck = heard++ % 2 ? -1 : 3;
      const level = el("i", {}), head = el("b", {}, "Listening"), sub = el("small", { class: "num" }, `Carry on from 67:${a}`), acts = el("span", { class: "few" }), gone = () => mine !== turnNo || me !== s;
      const light = (w) => { me.hl = w && { s: w.s, a: w.a, w: w.w }; me.paint(); }, listening = () => { busy = false; head.textContent = "Listening"; if (at) sub.textContent = B.ref(67, a + 1); acts.replaceChildren(btn("Help", ask, "b")); };
      const ask = () => { busy = true; head.textContent = "How many words?"; sub.textContent = "Say it, or tap"; acts.replaceChildren(...[1, 2, 3].map((n) => el("button", { type: "button", class: "b n num", "aria-label": count(n), onclick: () => give(n) }, n))); };
      const give = async (n) => {
        const l = said.slice(at, at + n); stuck = -1; at += l.length; head.textContent = l.length === 1 ? "The next word" : `The next ${count(l.length)}`; sub.textContent = reciter().name; acts.replaceChildren(); light(l[0]); l.forEach((w) => { helped.add(w); me.reveal(w); });
        try { await speak(l.map((w) => [w.s, w.a, w.w + 1]), () => !gone()); } catch { await wait(450 * l.length); }
        if (!gone()) { told.textContent = "Then you carry on, and it follows again."; listening(); }
      };
      tapped = (w) => { if (w.a === a + 1 && me.isHidden(w)) { uncovered++; me.reveal(w); } };
      swap(foot, el("div", { class: "bar still" }, el("span", { class: "level" }, level), el("span", { class: "grow", role: "status" }, head, sub), acts)); listening(); told.textContent = "Each word appears as it's recited. Tap Help to hear the next ones, or tap a gap to see its word."; await wait(700);
      while (at < said.length) {
        if (gone()) return; if (busy) { await wait(120); continue; }
        if (at === stuck) { told.textContent = "Stuck? Say “help, two”, and a reciter says the next two words."; ask(); await wait(1600); if (!gone() && at === stuck) await give(2); continue; }
        const w = said[at++]; level.style.transform = `scaleX(${0.2 + Math.random() * 0.7})`; light(w); me.reveal(w); sub.textContent = B.ref(w.s, w.a); await wait(420);
      }
      while (busy) await wait(120); await wait(500); if (gone()) return; light(null); told.textContent = "You say how it went. The app doesn't mark it for you.";
      const note = [helped.size && `Helped with ${count(helped.size)}`, uncovered && `${helped.size ? "u" : "U"}ncovered ${uncovered}`].filter(Boolean).join(", ");
      swap(foot, el("div", { class: "bar still" }, el("span", { class: "grow", role: "status" }, el("b", {}, "How was it?"), el("small", { class: "num" }, note)), el("button", { type: "button", class: "ib", "aria-label": "Recite it again", onclick: () => { me.hide((w) => w.a !== a, true); recite(); } }, icon("repeat")), btn("Missed", go(false), "b"), btn("Got it", go(true), "b main")));
    };
    foot.append(btn("Show", () => { me.hide((w) => (carry ? w.a < a : w.a !== a && w.a !== a + 1)); told.textContent = "Say how it went."; swap(foot, btn("Missed", go(false), "b"), btn("Got it", go(true), "b main")); }, "b"), btn("Recite", recite, "b main", "recite"));
  };
  let leave, file; const each = (id, f) => async () => { const mine = ++turnNo, l = (await (file ??= fetch("kinds.json").then((r) => r.json())))[id]; const run = async () => { if (mine !== turnNo) return; count(); leave = await f(out, l[at++ % l.length], run); }; run(); };
  const kinds = {
    next: () => onPage(1), scramble: each("scramble", byHand), match: each("match", byHand), word: each("word", choose),
    which: () => { turnNo++; const l = [[67, 3], [18, 9], [2, 14]]; const run = () => { count(); which(out, { ayah: l[at++ % l.length] }, run); }; run(); },
    similar: async () => { const mine = ++turnNo, qs = (await samples()).find((x) => x.id === "endings").questions; const run = () => { if (mine !== turnNo) return; count(); choose(out, qs[at++ % qs.length], run); }; run(); },
  };
  box.append(chips([["next", "What comes next"], ["scramble", "Scrambled words"], ["match", "Match the endings"], ["word", "Which word"], ["similar", "Similar ayahs"], ["which", "Which page"]], "next", (k) => { quiet(); at = 0; leave?.(); leave = null; kinds[k](); }), out, sum);
  out.addEventListener("click", () => setTimeout(count)); count(); kinds.next();
}

/* ---------- ChatGPT ---------- */
const TALKS = {
  juz1: { ask: "Make me a quiz on what I've memorised", who: true, first: ["Which surahs or juz do you know by heart, and what would you like to work on?", "Juz 1. I mix up similar endings"], say: "I'll remember that for next time.", quiz: "juz1" },
  mix: { ask: `It's ${READERS[0].name}. Which ayahs do I keep mixing up? Show me how they differ`, say: "Mostly Al-Baqarah 2:48. Three times you gave it the ending of 2:123. They part here:", pair: 0, quiz: "endings" },
  week: { ask: `${READERS[0].name} here. Go through what I got wrong this week and test me on it again`, say: "Five things: which surah 2:62 is from, what comes before 2:23, some words of 2:21, one word in 2:9, and the order of Al-Mulk from 67:15.", quiz: "week" },
  help: { ask: `It's ${READERS[0].name}. How do I hide words on a page?`, say: "Tap the page, then Hide, or swipe up on the page. Move the slider to choose how many words are hidden. Tap a gap to see its word." },
  pages: { ask: `I'm ${READERS[0].name}. Which pages have I been neglecting?`, say: "Page 6. You marked it Forgot five days ago and haven't opened it since. After that, pages 12 to 15, which you last opened three weeks ago." },
};
export async function chatgpt(box) {
  const talk = el("div", { class: "talk" }), found = el("div", { class: "found" }); let id = "juz1", busy;
  const typed = el("p", { class: "ask" }), send = btn("Send", run, "b main"), compose = el("div", { class: "compose" }, typed, send);
  const write = () => typed.replaceChildren(el("b", {}, "@Quran "), TALKS[id].ask);
  box.append(lab("What would you ask it?"), chips([["juz1", "A quiz"], ["mix", "What I mix up"], ["week", "My mistakes"], ["pages", "Neglected pages"], ["help", "How to do something"]], id, (v) => { if (busy) return; id = v; write(); talk.replaceChildren(); found.replaceChildren(); compose.hidden = false; }), compose, talk, found); write();
  async function run() {
    if (busy) return; busy = true; const t = TALKS[id], quiz = t.quiz && (await samples()).find((x) => x.id === t.quiz), pair = t.pair != null && (await (await fetch("pairs.json")).json())[t.pair]; compose.hidden = true;
    talk.replaceChildren(el("p", { class: "me" }, el("b", {}, "@Quran "), t.ask)); await wait(500);
    const thinks = async () => { const x = el("div", { class: "it" }, el("i", {}), el("i", {}), el("i", {})); talk.append(x); await wait(1500); return x; };
    for (const [asks, answer] of [t.who && [`Is this ${READERS.map((r) => r.name).join(" or ")}?`, READERS[0].name], t.first].filter(Boolean)) { (await thinks()).replaceChildren(el("p", {}, asks)); await wait(1300); talk.append(el("p", { class: "me next" }, answer)); await wait(600); }
    const it = await thinks();
    const saved = quiz && `I've saved "${quiz.title}" to your Quran app, with ${quiz.questions.length} questions. Open Quizzes to take it.`;
    if (pair) it.classList.add("wide"); it.replaceChildren(...[t.say && el("p", {}, t.say), pair && (await pairCard(...pair, Math.round(box.clientWidth * 0.88) - 62, true)).card, saved && el("p", {}, saved)].filter(Boolean)); await wait(800);
    swap(found, quiz && [lab("In the app, under Quizzes"), el("button", { type: "button", class: "row", onclick: () => take(quiz) }, el("span", { class: "grow" }, quiz.title, el("small", {}, `${quiz.questions.length} questions`)), icon("go"))], el("small", {}, `This conversation is an example.${pair ? " ChatGPT itself shows the ayahs as plain text." : ""}${quiz ? " The quiz is real, so tap it." : ""}`)); busy = false;
  }
}
const KIND = { page: "Which page", recite: "Carry on", before: "What comes before", gaps: "Missing words", order: "Put in order", which_surah: "Which surah", which_word: "Which word", scramble: "Scrambled words", match: "Match the endings", finish: "Finish the ayah" };
function take(quiz, at = 0, run) {
  if (!run) { score = [0, 0]; run = { list: quiz.questions, missed: [] }; }
  const q = run.list[at], out = el("div", { class: "quiz" }), last = at + 1 === run.list.length ? "Finish" : "Next", had = score[0], next = () => { if (score[0] === had) run.missed.push(q); take(quiz, at + 1, run); };
  if (!q) { const l = run.missed; return sheet(quiz.title, [el("div", { class: "prog" }, el("i", {})), el("div", { class: "big" }, el("b", { class: "num" }, `${score[0]} of ${score[1]}`), el("span", {}, l.length ? "right" : "right, nothing missed")), l.length > 0 && el("div", {}, lab("To go over"), l.map((x) => el("p", { class: "num" }, `${B.ref(...x.ayah)} `, el("small", {}, KIND[x.kind || x.type] || "Similar ayahs")))),
    el("div", { class: "acts" }, l.length > 0 && btn(l.length === 1 ? "Try the one you missed" : `Try the ${l.length} you missed`, () => { score = [0, 0]; take(quiz, 0, { list: l, missed: [] }); }, "b main wide"), el("div", { class: "pair" }, btn("Whole quiz again", () => take(quiz), "b"), btn("Done", () => closeSheet(), l.length ? "b" : "b main")))], { full: true, cls: "ask" }); }
  let leave; sheet(quiz.title, [el("div", {}, el("div", { class: "prog" }, el("i", { style: `transform:scaleX(${at / run.list.length})` })), el("div", { class: "place" }, el("span", { class: "lab num" }, `${at + 1} of ${run.list.length}`), el("span", { class: "lab" }, KIND[q.kind || q.type] || "Similar ayahs"))), out], { full: true, cls: "ask", done: () => leave?.() });
  Promise.resolve(({ page: which, recite: carryOn, before: recall, gaps: recall, finish: recall, order, scramble: byHand, match: byHand }[q.type] || choose)(out, q, next, last)).then((f) => (leave = f));
}
/** What comes before, and missing words: recite it, look, say how it went. */
async function recall(out, q, next) {
  const [s, a] = q.ayah, W = Math.min(out.clientWidth || 480, 454), after = el("div", {}), end = (ok) => () => { note(ok); next(); }; let hide = null, cut = null;
  if (q.type === "finish") { cut = q.only; hide = new Set(Array.from({ length: 200 }, (_, i) => i).slice(cut[1])); }
  if (q.type === "gaps") { const l = (await B.ayahWords(s, a)).words.filter((w) => w.w >= 0).map((w) => [Math.random(), w.w]).sort((x, y) => x[0] - y[0]); hide = new Set(l.slice(0, Math.round((l.length * q.hide) / 100)).map((x) => x[1])); }
  const c = await B.ayahCanvas(s, a, W, { em: 26, hide: cut ? null : hide, only: cut });
  after.append(btn("Show", async () => { const x = await B.ayahCanvas(s, hide ? a : a - 1, W, { em: 26, lit: hide }), said = el("div", { class: "pair" }, btn("Missed", end(false), "b"), btn("Got it", end(true), "b main")); if (hide) { c.replaceWith(x); swap(after, said); } else swap(after, x, said); }, "b main"), aloud());
  swap(out, el("p", { class: "num" }, cut ? `${B.ref(s, a)} starts like this. Recite it to the end.` : hide ? `Recite ${B.ref(s, a)} and fill the gaps.` : "Recite the ayah that comes before this one."), c, after);
}
async function order(out, q, next, nextLabel) {
  const [s, a] = q.ayah, W = Math.min(out.clientWidth || 480, 454), right = Array.from({ length: q.count }, (_, i) => a + i), mixed = [...right.slice(2), ...right.slice(0, 2)].reverse(), put = []; let done = false;
  const rows = await Promise.all(mixed.map(async (x) => { const no = el("span", { class: "no num" }), b = el("button", { type: "button", class: "opt nth", onclick: () => { if (done) return; const p = put.indexOf(x); if (p < 0) put.push(x); else put.length = p; draw(); } }, el("span", { class: "word" }, no, await B.ayahCanvas(s, x, W - 74, { em: 24, only: [0, 8] }))); return { x, no, b }; }));
  const list = el("div", {}, rows.map((r) => r.b)), after = el("div", {}), check = btn("Check", () => {
    done = true; const ok = put.every((x, i) => x === right[i]); note(ok); rows.forEach((r) => { r.b.classList.add(right[put.indexOf(r.x)] === r.x ? "right" : "wrong"); r.no.textContent = r.x; }); list.replaceChildren(...[...rows].sort((m, n) => m.x - n.x).map((r) => r.b));
    swap(after, el("p", {}, ok ? "Right, that's the order." : "This is the order. The red ones were out of place."), btn(nextLabel, next, "b main")); }, "b main");
  const draw = () => { rows.forEach((r) => { const p = put.indexOf(r.x); r.no.textContent = p < 0 ? "" : p + 1; r.b.setAttribute("aria-pressed", String(p >= 0)); }); check.disabled = put.length < right.length; };
  draw(); after.append(check); swap(out, el("p", {}, `From ${B.surah(s).name}. Tap these in the order they come.`), list, after);
}

/* ---------- looks ---------- */
export async function look(box) {
  const host = el("div", { class: "page" }), legend = el("div", { class: "legend" }); let layout = "indopak";
  const s = new Scene(host, { span: [36, 0, 12], max: 7, pitch: 2.05 }), said = lab(" ");
  const fill = async () => { const t = await B.json("tajweed"), c = B.tajweedColours(layout); legend.classList.toggle("off", !s.tajweed); legend.replaceChildren(...t.legend[layout === "indopak" ? "indopak" : "madina"].map((x, i) => el("span", {}, el("i", { style: `background:${c[i]}` }), x.label.en))); };
  box.append(host, el("div", {}, lab("Mushaf"), chips([["indopak", "IndoPak"], ["madani", "Madani"], ["uthmani", "Uthmani"]], layout, async (v) => { layout = v; said.textContent = "Loading"; await B.loadPage(B.pageOf(36, 1, v), v).catch(() => (said.textContent = "That didn't load. Check your connection.")); if (layout !== v) return; said.textContent = " "; s.written = false; s.intro = !calm.matches; await s.show({ layout: v }); fill(); }), said),
    toggle("Tajweed colours", true, (v) => { s.tajweed = v; s.paint(); fill(); }), legend,
    el("div", { class: "looks" }, lab("Light or dark. Try it on this page."), chips([["auto", "As iPhone"], ["day", "Light"], ["night", "Dark"]], "auto", (v) => dispatchEvent(new CustomEvent("pick-theme", { detail: { look: v, x: tapAt[0], y: tapAt[1] } })))));
  let tapAt = [innerWidth / 2, innerHeight / 2]; box.addEventListener("pointerdown", (e) => (tapAt = [e.clientX, e.clientY]), true);
  addEventListener("theme", fill); fill();
}

/* ---------- offline and help ---------- */
export function safe(box) {
  const rows = [["Reading, hiding words and tests", 1], ["Word meanings and your translations", 1], ["Marks, bookmarks and quizzes you already have", 1], ["Reciting and jump by voice, once downloaded", 1], ["Listening to a reciter", 0, "Needs internet"], ["New quizzes, backup and reports", 0, "Waits until you're back online"]];
  const list = el("div", { class: "list plane" }, rows.map(([t, ok, why]) => el("div", { class: `row ${ok ? "" : "net"}` }, icon(ok ? "check" : "close"), el("span", { class: "grow" }, t, why && el("small", {}, why)))));
  box.append(toggle("Airplane mode", false, (v) => list.classList.toggle("on", v), "See what still works"), list,
    el("h3", {}, "Your backup"), el("p", {}, "Each of you turns on your own, under More, then Backup, with your own Face ID. It keeps your marks, bookmarks and settings if you ever delete the app. To use a laptop too, open the app there, go to Backup, and type the code it shows into Backup on your phone."),
    el("h3", {}, "Something wrong, or missing?"), el("p", {}, "Go to More, then Report a bug or ask for a feature. Claude reads these every day, and the answer appears in the same place."));
}
