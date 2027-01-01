import * as B from "./book.js";
import * as H from "./hide.js";
import * as T from "./tr.js";
import * as Q from "./quiz.js";
import * as R from "./recite.js";
import { beep } from "./sound.js";
import { open as openMic } from "./mic.js";
import * as S from "./sync.js";
import { opened, tidy } from "./log.js";
import { compare } from "./alike.js";
import { ayahView, arabic } from "./ayahs.js";
import { player, play, prime, voice, word, stop as stopAudio, toggle as toggleAudio, skip, speed, changeReciter, RECITERS, reciter, current, getReady } from "./audio.js";
import { get, set, grade, setGrade, keys, knownPages, onChange, gradeKey, carryOver, merge } from "./state.js";
import { Pager } from "./pager.js";
import { el, icon, btn, chips, toggle, sheet, closeSheet, sheetOpen, toast, fit } from "./ui.js";
import { who, switchTo } from "./who.js";
import { READERS, nameOf } from "./readers.js";

const $ = (id) => document.getElementById(id), phone = $("phone"), host = $("mushaf"), layer = $("layer");
const NAMES = { indopak: "IndoPak", madani: "Madani", uthmani: "Uthmani" };
export const GRADES = { 3: "Smooth", 2: "Shaky", 1: "Forgot", 0: "Known" };
const mode = () => Q.active || R.active; // something that has the page to itself
let pager, page = null, flash = null, flashTimer, bar = null, menu = null;
export const app = { get n() { return pager.n; }, get page() { return page; } };

/* ---------- size, theme ---------- */
function safe() {
  if (document.documentElement.classList.contains("framed")) return { sat: 59, sab: 34, side: 0 };
  const c = getComputedStyle($("safe")); return { sat: parseFloat(c.paddingTop) || 0, sab: parseFloat(c.paddingBottom) || 0, side: Math.max(parseFloat(c.paddingLeft) || 0, parseFloat(c.paddingRight) || 0) };
}
const dark = matchMedia("(prefers-color-scheme: dark)");
function theme() { const l = get("set:look"); document.documentElement.dataset.theme = (l === "auto" ? dark.matches : l === "night") ? "night" : "day"; document.querySelectorAll("meta[name=theme-color]").forEach((m) => (m.content = B.THEMES[B.theme()].bg)); }
/** The phone on its side: the printed lines, as wide as the screen. */
const wide = () => phone.offsetWidth > phone.offsetHeight, tall = () => wide() || get("set:size") > 1;
const geo = (p) => B.geometry(p, { W: pager.W, H: pager.H, ...safe(), bar: bar ? 58 : 0, size: get("set:size"), wide: wide() });

/* ---------- drawing ---------- */
async function draw(ctx, n, view, still) {
  let p;
  try { p = await B.loadPage(n); } catch { if (still()) failed(n); return; }
  if (!still()) return;
  if (n === pager.n) { page = p; host.setAttribute("aria-label", `Page ${n}, ${B.surah(p.first.s).name}`); }
  const mask = mode()?.mask, g = geo(p);
  B.drawPage(ctx, p, g, {
    theme: document.documentElement.dataset.theme, tajweed: get("set:tajweed"), flash, marked: bookmarkSet(), alike: get("set:alike") && !mode() ? marks : null,
    hidden: mask && (R.active || n === pager.n) ? (w) => mask(p, w) : (w) => H.amount(p, w), mistake: R.active && ((w) => R.active.mistake(p, w)), hl: lit(p),
  }, view);
  return g.h;
}
/** The word that's lit: the one being recited, picked or played. */
function lit(p) {
  if (R.active) return p ? R.active.now(p) : null; if (picking?.first) { const [s, a] = B.fromGid(picking.first[0]); return { s, a, w: picking.first[1], kind: "pick" }; }
  const cur = current(); return cur && !player.gap ? { s: cur[0], a: cur[1], w: word() } : null;
}
let retry;
function failed(n) {
  if (n !== pager.n) return;
  toast(navigator.onLine ? "This page didn't load. Trying again." : "This page isn't on the phone yet. Connect once to download it.");
  clearTimeout(retry); retry = setTimeout(() => pager.redraw(), 3000);
}
const redraw = () => { arrange(); if (listed) list.refresh(); else pager.refresh(); };
/** Everything again, after something about the look has changed. */
const redrawAll = (how) => { arrange(); if (!listed) pager.redraw(); else if (how === "again") list.rebuild(); else list.refresh(true); };

/* ---------- two ways to read: the mushaf page, or ayah by ayah ---------- */
let list = null, listed = false, spot = null, turning; // spot: the ayah the reader is at in the ayah view
const ayahs = () => get("set:view") === "ayah" && !mode(); // a recitation or a test on the page needs the page
function arrange() {
  if (!pager) return; clearTimeout(turning); const want = ayahs(); if (want === listed) return;
  if (want) { turning = setTimeout(toAyahs, 60); return; } // not in the middle of one thing making way for another
  listed = pager.off = false; list.hidden(true); scrolls(); pager.redraw();
  if (spot && B.pageOf(spot.s, spot.a) === pager.n && !mode()) bring(spot.s, spot.a);
}
async function toAyahs() {
  if (!ayahs() || listed) return; const n = pager.n, top = seenFirst(); listed = pager.off = true; scrolls();
  list ??= ayahView(el("div", {}), { tap: tapped, blank: tapBlank, hold: (p, w, at) => holdWord(p, w, inside(at)), menu: (p, w, at) => { if (picking) return picked({ ...w, w: -1 }); openMenu(w, inside(at), p); }, play: listenFrom, similar: (s, a) => similarSheet(s, a), moved, hl: () => lit(), alike: (s, a) => get("set:alike") && marks?.has(`${s}:${a}`) });
  if (!list.el.parentNode.id) phone.insertBefore(list.el, $("strip")); list.hidden(false);
  let at = spot && B.pageOf(spot.s, spot.a) === n ? spot : top; if (!at) { const p = await B.loadPage(n).catch(() => null); if (!p) { toast("This page isn't on the phone yet"); return; } at = p.words.find((w) => w.a > 0 && w.w === 0) || p.first; }
  if (listed) { list.el.style.visibility = "hidden"; try { await list.show(at.s, at.a); } finally { list.el.style.visibility = ""; } } // the page stays until the ayahs are there
}
const inside = ({ X, Y }) => pager.at({ clientX: X, clientY: Y });
const scrolls = () => { phone.classList.toggle("scrolls", listed || tall()); phone.classList.toggle("barred", !!bar); };
/** The first ayah on the screen that begins there. */
function seenFirst() {
  if (page?.n !== pager.n) return null; const g = geo(page), y = -pager.v.y / pager.v.z, from = y > 1 ? y : 0, w = page.words.find((w) => w.a > 0 && w.w === 0 && B.boxOf(g, w).y >= from) || page.first; return { s: w.s, a: w.a };
}
/** The reader has scrolled to another ayah. The page it's on is the one that gets marked, hidden and recited. */
function moved(s, a) { spot = { s, a }; const n = B.pageOf(s, a); if (n !== pager.n) pager.go(n); else { clearTimeout(rem); rem = setTimeout(remember, 600); } if (dock) dockFill(); }
/** Scrolls a tall page until a word can be seen. */
async function bring(s, a, w, animate) {
  const n = pager.n; if (!tall()) return; const p = await B.loadPage(n).catch(() => null); if (!p || n !== pager.n || listed) return;
  const x = p.words.find((o) => o.s === s && o.a === a && (w == null || o.w === w)), g = geo(p); if (!x) return; const o = pager.slot(n); if (o) o.h = g.h; const b = B.boxOf(g, x); pager.scrollTo(b.line ? b.y - Math.max(safe().sat, 16) - g.pitch * 0.9 : 0, animate);
}
/** Keeps the word being said on the screen, unless the reader has scrolled elsewhere. */
let trail = null, away = 0;
function keepUp() {
  if (listed) return list.follow(); const h = page?.n === pager.n && tall() && lit(page); if (!h || h.kind === "pick") { if (!h) trail = null; return; } const k = `${h.s}:${h.a}:${h.w}`; if (trail?.k === k && trail.n === page.n) return;
  const w = page.words.find((o) => o.s === h.s && o.a === h.a && (h.w == null || o.w === h.w)); if (!w) return; const g = geo(page), b = B.boxOf(g, w), { sat, sab } = safe(), z = pager.v.z, y = b.y * z + pager.v.y, room = pager.H - sat - sab - (bar ? 58 : 0), seen = y + b.h * z > sat && y < sat + room;
  const fine = !trail || trail.in || trail.n !== page.n || seen; if (fine && z === 1 && !pager.g && performance.now() - away > 1500 && (y < sat + 2 || y > sat + room * 0.6)) { pager.scrollTo(b.y - sat - room * 0.14, true); trail = { k, n: page.n, in: true }; } else trail = { k, n: page.n, in: seen };
}
function animate(ms = 220) { const end = performance.now() + ms; const f = () => { redraw(); if (performance.now() < end) requestAnimationFrame(f); }; f(); }
const bookmarkSet = () => new Set(keys("bm:").map((k) => k.slice(3)));

/* ---------- moving ---------- */
export function go(n, { s, a, animate: slide } = {}) {
  arrange(); trail = null;
  if (ayahs()) { // now, or as soon as the view is back
    if (s) spot = { s, a }; else if (n !== pager.n || !spot) spot = null; if (!listed) { if (n !== pager.n) pager.go(n); return; }
    if (s) return void list.show(s, a, { light: true }); if (n === pager.n) return redraw();
    return void B.loadPage(n).then((p) => { const w = p.words.find((w) => w.a > 0 && w.w === 0) || p.first; return list.show(w.s, w.a); }).catch(() => toast("This page isn't on the phone yet"));
  }
  if (s) { flash = { s, a }; clearTimeout(flashTimer); flashTimer = setTimeout(() => { flash = null; redraw(); }, 2600); }
  const same = n === pager.n; if (same) redraw(); else pager.go(n, slide);
  if (s) bring(s, a, null, same);
}
export const goAyah = (s, a, opts) => go(B.pageOf(s, a), { s, a, ...opts });
function remember() {
  if (listed) { if (spot) set("last", { ...spot, n: pager.n, layout: get("set:layout"), v: 2 }); return; }
  const f = page?.first; if (f && page.n === pager.n) set("last", { s: f.s, a: f.a, n: page.n, layout: page.layout, v: 2 });
}
let rem, stay;
/** Counts a page as opened once it has been stayed on for five seconds, outside a test. */
const staying = () => { clearTimeout(stay); stay = setTimeout(() => { if (!document.hidden && !mode()) opened(pager.n); }, 5000); };
function onPage(n, from) {
  staying();
  page = null; closeMenu();
  if (!listed) H.fresh(n); // new gaps every visit
  B.loadPage(n).then((p) => { if (pager.n === n) { page = p; clearTimeout(rem); rem = setTimeout(remember, 600); if (dock) dockFill(); hidePanel?.fill(); } }).catch(() => {});
  if (listed) return; spot = null; const s = pager.slot(n); if (s && n !== from) pager.paint(s);
}

/* ---------- touch ---------- */
const on = (p) => (page?.n === pager.n ? B.wordAt(page, geo(page), p.x, p.y) : null);
function onTap(p) { const w = on(p); if (!w || !tapped(page, w)) tapBlank(); }
/** A tap on a word. Says whether that was all there was to do. */
function tapped(p, w) {
  if (menu || dock) return false;
  if (picking) { picked(w); return true; }
  if (w.w < 0) return false;
  if (mode()) { if (mode().tap(p, w)) animate(); return true; }
  if (H.reveal(p, w)) { animate(); hidePanel?.fill(); return true; }
  return false;
}
function tapBlank() {
  if (menu) return closeMenu();
  if (dock) return closeDock();
  if (picking || mode() || hidePanel || viewPanel) return;
  openDock();
}
const holdWord = (p, w, at) => (picking ? picked(w) : openMenu(w, at, p));
function onLong(p, at) { if (mode()) return; const w = on(p); if (w) holdWord(page, w, at); }

/* ---------- controls ---------- */
let dock = null;
const layerShut = (e, then) => { e.classList.remove("in"); setTimeout(() => { e.remove(); then?.(); }, 260); };
function openDock() {
  if (dock) return;
  dock = el("section", { class: "sheet dock", role: "dialog", "aria-label": "Controls" }); dockFill();
  layer.append(dock); dock.offsetHeight; dock.classList.add("in");
}
function closeDock() { if (dock) { layerShut(dock); dock = null; } }
function dockFill() {
  const f = page?.first, n = pager.n, g = grade(n), last = page?.last;
  const G = (v) => el("button", { type: "button", class: `g${v} ${g === v ? "on" : ""}`, "aria-pressed": String(g === v), onclick: () => { setGrade(n, g === v ? null : v); dockFill(); } }, GRADES[v]);
  const [gone] = page ? H.left(page) : [0];
  dock.replaceChildren(
    el("i", { class: "pull", style: "top:-7px" }),
    el("div", { class: "where" }, el("div", { class: "grow" }, el("b", {}, f ? B.surah(f.s).name : " "), el("small", { class: "num" }, f ? `Page ${n} of ${B.count()}, juz ${B.juzOf(f.s, f.a)}, ayah ${f.a}${last && (last.s !== f.s || last.a !== f.a) ? ` to ${last.s !== f.s ? B.surah(last.s).name + " " : ""}${last.a}` : ""}` : "")),
      el("button", { type: "button", class: "view", onclick: () => then(viewSheet) }, icon("view"), "View"), el("button", { type: "button", class: "ib", "aria-label": "Jump by voice", onclick: () => then(voiceSheet) }, icon("mic"))),
    el("div", { class: "grades", role: "group", "aria-label": "How well you know this page" }, G(3), G(2), G(1)),
    el("nav", { class: "tabs" }, ...[["find", "Go to", findSheet], ["hide", gone ? `Hide, ${get("set:hide")}%` : "Hide", hideSheet], ["play", "Listen", listenSheet], ...(R.ready ? [["recite", "Recite", reciteSheet]] : []), ["test", "Quizzes", testSheet], ["more", "More", moreSheet]].map(([i, t, f]) => el("button", { type: "button", onclick: () => then(f) }, icon(i), t))));
}
const then = (f) => { closeDock(); f(); };

/* ---------- size of the text, and the two views ---------- */
let viewPanel = false, settle;
function viewSheet() {
  closeDock(); const ayah = () => get("set:view") === "ayah", key = () => (ayah() ? "set:asize" : "set:size"), box = el("div", { class: "gap" });
  const fill = () => {
    const big = el("b", {}), note = el("span", {}), [lo, hi] = ayah() ? [0.7, 2.2] : [1, 2.5], r = el("input", { type: "range", min: lo * 100, max: hi * 100, step: 5, value: get(key()) * 100, "aria-label": "Text size" });
    const say = () => { const v = get(key()); big.textContent = `${Math.round(v * 100)}%`; r.style.setProperty("--p", `${((v - lo) / (hi - lo)) * 100}%`); note.textContent = ayah() ? "Text size" : wide() ? "Used when the phone is upright" : v > 1 ? "Scroll down the page" : "As printed"; };
    r.addEventListener("input", () => { resize(key(), +r.value / 100); say(); }); say();
    box.replaceChildren(el("div", { class: "big" }, big, note), r, ...(ayah() ? [el("div", { class: "list" }, toggle("Word by word", get("set:gloss"), (v) => { set("set:gloss", v); redrawAll("again"); }, "The English meaning under each word"), toggle("Translations", get("set:showtr"), (v) => { set("set:showtr", v); redrawAll("again"); }), el("button", { type: "button", class: "row", onclick: () => trPick(viewSheet) }, icon("tr"), el("span", { class: "grow" }, "Choose translations"), icon("go")))]
      : [el("small", {}, "Bigger text runs on over more lines, and every page still starts and ends on the same words. For the printed lines, only bigger, turn the phone on its side.")]));
  };
  sheet("View", [chips([["page", "Mushaf page"], ["ayah", "Ayah by ayah"]], get("set:view"), (v) => { setView(v); fill(); }), box], { dim: false, done: () => { viewPanel = false; } }); viewPanel = true; fill();
}
function setView(v) { if (v === get("set:view")) return; set("set:view", v); arrange(); }
/** Changes the size, and holds the text at the top of the screen where it is. */
function resize(k, v) {
  if (v === get(k)) return; if (listed) { set(k, v); return list.resize(); }
  const was = tall(), p = page?.n === pager.n && page, g = p && geo(p), y = -pager.v.y, line = p && y > 1 ? p.words.find((w) => w.a > 0 && B.boxOf(g, w).y + g.pitch > y + safe().sat) : null, by = line && B.boxOf(g, line).y - y; set(k, v); scrolls();
  const now = p && geo(p), to = line ? by - B.boxOf(now, line).y : 0, place = () => { const o = pager.slot(pager.n); if (o && now) o.h = now.h; pager.v = { z: 1, x: 0, y: to }; pager.clamp(); };
  if (was !== tall()) { place(); pager.size(); place(); pager.place(); return; }
  pager.still(); place(); pager.refresh(); for (const s of pager.slots) if (s.n !== pager.n) s.n = null; pager.place(); clearTimeout(settle); settle = setTimeout(() => pager.fill(), 120);
}

/* ---------- hiding ---------- */
let hidePanel = null;
const shownPages = () => (listed ? list.pages : page ? [page] : []);
function hideSheet() {
  closeDock();
  const big = el("b", {}), note = el("span", {}), r = el("input", { type: "range", min: 0, max: 100, step: 1, value: get("set:hide"), "aria-label": "Percent of words hidden" });
  const fill = () => { const v = get("set:hide"); big.textContent = v + "%"; r.style.setProperty("--p", v + "%"); if (page) { const [n, t] = H.left(page); note.textContent = n ? `${n} of ${t} words hidden` : `${t} words, all showing`; } };
  r.addEventListener("input", () => { set("set:hide", +r.value); fill(); redraw(); });
  sheet("Hide words", [
    el("div", { class: "big" }, big, note), r,
    el("div", {}, el("p", { class: "lab" }, "Always show the start of each ayah"), chips([[0, "No"], [1, "1 word"], [2, "2 words"], [3, "3 words"]], get("set:starts"), (v) => { set("set:starts", v); fill(); redraw(); })),
    el("div", {}, el("p", { class: "lab" }, "Always show the end of each ayah"), chips([[0, "No"], [1, "1 word"], [2, "2 words"], [3, "3 words"]], get("set:ends"), (v) => { set("set:ends", v); fill(); redraw(); })),
    el("div", { class: "pair" }, btn("New gaps", () => { listed ? H.forgetAll() : H.fresh(pager.n); fill(); redraw(); }, "b"), btn("Show words", () => { shownPages().forEach(H.revealAll); fill(); animate(); }, "b")),
  ], { dim: false, done: () => { hidePanel = null; } });
  hidePanel = { fill }; fill();
}

/* ---------- finding ---------- */
function findSheet(tab = "surah") {
  const body = el("div", { class: "list" }), here = page?.first?.s;
  const show = {
    surah() {
      const list = el("div", { class: "list" }), q = el("input", { class: "f", type: "text", placeholder: "Surah name or number", autocomplete: "off", autocapitalize: "off", spellcheck: "false", oninput: () => fill() });
      const plain = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^(al|an|ar|as|at|ad|az|ash|adh)(?=.{3})/, "");
      const fill = () => { const k = plain(q.value); list.replaceChildren(...B.index.surahs.map((s, i) => [s, i + 1]).filter(([s, i]) => !k || String(i) === k || plain(s[0]).includes(k) || s[0].toLowerCase().replace(/[^a-z]/g, "").includes(k) || s[1].toLowerCase().includes(q.value.trim().toLowerCase())).map(([s, i]) => el("button", { type: "button", class: `row ${i === here ? "on" : ""}`, onclick: () => { closeSheet(); goAyah(i, 1); } }, el("span", { class: "no" }, i), el("span", { class: "grow" }, s[0], el("small", {}, s[1])), el("span", { class: "ar", lang: "ar", dir: "rtl" }, s[2]), el("span", { class: "end", style: "width:34px;text-align:right" }, B.pageOf(i, 1))))); if (!list.children.length) list.append(el("p", { class: "lab" }, "No surah by that name.")); };
      fill(); body.replaceChildren(q, list); if (here && here > 4) requestAnimationFrame(() => list.querySelector(".on")?.scrollIntoView({ block: "center" }));
    },
    page() {
      const i = el("input", { class: "f", type: "text", inputmode: "numeric", pattern: "[0-9]*", placeholder: `1 to ${B.count()}`, "aria-label": "Page number" }), where = el("p", { class: "lab num" }, " ");
      const n = () => { const v = +i.value; return Number.isInteger(v) && v >= 1 && v <= B.count() ? v : null; };
      const ok = btn("Open page", () => { const v = n(); if (v) { closeSheet(); go(v); } }, "b main"); ok.disabled = true;
      i.addEventListener("input", async () => { const v = n(); ok.disabled = !v; where.textContent = v ? " " : i.value ? `Pages run from 1 to ${B.count()}.` : " "; if (v) { const p = await B.loadPage(v).catch(() => null); if (p && n() === v) where.textContent = `${B.ref(p.first.s, p.first.a)}, juz ${B.juzOf(p.first.s, p.first.a)}`; } });
      i.addEventListener("keydown", (e) => e.key === "Enter" && ok.click());
      body.replaceChildren(i, where, ok, el("p", { class: "lab", style: "margin-top:22px" }, "Or a juz"), el("div", { class: "grid" }, B.index.juz.map(([s, a], j) => el("button", { type: "button", "aria-label": `Juz ${j + 1}`, onclick: () => { closeSheet(); goAyah(s, a); } }, j + 1))));
      i.focus();
    },
    marks() {
      const list = keys("bm:").map((k) => [k.slice(3).split(":").map(Number), get(k)]).sort((a, b) => b[1] - a[1]);
      body.replaceChildren(...(list.length ? list.map(([[s, a]]) => el("button", { type: "button", class: "row", onclick: () => { closeSheet(); goAyah(s, a); } }, icon("mark", true), el("span", { class: "grow num" }, B.ref(s, a)), el("span", { class: "end" }, `Page ${B.pageOf(s, a)}`))) : [el("p", { class: "lab" }, "No bookmarks yet. Hold an ayah and tap Bookmark.")]));
    },
  };
  sheet("Go to", [chips([["surah", "Surah"], ["page", "Page"], ["marks", "Bookmarks"]], tab, (t) => show[t]()), body], { tall: true });
  show[tab]();
}
function voiceSheet() {
  const msg = el("p", { class: "num" }, "Getting ready"), level = el("i", {}), stopBtn = btn("Stop", () => closeSheet(), "b");
  let halt, gone = false; const mod = import("./voice.js"); mod.catch(() => {});
  const start = async () => {
    const mic = openMic(), v = await mod.catch(() => null); if (gone || !v) mic.release(); if (gone) return; if (!v) { msg.textContent = "Voice needs a connection the first time."; return; }
    halt = v.listen({ prepared: mic,
      onStatus: (t) => (msg.textContent = t), onLevel: (db) => (level.style.width = Math.max(0, Math.min(100, (db + 60) * 2)) + "%"),
      onFound: (s, a) => { closeSheet(true); goAyah(s, a); toast(B.ref(s, a)); },
      onError: (e) => { msg.textContent = e?.reason === "silent" ? "No sound is coming from the microphone. Close this and try again." : e?.reason === "waiting" ? "The microphone wasn't allowed yet. Close this, try again, and tap Allow." : e?.reason === "denied" ? "The microphone is blocked. Allow it for this app in your settings, then try again." : navigator.onLine ? "Listening didn't start. Close this and try again." : "Voice needs a connection the first time."; level.style.width = 0; },
    });
  };
  const begin = btn("Start listening", () => { begin.replaceWith(stopBtn); start(); }, "b main", "mic");
  msg.textContent = "Recite any part of an ayah and the page opens there.";
  sheet("Jump by voice", [msg, el("div", { class: "meter" }, level), begin, el("small", {}, "The first time, this downloads about 42 MB. After that it stays on the phone, and your voice never leaves it.")], { done: () => { gone = true; halt?.(); } });
}

/* ---------- long press ---------- */
function closeMenu() { if (menu) { layerShut(menu); menu = null; flash = null; redraw(); } }
async function openMenu(w, at, p = page) {
  closeDock(); closeMenu();
  const { s, a } = w, key = `bm:${s}:${a}`, marked = get(key) != null, covered = w.w >= 0 && H.isHidden(p, w);
  flash = { s, a }; clearTimeout(flashTimer); redraw();
  const act = (i, t, f, solid) => el("button", { type: "button", onclick: () => { closeMenu(); f(); } }, icon(i, solid), t);
  const top = el("button", { type: "button", class: "top", disabled: w.w < 0, onclick: () => { closeMenu(); wordSheet(s, a, w.w); } }, el("span", { class: "grow" }, el("b", { class: "num", style: "font-weight:600" }, B.ref(s, a)), el("small", { class: "mean" }, covered ? "Word is hidden. Tap for its meaning" : " ")));
  const m = (menu = el("div", { class: "menu", role: "dialog", "aria-label": B.ref(s, a) }, top, el("div", { class: "acts" },
    act("tr", "Translation", () => trSheet(s, a)), act("gloss", "Word by word", () => glossSheet(s, a)), act("play", "Play", () => listenFrom(s, a)), act("part", "Play part", () => pickPart([B.gid(s, a), Math.max(0, w.w)])), act("same", "Similar", () => similarSheet(s, a)),
    act("mark", marked ? "Unmark" : "Bookmark", () => { set(key, marked ? null : Date.now()); toast(marked ? "Bookmark removed" : `Bookmarked ${B.ref(s, a)}`); list?.marks(); redraw(); }, marked), act("copy", "Copy", () => copy(s, a)), listed ? act("pages", "Page view", () => { spot = { s, a }; setView("page"); goAyah(s, a); }) : act("view", "Ayah view", () => { spot = { s, a }; setView("ayah"); }))));
  layer.append(m);
  const h = m.offsetHeight, H0 = pager.H, { sat, sab } = safe(), above = at.y - h - 44;
  m.style.top = Math.max(sat + 8, Math.min(H0 - h - sab - 8, above > sat + 8 ? above : at.y + 44)) + "px"; m.offsetHeight; m.classList.add("in");
  if (w.w >= 0 && !covered) {
    const [mean, c] = await Promise.all([B.json(`words/${s}`).then(async (d) => d[a - 1][B.meaningAt(d, a, w.w, await wordsIn(s, a))]?.[0]).catch(() => ""), B.ayahCanvas(s, a, 300, { one: w.w, em: 27 }).catch(() => null)]);
    if (menu !== m) return; top.querySelector(".mean").textContent = mean || "Word meaning"; if (c) top.append(c);
  }
}
const wordsIn = async (s, a) => (await B.ayahWords(s, a, get("set:layout"))).words.filter((w) => w.w >= 0).length;
/** One ayah with the meaning under each word. A word opens on its own. */
async function glossSheet(s, a) {
  const got = await Promise.all([B.json(`words/${s}`), ayahOnPages(s, a)]).catch(() => null); if (!got) return toast("Word meanings aren't on the phone yet");
  const [d, words] = got, width = Math.min(620, phone.offsetWidth - (wide() ? 2 * safe().side : 0)) - 40, ar = arabic(words, width, { em: 31, means: B.meanings(d, a, words.filter((x) => x.w.w >= 0).length) }), box = el("div", { class: "gloss", role: "img", "aria-label": `${B.ref(s, a)}, word by word`, onclick: (e) => { const o = ar.at(e.clientX, e.clientY); if (o && o.w.w >= 0) wordSheet(s, a, o.w.w, () => glossSheet(s, a)); } }, ar.nodes);
  const first = el("div", { style: "display:flex;align-items:center" }, el("span", { class: "grow lab", style: "margin:0" }, "Tap a word for more about it"), ...around(s, a, (x, y) => { glossSheet(x, y); goAyah(x, y); }));
  const io = new IntersectionObserver((l) => { for (const e of l) { const p = e.target.piece; if (e.isIntersecting) { if (!p.on) p.paint(); } else if (p.on) p.free(); } }, { rootMargin: "500px" }); ar.nodes.forEach((c) => io.observe(c));
  sheet(B.ref(s, a), [first, box, btn("Translation", () => trSheet(s, a), "b", "tr")], { done: () => io.disconnect() });
}
/** The words of an ayah, each with the page it's on. */
async function ayahOnPages(s, a) { const out = []; for (let n = B.pageOf(s, a); n <= B.count(); n++) { const p = await B.loadPage(n), l = p.words.filter((w) => w.s === s && w.a === a); if (!l.length) break; out.push(...l.map((w) => ({ p, w }))); if (l.some((w) => w.w === -1)) break; } return out; }
async function copy(s, a) {
  try { const t = (await B.json("text/hafs"))[s - 1][a - 1]; await navigator.clipboard.writeText(`${t} (${B.ref(s, a)})`); toast("Ayah copied"); } catch { toast("Copying didn't work"); }
}
const around = (s, a, f) => { const g = B.gid(s, a), mk = (d, i, l) => { const ok = g + d >= 1 && g + d <= 6236; return el("button", { type: "button", class: "ib", "aria-label": l, disabled: !ok, onclick: () => ok && f(...B.fromGid(g + d)) }, icon(i)); }; return [mk(-1, "back", "Previous ayah"), mk(1, "go", "Next ayah")]; };
function trSheet(s, a) {
  const box = el("div", {}), ids = T.chosen();
  const first = el("div", { style: "display:flex;align-items:center" }, el("span", { class: "grow lab", style: "margin:0" }, ids.length > 1 ? `${ids.length} translations` : "Translation"), ...around(s, a, (x, y) => { trSheet(x, y); if (listed || B.pageOf(x, y) !== pager.n) goAyah(x, y); else go(pager.n, { s: x, a: y }); }));
  sheet(B.ref(s, a), [first, box, btn("Choose translations", () => trPick(() => trSheet(s, a)), "b")], {});
  T.list().catch(() => T.TOP).then((all) => box.replaceChildren(...ids.map((id) => {
    const t = all.find((x) => x.id === id) || { name: "Translation" }, p = el("p", { dir: "auto" }, "Loading");
    T.text(id, s, a).then((x) => (p.textContent = x)).catch(() => { p.className = "err"; p.textContent = navigator.onLine ? "This one didn't download. Close this and try again." : "Not on the phone yet. It downloads when you're online."; });
    return el("div", { class: "tr" }, el("small", {}, t.name), p);
  })));
}
async function trPick(back) {
  const list = el("div", { class: "list" }, el("p", { class: "lab" }, "Loading the list")), q = el("input", { class: "f", type: "text", placeholder: "Language or translator", autocomplete: "off", spellcheck: "false" });
  sheet("Translations", [q, el("small", {}, "They stack in the order you pick them."), list], { tall: true, back, done: () => { T.fetchChosen(); if (listed && list.pages.length) list.rebuild(); } });
  const all = await T.list().catch(() => T.TOP), cap = (x) => x[0].toUpperCase() + x.slice(1);
  const fill = () => {
    const k = q.value.trim().toLowerCase(), on = T.chosen();
    list.replaceChildren(...all.filter((t) => !k || `${t.name} ${t.by} ${t.lang}`.toLowerCase().includes(k)).map((t) => { const i = on.indexOf(t.id); return el("button", { type: "button", role: "checkbox", "aria-checked": String(i >= 0), class: `row ${i >= 0 ? "on" : ""}`, onclick: () => { const c = T.chosen(); if (i >= 0 && c.length === 1) return toast("Keep at least one translation"); set("set:trs", i >= 0 ? c.filter((x) => x !== t.id) : [...c, t.id]); fill(); } }, el("span", { class: "grow" }, t.name, el("small", {}, `${cap(t.lang)}${t.by && t.by !== t.name ? `, ${t.by}` : ""}`)), i >= 0 && el("span", { class: "end" }, i + 1), i >= 0 && icon("check")); }));
  };
  q.addEventListener("input", fill); fill();
}
async function wordSheet(s, a, w, back) {
  const [d, roots] = await Promise.all([B.json(`words/${s}`), B.json("roots")]).catch(() => [null]);
  if (!d) return toast("Word meanings aren't on the phone yet");
  const n = await wordsIn(s, a), [mean, latin, ...more] = d[a - 1][B.meaningAt(d, a, w, n)], [root, lemma] = trusted(d, s, a, w, n, more, (await B.json("text/hafs").catch(() => null))?.[s - 1][a - 1]), c = await B.ayahCanvas(s, a, 380, { one: w, em: 52 }), list = roots[root] || [];
  const step = (x) => { if (w + x >= 0 && w + x < n) return wordSheet(s, a, w + x, back); const g = B.gid(s, a) + x; if (g < 1 || g > 6236) return; const [s2, a2] = B.fromGid(g); if (s2 === s) wordSheet(s, a2, x > 0 ? 0 : d[a2 - 1].length - 1); };
  const field = (l, v, ar) => v && el("div", { class: "row" }, el("span", { class: "lab", style: "margin:0;width:120px" }, l), el("span", { class: ar ? "grow ar" : "grow", dir: "auto", style: ar ? "color:var(--ink);text-align:right;font-size:25px" : "" }, v));
  c.style.margin = "0 auto";
  sheet(B.ref(s, a), [
    el("div", { style: "display:flex;align-items:center" }, el("button", { type: "button", class: "ib", "aria-label": "Next word", onclick: () => step(1) }, icon("back")), el("div", { class: "grow" }, c), el("button", { type: "button", class: "ib", "aria-label": "Previous word", onclick: () => step(-1) }, icon("go"))),
    el("div", { class: "list" }, field("Meaning", mean || "No word meaning for this one"), field("Said as", latin), field("Root", root.replace(/ا/g, "أ"), true), field("Dictionary form", lemma, true)),
    list.length > 1 && btn(`Root appears in ${list.length} ayahs`, () => rootSheet(root, list, () => wordSheet(s, a, w, back)), "b"),
  ], { back });
}
function rootSheet(root, list, back) {
  const box = el("div", { class: "list" }); let n = 0;
  const more = btn("Show more", () => add(), "b");
  const add = () => { for (const k of list.slice(n, n + 25)) { const [s, a] = k.split(":").map(Number), r = el("button", { type: "button", class: "opt", onclick: () => { closeSheet(); goAyah(s, a); } }, el("small", { class: "num" }, `${B.ref(s, a)}, page ${B.pageOf(s, a)}`)); box.append(r); B.ayahCanvas(s, a, 370, { em: 21, lines: 3 }).then((c) => r.append(c)).catch(() => {}); } n += 25; more.hidden = n >= list.length; };
  add(); sheet(`Root ${root.replace(/ا/g, "أ")}`, [box, more], { tall: true, back });
}
/** The list of roots has some wrong. A root is only shown if the word has its letters, and a dictionary form if it has the root's. */
const plainAr = (x) => x.replace(/[^\u0621-\u064a\u0671]/g, "").replace(/[\u0621-\u0627\u0671\u0648-\u064a]/g, "");
function trusted(d, s, a, w, n, [root, lemma], text) {
  const word = text?.split(" ")[B.meaningAt(d, a, w, n)], has = (x) => [...plainAr(root)].every((c) => plainAr(x).includes(c)); if (!root || (word && !has(word))) return ["", ""]; return [root, lemma && has(lemma) ? lemma : ""];
}
/* ---------- similar ayahs ---------- */
const alike = () => B.json("alike"), split = (k) => k.split(":").map(Number);
let marks = null; // ayahs with a close look-alike, for the small mark beside their number
const loadMarks = () => alike().then((d) => { marks = new Set(Object.keys(d.ayahs).filter((k) => d.ayahs[k].some((x) => x[1]))); listed ? redrawAll("again") : pager?.refresh(); }).catch(() => {});
/** Fill a card only when it's about to be seen: some lists run to hundreds of ayahs. */
function lazy(box, fill) { const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); fill(); } }, { rootMargin: "500px" }); o.observe(box); }
const open = (s, a) => { closeSheet(); goAyah(s, a); };
const NOTE = { same: "Word for word the same", order: "Same words in a different order", vowel: "Only the vowels differ" };
export async function similarSheet(s, a, back) {
  const got = await Promise.all([alike(), B.json("text/hafs")]).catch(() => null); if (!got) return toast("Similar ayahs aren't on the phone yet");
  const [d, text] = got, all = d.ayahs[`${s}:${a}`] || [], words = (x, y) => text[x - 1][y - 1].split(" "), me = words(s, a), title = `Similar to ${s}:${a}`;
  const phrases = d.phrases.filter((p) => p[1].some(([k]) => k === `${s}:${a}`)), again = () => similarSheet(s, a, back);
  const phraseRows = phrases.length > 0 && el("div", {}, el("p", { class: "lab" }, "Phrases here that come back often"), el("div", { class: "list" }, phrases.map((p) => phraseRow(p, again, `${s}:${a}`))));
  if (!all.length) return sheet(title, [el("p", {}, phrases.length ? "No other ayah reads much like this one as a whole." : "No other ayah reads much like this one."), phraseRows], { back, tall: phrases.length > 0 });
  const list = all.map(([k, f]) => { const [x, y] = split(k); return { x, y, f, c: compare(me, words(x, y)) }; }), same = list.filter((o) => o.c.kind === "same"), rest = list.filter((o) => o.c.kind !== "same" || same.length === 1);
  const card = ({ x, y, c }) => {
    const mine = c.kind !== "same" && el("div", { class: "cmp" }), its = el("div", { class: "cmp" });
    const b = el("button", { type: "button", class: "opt two", onclick: () => open(x, y) }, mine && [el("small", { class: "num" }, `${s}:${a}`), mine], el("div", { class: "to" }, el("small", { class: "num grow" }, `${B.ref(x, y)}, page ${B.pageOf(x, y)}`), icon("go")), its, NOTE[c.kind] && el("small", {}, NOTE[c.kind]));
    lazy(b, () => { if (mine) draw(mine, s, a, c.a); draw(its, x, y, c.b); }); return b;
  };
  const draw = (box, x, y, o) => B.ayahCanvas(x, y, 370, { em: 23, ...o }).then((c) => box.replaceChildren(c)).catch(() => box.replaceChildren(el("small", {}, "This ayah isn't on the phone yet.")));
  const close = rest.filter((o) => o.f), far = rest.filter((o) => !o.f), more = el("div", {});
  if (far.length) more.append(btn(`${far.length} more ${far.length === 1 ? "shares" : "share"} a phrase`, () => more.replaceChildren(el("p", { class: "lab" }, "These share a phrase"), ...far.map(card)), "b wide"));
  sheet(title, [
    same.length > 1 && el("div", {}, el("p", { class: "lab" }, `Word for word the same in ${same.length} other ayahs`), el("div", { class: "chips" }, same.map((o) => el("button", { type: "button", "aria-label": `Go to ${B.ref(o.x, o.y)}`, onclick: () => open(o.x, o.y) }, `${o.x}:${o.y}`)))),
    rest.some((o) => o.c.kind !== "same") && el("p", { class: "lab" }, "The words that differ are lit. A thin line shows where a word is missing. Tap one to go there."),
    close.length > 0 && el("div", {}, close.map(card)), far.length > 0 && more, phraseRows,
  ], { tall: true, back });
}
const phraseRow = ([n, list], back, here) => {
  const [k, j] = list.find((x) => x[0] === here) || list[0], box = el("div", { class: "grow" }), r = el("button", { type: "button", class: "row", onclick: () => phraseSheet([n, list], back) }, el("span", { class: "end num" }, `${list.length} ayahs`), box, icon("go"));
  lazy(r, () => B.ayahCanvas(...split(k), 260, { em: 22, only: [j, j + n] }).then((c) => box.append(c)).catch(() => {})); return r;
};
function phraseSheet([n, list], back) {
  sheet(`In ${list.length} ayahs`, [el("p", { class: "lab" }, "See what comes before and after it each time."), el("div", {}, list.map(([k, j]) => {
    const [x, y] = split(k), r = el("button", { type: "button", class: "opt", onclick: () => open(x, y) }, el("small", { class: "num" }, `${B.ref(x, y)}, page ${B.pageOf(x, y)}`));
    lazy(r, () => B.json("text/hafs").then((t) => B.ayahCanvas(x, y, 370, { em: 22, mark: [j, j + n], diff: new Set(), only: [Math.max(0, j - 5), Math.min(t[x - 1][y - 1].split(" ").length, j + n + 5)] })).then((c) => r.append(c)).catch(() => {})); return r;
  }))], { tall: true, back });
}
const look = { by: "surah", at: null, top: 0 }; // where the reader was in the list, so Back returns there
async function browseSheet(keep) {
  const d = await alike().catch(() => null); if (!d) return toast("Similar ayahs aren't on the phone yet");
  const f = page?.first || { s: 1, a: 1 }, known = new Set(knownPages()), body = el("div", { class: "gap" });
  if (!keep) Object.assign(look, { at: null, top: 0 }); if (look.by === "known" && !known.size) look.by = "surah";
  const all = Object.keys(d.ayahs).map((k) => [...split(k), d.ayahs[k].filter((x) => x[1]).length]).filter((x) => x[2]);
  const back = () => browseSheet(true); let box;
  const show = () => {
    if (look.by === "phrase") return body.replaceChildren(el("p", { class: "lab" }, "Phrases that come back in many ayahs"), el("div", { class: "list" }, d.phrases.map((p) => phraseRow(p, () => { look.top = 0; back(); }))));
    const at = look.at ?? (look.by === "juz" ? B.juzOf(f.s, f.a) : f.s), test = { surah: (s) => s === at, juz: (s, a) => B.juzOf(s, a) === at, page: (s, a) => B.pageOf(s, a) === pager.n, known: (s, a) => known.has(B.pageOf(s, a)) }[look.by], rows = all.filter(([s, a]) => test(s, a));
    const pick = look.by === "surah" || look.by === "juz" ? el("select", { class: "f", "aria-label": look.by === "juz" ? "Juz" : "Surah", onchange: (e) => { look.at = +e.target.value; look.top = 0; show(); } }, look.by === "juz" ? B.index.juz.map((_, i) => el("option", { value: i + 1 }, `Juz ${i + 1}`)) : B.index.surahs.map((x, i) => el("option", { value: i + 1 }, `${i + 1}. ${x[0]}`))) : null;
    if (pick) pick.value = at;
    body.replaceChildren(...[pick, el("p", { class: "lab num" }, rows.length ? `${rows.length} ${rows.length === 1 ? "ayah has" : "ayahs have"} a close look-alike` : "No ayah here has a close look-alike."), el("div", {}, rows.map(([s, a, n]) => {
      const r = el("button", { type: "button", class: "opt peek", onclick: () => { look.top = box.querySelector(".body").scrollTop; similarSheet(s, a, back); } }, el("div", { class: "to" }, el("small", { class: "num grow" }, B.ref(s, a)), el("small", { class: "num" }, `${n} similar`)));
      lazy(r, () => B.ayahCanvas(s, a, 370, { em: 22, lines: 2 }).then((c) => r.append(c)).catch(() => {})); return r;
    }))].filter(Boolean));
  };
  show();
  box = sheet("Similar ayahs", [chips([["surah", "Surah"], ["juz", "Juz"], ["page", "This page"], ...(known.size ? [["known", "Pages I know"]] : []), ["phrase", "Phrases"]], look.by, (v) => { Object.assign(look, { by: v, at: null, top: 0 }); show(); }), body], { tall: true, back: moreSheet });
  if (keep) box.querySelector(".body").scrollTop = look.top;
}

/* ---------- listening ---------- */
const lastOfSurah = (s) => B.gid(s, B.surah(s).ayahs);
function listenFrom(s, a) { play(B.gid(s, a), lastOfSurah(s)); }
function ayahPick(label, g, change) {
  let [s, a] = B.fromGid(g);
  const S1 = el("select", { class: "f", "aria-label": `${label} surah` }, B.index.surahs.map((x, i) => el("option", { value: i + 1 }, `${i + 1}. ${x[0]}`))), A1 = el("select", { class: "f", "aria-label": `${label} ayah`, style: "max-width:104px" });
  const ay = () => { A1.replaceChildren(...Array.from({ length: B.surah(s).ayahs }, (_, i) => el("option", { value: i + 1 }, i + 1))); A1.value = a; S1.value = s; };
  S1.onchange = () => { s = +S1.value; a = label === "To" ? B.surah(s).ayahs : 1; ay(); change(B.gid(s, a)); }; A1.onchange = () => { a = +A1.value; change(B.gid(s, a)); }; ay();
  return { node: el("div", { style: "display:flex;gap:8px;align-items:center" }, el("span", { class: "lab", style: "margin:0;flex:0 0 44px" }, label), S1, A1), set: (x) => { [s, a] = B.fromGid(x); ay(); } };
}
const whole = (w) => w == null, where = (g, w) => `${B.ref(...B.fromGid(g))}${whole(w) ? "" : `, word ${w + 1}`}`;
/** part: {from, to} as global ayah numbers, and {w0, w1}, the words to start and stop at, or null for the ayah's own start and end. */
const begin = ({ from, to, w0 = null, w1 = null }) => { if (!whole(w0) || !whole(w1)) set("part", { from, to, w0, w1 }); play(from, to, w0, w1); };
async function listenSheet(part) {
  const p = page || (await B.loadPage(pager.n).catch(() => null)); if (!p) return;
  if (!part) {
    part = player.on ? { from: player.range[0], to: player.range[1], w0: player.words[0], w1: player.words[1] } : { from: B.gid(p.first.s, p.first.a), to: B.gid(p.last.s, p.last.a), w0: null, w1: null };
    if (!player.on && p.words.find((w) => w.a > 0 && w.w === 0) && p.first.w !== 0 && part.from < part.to) part.from++; // start at the first ayah that begins on this page
  }
  const back = () => listenSheet(part), last = get("part"), same = last && ["from", "to", "w0", "w1"].every((k) => last[k] === part[k]), words = el("small", {});
  const F = ayahPick("From", part.from, (g) => { Object.assign(part, { from: g, w0: null }); if (part.to < g) { Object.assign(part, { to: g, w1: null }); T1.set(g); } fill(); }), T1 = ayahPick("To", part.to, (g) => { Object.assign(part, { to: g, w1: null }); if (part.from > g) { Object.assign(part, { from: g, w0: null }); F.set(g); } fill(); });
  const line = (end) => {
    const [g, w] = end ? [part.to, part.w1] : [part.from, part.w0], b = el("button", { type: "button", class: "wd", onclick: () => wordPick(end, part, back) }, el("span", { class: "grow num" }, whole(w) ? (end ? "Stops after its last word" : "Starts at its first word") : `${end ? "Stops after" : "Starts at"} word ${w + 1}`));
    if (!whole(w)) B.ayahCanvas(...B.fromGid(g), 300, { one: w, em: 23, pitch: 1.9 }).then((c) => b.append(c)).catch(() => {}); return b;
  };
  const lines = [el("div", {}), el("div", {})], fill = () => { lines.forEach((x, i) => x.replaceChildren(line(i === 1))); const other = !reciter().words && !(whole(part.w0) && whole(part.w1)); words.textContent = other ? "Ash-Shuraim recites this one, since this reciter's words aren't timed." : reciter().words ? "Lights up each word" : "Lights up each ayah"; };
  const who = el("button", { type: "button", class: "row", onclick: () => reciterSheet(back) }, icon("play"), el("span", { class: "grow" }, reciter().name, words), icon("go")); fill();
  sheet("Listen", [who, last && !same && !player.on && el("button", { type: "button", class: "row", onclick: () => listenSheet({ ...last }) }, icon("repeat"), el("span", { class: "grow num" }, "The part you played last", el("small", {}, `${where(last.from, last.w0)} to ${where(last.to, last.w1)}`)), icon("go")),
    el("div", {}, F.node, lines[0]), el("div", {}, T1.node, lines[1]),
    el("div", {}, el("p", { class: "lab" }, "Repeat"), chips([[1, "Once"], [2, "2"], [3, "3"], [5, "5"], [10, "10"], [0, "Until I stop"]], get("set:times"), (v) => set("set:times", v))),
    el("div", {}, el("p", { class: "lab" }, "Silence after each ayah, for you to repeat it"), chips([[0, "None"], [1, "Same length"], [1.5, "Longer"]], get("set:gap"), (v) => set("set:gap", v))),
    el("div", { class: "pair" }, btn("Tap the words", () => { closeSheet(); pickPart(); }, "b", "part"), btn("Play", () => { closeSheet(); begin(part); }, "b main", "play"))]);
}
/** One ayah, to tap the word that a part starts at or stops after. */
async function wordPick(end, part, back) {
  const g = end ? part.to : part.from, [s, a] = B.fromGid(g), now = end ? part.w1 : part.w0, got = await Promise.all([B.ayahWords(s, a, get("set:layout")), B.json("text/hafs")]).catch(() => null); if (!got) return toast("This ayah isn't on the phone yet");
  const n = got[0].words.filter((w) => w.w >= 0).length, text = got[1][s - 1][a - 1].split(" "), pics = await Promise.all(Array.from({ length: n }, (_, i) => B.ayahCanvas(s, a, 300, { one: i, em: 27, pitch: 2 })));
  const take = (i) => { const w = end ? (i === n - 1 ? null : i) : i || null, k = end ? "w1" : "w0", o = end ? "w0" : "w1"; part[k] = w; if (part.from === part.to && !whole(part.w0) && !whole(part.w1) && part.w0 > part.w1) part[o] = null; back(); };
  sheet(end ? "Stop after which word?" : "Start at which word?", [el("p", { class: "lab num" }, B.ref(s, a)), el("div", { class: "pickw" }, pics.map((c, i) => { c.removeAttribute("aria-label"); const on = i === (whole(now) ? (end ? n - 1 : 0) : now); return el("button", { type: "button", lang: "ar", class: on ? "on" : "", "aria-label": text.length === n ? text[i] : `Word ${i + 1}`, "aria-pressed": String(on), onclick: () => take(i) }, c); }))], { back, tall: n > 40 }).querySelector(".pickw .on")?.scrollIntoView({ block: "nearest" });
}
/* A part can also be picked on the page itself: the first word, then the last, on any page. */
let picking = null;
function pickPart(first) {
  if (player.on) stopAudio(); prime(); picking = { first }; if (first) getReady(first[0]);
  const name = el("b", {}), sub = el("small", { class: "num" }), stop = () => { picking = null; showBar(null); };
  const fill = () => { name.textContent = picking.first ? "Tap the last word" : "Tap the first word"; sub.textContent = picking.first ? `From ${where(picking.first[0], picking.first[1])}` : "On any page"; }; picking.fill = fill; picking.stop = stop; fill();
  showBar({ el: el("div", { class: "bar" }, el("div", { class: "grow", role: "status" }, name, sub), el("button", { type: "button", class: "ib", "aria-label": "Go to another page", onclick: () => findSheet() }, icon("find")), el("button", { type: "button", class: "ib", "aria-label": "Cancel", onclick: stop }, icon("close"))) });
}
function picked({ s, a, w }) { // the number that ends an ayah stands for all of it
  const at = [B.gid(s, a), w]; if (!picking.first) { at[1] = Math.max(0, w); picking.first = at; picking.fill(); getReady(at[0]); return redraw(); }
  const far = (x) => x[0] * 1e3 + (x[1] < 0 ? 999 : x[1]), [A, Z] = [picking.first, at].sort((x, y) => far(x) - far(y)); picking = null;
  begin({ from: A[0], to: Z[0], w0: A[1] > 0 ? A[1] : null, w1: Z[1] < 0 ? null : Z[1] });
}
function reciterSheet(back) {
  const q = el("input", { class: "f", type: "text", placeholder: "Reciter", autocomplete: "off", spellcheck: "false" }), list = el("div", { class: "list" });
  const fill = () => { const k = q.value.trim().toLowerCase(); list.replaceChildren(...RECITERS.filter((r) => r.name.toLowerCase().includes(k)).map((r) => el("button", { type: "button", class: `row ${r === reciter() ? "on" : ""}`, onclick: () => { changeReciter(r.id); back(); } }, el("span", { class: "grow" }, r.name, el("small", {}, r.words ? "Word by word" : "Ayah by ayah")), r === reciter() && icon("check")))); };
  q.addEventListener("input", fill); fill(); sheet("Reciter", [q, list], { tall: true, back });
}
let follow = 0, lastBar = "";
function audioChanged() {
  if (player.on && !bar?.audio && !mode()) showBar(audioBar()); else if (!player.on && bar?.audio) showBar(null);
  if (!player.on) { follow = 0; lastBar = ""; redraw(); return; }
  bar?.fill?.(); redraw();
  if (mode()) return; keepUp(); if (listed) return;
  const said = word(), at = player.at + ":" + said, [s, a] = current();
  if (at !== lastBar) { // turn the page with the reciter, unless the reader has gone elsewhere
    lastBar = at; const n = B.pageOf(s, a);
    const target = async () => { let t = n; if (said) for (let i = 0; i < 3; i++) { const p = await B.loadPage(t + i).catch(() => null); if (p?.words.some((w) => w.s === s && w.a === a && w.w === said)) return t + i; } return t; };
    target().then((t) => { if (lastBar !== at) return; if (pager.n === t) follow = t; else if (!follow || pager.n === follow) { follow = t; if (!pager.g && !sheetOpen()) pager.go(t, true); } keepUp(); });
  }
}
const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];
function audioBar() {
  const name = el("b", { class: "num" }), sub = el("small", { class: "num" }), pp = el("button", { type: "button", class: "ib", onclick: toggleAudio }), sp = el("button", { type: "button", class: "ib num", "aria-label": "Speed", onclick: () => speed(SPEEDS[(SPEEDS.indexOf(get("set:speed")) + 1) % SPEEDS.length]) });
  const box = el("div", { class: "bar" }, el("button", { type: "button", class: "grow", onclick: () => { closeDock(); goAyah(...current()); listenSheet(); } }, name, sub), sp, el("button", { type: "button", class: "ib", "aria-label": "Previous ayah", onclick: () => skip(-1) }, icon("prev", true)), pp, el("button", { type: "button", class: "ib", "aria-label": "Next ayah", onclick: () => skip(1) }, icon("next", true)), el("button", { type: "button", class: "ib", "aria-label": "Stop", onclick: stopAudio }, icon("close")));
  let st;
  const fill = () => { if (!player.on) return; name.textContent = B.ref(...current()); sub.className = player.error ? "err num" : "num"; const times = get("set:times"); sub.textContent = player.error || (player.gap ? "Your turn" : voice().name + (times !== 1 ? `, ${player.round}${times ? ` of ${times}` : ""}` : "")); sp.textContent = get("set:speed") + "×"; const n = player.playing || player.loading ? "pause" : "play"; if (n !== st) { st = n; pp.replaceChildren(icon(n, n === "play")); pp.setAttribute("aria-label", n === "play" ? "Play" : "Pause"); } };
  fill(); return { el: box, fill, audio: true };
}
export const paint = (ms) => { ms ? animate(ms) : redraw(); keepUp(); };
export function showBar(b) {
  bar?.el.remove(); bar = b; if (b) phone.insertBefore(b.el, layer);
  arrange(); scrolls(); if (!listed) pager.redraw(); else list.refresh();
}

/* ---------- reciting ---------- */
export const beeps = () => toggle("Beep at a mistake", get("set:beep"), (v) => { set("set:beep", v); if (v) beep(); }, "When you recite an answer");
async function reciteSheet() {
  const p = page || (await B.loadPage(pager.n).catch(() => null)); if (!p) return;
  const begins = p.words.find((w) => w.a > 0 && w.w === 0) || p.first; let from = B.gid(begins.s, begins.a);
  const pct = get("set:hide"), start = btn("Start", () => { if (player.on) stopAudio(); R.begin(B.fromGid(from)); }, "b main", "mic"); R.warm(true);
  if (!R.checks.on) return sheet("Recite", [el("p", {}, `Read aloud from anywhere on this page. Each word lights up as you say it, and the page turns with you.${pct ? " Hidden words stay hidden until you've said them." : ""}`),
    el("button", { type: "button", class: "row", onclick: hideSheet }, icon("hide"), el("span", { class: "grow" }, "Hidden words", el("small", { class: "num" }, pct ? `${pct}% of each page` : "None")), icon("go")), start,
    el("small", {}, "It follows along and doesn't look for mistakes. The first time, it downloads about 42 MB. Your voice stays on this phone.")]);
  const list = [["all", "Every word"], ...(pct ? [["slider", `Your slider, ${pct}%`]] : []), ["none", "Nothing"]], hide = el("div", {}, el("p", { class: "lab" }, "Hide"), chips(list, get("set:recite"), (v) => set("set:recite", v)));
  if (!list.some(([k]) => k === get("set:recite"))) set("set:recite", "all");
  sheet("Recite", [el("p", {}, "Recite from memory. Hidden words appear as you say them, mistakes are marked, and the page turns with you."), ayahPick("From", from, (g) => (from = g)).node, hide,
    beeps(), start,
    el("small", {}, "It checks the words and harakat, not tajweed. The first time, it downloads about 42 MB. Your voice stays on this phone.")]);
}

/* ---------- tests ---------- */
function testSheet() { closeDock(); if (player.on) stopAudio(); Q.home(); }

/* ---------- pages to revise ---------- */
export function pagesSheet(back) {
  const box = el("div", {}), here = pager.n; let filter = "all";
  const start = (j) => B.pageOf(...B.index.juz[j]), end = (j) => (j < 29 ? start(j + 1) - (B.index.juz[j + 1] && startsPage(j + 1) ? 1 : 0) : B.count());
  const startsPage = (j) => { const [s, a] = B.index.juz[j], g = B.gid(s, a); return g === 1 || B.pageOf(...B.fromGid(g - 1)) !== B.pageOf(s, a); };
  const days = (n) => { const at = get(gradeKey(n))?.at; const d = Math.floor((Date.now() - at) / 864e5); return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
  const fill = () => {
    if (filter !== "all") {
      const list = knownPages().filter((n) => grade(n) === filter).sort((a, b) => get(gradeKey(a)).at - get(gradeKey(b)).at);
      return box.replaceChildren(...(list.length ? list.map((n) => { const s = el("span", { class: "grow num" }, `Page ${n}`, el("small", {}, " ")); B.loadPage(n).then((p) => (s.lastChild.textContent = B.ref(p.first.s, p.first.a))).catch(() => {}); return el("button", { type: "button", class: "row", onclick: () => { closeSheet(); go(n); } }, s, el("span", { class: "end" }, days(n))); }) : [el("p", { class: "lab" }, `No pages marked ${GRADES[filter].toLowerCase()}.`)]));
    }
    box.replaceChildren(...B.index.juz.map((_, j) => {
      const a = start(j) + (j && !startsPage(j) ? 1 : 0), b = end(j), pages = Array.from({ length: b - a + 1 }, (_, i) => a + i), all = pages.every((n) => grade(n) != null);
      return el("div", {}, el("div", { class: "juz" }, el("h3", {}, `Juz ${j + 1}`), el("button", { type: "button", onclick: () => { for (const n of pages) { if (all) { if (grade(n) === 0) setGrade0(n, null); } else if (grade(n) == null) setGrade0(n, 0); } fill(); } }, all ? (pages.some((n) => grade(n) === 0) ? "Clear" : "") : "I know this juz")),
        el("div", { class: "grid" }, pages.map((n) => el("button", { type: "button", class: `${grade(n) != null ? "g" + grade(n) : ""} ${n === here ? "here" : ""}`, "aria-label": `Page ${n}${grade(n) != null ? ", " + GRADES[grade(n)] : ""}`, onclick: () => { closeSheet(); go(n); } }, n))));
    }));
  };
  sheet("Your pages", [chips([["all", "All"], [1, "Forgot"], [2, "Shaky"], [3, "Smooth"]], "all", (v) => { filter = v; fill(); }), box], { tall: true, back });
  fill(); requestAnimationFrame(() => box.querySelector(".here")?.scrollIntoView({ block: "center" }));
}
const setGrade0 = (n, v) => set(gradeKey(n), v == null ? null : { g: v, at: Date.now() });

/* ---------- more ---------- */
function moreSheet() {
  closeDock();
  const legend = el("div", { class: "legend" });
  const fillLegend = async () => { const t = await B.json("tajweed").catch(() => null), l = get("set:layout"), c = B.tajweedColours(l); legend.hidden = !get("set:tajweed") || !t; if (t) legend.replaceChildren(...t.legend[l === "indopak" ? "indopak" : "madina"].map((x, i) => el("span", {}, el("i", { style: `background:${c[i]}` }), x.label.en))); };
  fillLegend();
  const link = (i, t, f, note) => el("button", { type: "button", class: "row", onclick: f }, icon(i), el("span", { class: "grow" }, t, note && el("small", {}, note)), icon("go"));
  sheet("More", [
    el("div", {}, el("p", { class: "lab" }, "Mushaf"), chips(["indopak", "madani", "uthmani"].map((x) => [x, NAMES[x]]), get("set:layout"), (v) => { switchLayout(v); fillLegend(); })),
    toggle("Tajweed colours", get("set:tajweed"), (v) => { set("set:tajweed", v); redrawAll(); fillLegend(); }), legend,
    toggle("Mark similar ayahs", get("set:alike"), (v) => { set("set:alike", v); redrawAll("again"); }, "A small diamond under the number of an ayah with a close look-alike"),
    el("div", {}, el("p", { class: "lab" }, "Light or dark"), chips([["auto", "As iPhone"], ["day", "Light"], ["night", "Dark"]], get("set:look"), (v) => { set("set:look", v); theme(); redrawAll(); fillLegend(); })),
    el("div", { class: "list" }, link("pages", "Your pages", () => pagesSheet(moreSheet), "Pick what to revise"), link("alike", "Similar ayahs", () => browseSheet(), "By surah, juz or phrase"), link("tr", "Translations", () => trPick(moreSheet)), link("same", "Report a bug or ask for a feature", () => reportSheet(moreSheet), "Claude reads these every day"), link("who", `Reading as ${nameOf(reader)}`, () => whoSheet(moreSheet), `Switch to ${others.map((r) => r.name).join(" or ")}`), link("check", "Backup", () => backupSheet(moreSheet), S.account.signedIn ? "On" : "Off, everything is only on this phone"), link("test", "Connect ChatGPT", () => chatgptSheet(moreSheet), S.account.chatgpt ? "On. It can make you quizzes" : "So it can make you quizzes")),
  ], { tall: true });
}
const reader = who || READERS[0].id, others = READERS.filter((r) => r.id !== reader);
function whoSheet(back) {
  sheet(`Reading as ${nameOf(reader)}`, [el("p", {}, "Each of you has your own marks, bookmarks, settings, quizzes and backup. Switching changes none of them."), others.map((r) => btn(`Switch to ${r.name}`, () => { try { switchTo(r.id); } catch (e) { toast(e.message); } }, "b main"))], { back });
}
function switchLayout(v) {
  const f = page?.first; if (player.on) follow = 0; H.forgetAll(); set("set:layout", v);
  pager.n = f ? B.pageOf(f.s, f.a) : Math.min(pager.n, B.count()); page = null; redrawAll("again"); B.loadPage(pager.n).then((p) => { page = p; remember(); }).catch(() => {}); keep();
}
export function reportSheet(back, kind = "bug") {
  const t = el("textarea", { class: "f", placeholder: "What happened, or what would you like?", "aria-label": "Your message" }), where = `Page ${pager.n}, ${NAMES[get("set:layout")]}`;
  const send = btn("Send", () => { const text = t.value.trim(); if (!text) return t.focus(); set(`outbox:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { kind, text, context: { where, version: window.VERSION, size: `${innerWidth}x${innerHeight}`, hide: get("set:hide"), device: navigator.userAgent }, at: Date.now() }); S.sync(); closeSheet(); toast(S.account.signedIn ? "Sent. Claude reads these every day." : "Saved. It's sent once Backup is on."); }, "b main");
  const past = S.replies.filter((r) => r.kind !== "quiz").slice(0, 20);
  sheet("Tell Claude", [chips([["bug", "Something's wrong"], ["feature", "New idea"]], kind, (v) => (kind = v)), t, el("small", { class: "num" }, `Sent with it: ${where}`), send,
    past.length > 0 && el("div", { class: "list" }, el("p", { class: "lab" }, "Earlier"), past.map((r) => el("div", { class: "row" }, el("span", { class: "grow" }, r.text, el("small", {}, r.reply || (r.status === "done" ? "Done" : "Not looked at yet"))))))], { back });
}
function backupSheet(back) {
  const msg = el("p", {}), out = el("div", {});
  const eraseBox = () => {
    const box = el("div", { style: "margin-top:20px" }), ask = btn("Erase this backup", () => box.replaceChildren(el("p", { style: "margin-bottom:10px" }, `This erases ${nameOf(reader)}'s backup, reports and quizzes for good. Whoever turns it on next owns it. What's on this phone stays, and ${others[0].name}'s backup isn't touched.${reader === READERS[0].id && S.account.chatgpt ? ` ChatGPT is disconnected for both of you.` : ""}`), el("div", { class: "pair" }, btn("Keep it", () => box.replaceChildren(ask), "b"), btn("Erase it", async () => { try { await S.reset(); toast("Erased. Nobody owns this backup now."); show(); } catch (e) { toast(e.message); } }, "b main"))), "b");
    box.append(ask); return box;
  };
  // Lets the daily check of reports run without anyone's laptop.
  const claudeBox = () => {
    const box = el("div", { style: "margin-top:20px" }), head = () => el("p", { class: "lab" }, "Claude's daily check");
    const draw = async () => {
      const c = await S.claude().catch(() => null); if (!c) return;
      if (c.on) return box.replaceChildren(head(), el("p", { style: "margin-bottom:10px" }, "Connected. Claude reads your reports once a day, and any recitation you send with them."), btn("Disconnect Claude", async () => { try { await S.claudeOff(); toast("Claude is disconnected"); draw(); } catch (e) { toast(e.message); } }, "b"));
      box.replaceChildren(head(), el("p", { style: "margin-bottom:10px" }, "Connect it once, and your reports are read without a laptop."), btn("Get a code for Claude", async () => { try { const { code } = await S.claudeCode(); box.replaceChildren(head(), el("p", { class: "num", style: "font-size:34px;letter-spacing:.08em" }, `${code.slice(0, 4)} ${code.slice(4)}`), el("small", {}, "Type it on the page Claude opens. It works once, for 10 minutes.")); } catch (e) { toast(e.message); } }, "b"));
    };
    draw(); return box;
  };
  const show = () => {
    const a = S.account, tryIt = async (b) => { b.disabled = true; try { await S.enable(); toast("Backup is on"); show(); } catch (e) { b.disabled = false; toast(e.name === "NotAllowedError" || e.name === "AbortError" ? "Face ID was cancelled" : e.message); } };
    if (a.signedIn) {
      msg.textContent = "On. Your pages, bookmarks and settings are backed up.";
      const code = el("input", { class: "f", type: "text", inputmode: "numeric", maxlength: 6, placeholder: "6-digit code", "aria-label": "Code from the other device" });
      out.replaceChildren(el("p", { class: "lab" }, "To add your laptop, open the app there, go to Backup, and type the code it shows."), el("div", { class: "pair" }, code, btn("Add", async () => { try { await S.pairApprove(code.value.trim()); code.value = ""; toast("Device added"); } catch (e) { toast(e.message); } }, "b main")), reader === READERS[0].id ? claudeBox() : "", eraseBox());
      out.className = "gap";
    } else if (!a.claimed && document.documentElement.classList.contains("framed")) { msg.textContent = `Off. Whoever turns this on first owns ${nameOf(reader)}'s backup, so it can only be turned on from an iPhone.`; out.replaceChildren(); }
    else if (!a.reachable) { msg.textContent = "The backup can't be reached right now. Everything is still saved on this phone."; out.replaceChildren(btn("Try again", async () => { await S.check(); show(); }, "b")); }
    else {
      msg.textContent = a.claimed ? "Off on this device. Sign in with the same Face ID, or with a code from your phone." : `Face ID keeps your pages, bookmarks and settings safe if you ever delete the app. Whoever turns this on first owns ${nameOf(reader)}'s backup, so use ${nameOf(reader)}'s own Face ID. The app itself opens without it.`;
      const b = btn(a.claimed ? "Sign in with Face ID" : "Turn on with Face ID", () => tryIt(b), "b main"), codeBox = el("div", {});
      out.replaceChildren(b, a.claimed ? btn("Use a code instead", async () => { try { const { id, code } = await S.pairNew(); codeBox.replaceChildren(el("p", { class: "num", style: "font-size:40px;letter-spacing:.12em" }, code), el("small", {}, "On your phone: More, Backup, type this code. It works for 10 minutes.")); const end = Date.now() + 6e5; const poll = async () => { if (!codeBox.isConnected || Date.now() > end) return; const r = await S.pairPoll(id).catch(() => ({})); if (r.ok) { await S.check(); toast("Backup is on"); show(); } else setTimeout(poll, 2500); }; poll(); } catch (e) { toast(e.message); } }, "b") : "", codeBox);
      out.className = "gap";
    }
  };
  sheet(`${nameOf(reader)}'s backup`, [msg, out], { back }); show(); S.check().then(show);
}

const when = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "long" });
const SAY = ["Make me a quiz of 10 questions from my shaky pages", "Which ayahs do I keep mixing up? Show me how they differ", "Go through what I got wrong this week and test me on it again", "How do I hide words on a page?"];
const SHARE = `${READERS.map((r) => r.name).join(" and ")} share it, each with their own pages and quizzes, so it asks who you are first.`;
const seesPages = () => { if (get("gpt:sees") == null) set("gpt:sees", true); return toggle("The pages you open", get("gpt:sees") !== false, (v) => { set("gpt:sees", v); S.sync(); }, "How often, and when you last did"); };
/** What the reader told ChatGPT about themselves, and a way to clear it. */
function noted() {
  const v = get("gpt:about"); if (!v || !(v.memorised?.length || v.wants)) return null;
  const box = el("div", {}, el("p", { class: "lab" }, "What you told it"), v.memorised?.length > 0 && el("p", { class: "num" }, `You know: ${v.memorised.join(", ")}`), v.wants && el("p", {}, `You want: ${v.wants}`), btn("Forget this", () => { set("gpt:about", null); S.sync(); box.remove(); toast("Forgotten"); }, "b")); return box;
}
/** Said once to someone who connected before ChatGPT could see this much. Until then it isn't told which pages are opened. */
function gptNews() {
  if (!S.account.chatgpt || get("gpt:sees") != null || sheetOpen() || mode() || menu || dock || player.on || document.hidden) return;
  sheet("ChatGPT can make you quizzes", [el("p", {}, `It can also go through your past answers and find the ayahs you mix up. ${SHARE} For example:`), el("div", { class: "card" }, SAY.slice(1).map((t) => el("p", {}, t))),
    el("div", {}, el("p", { class: "lab" }, "It can also see"), el("div", { class: "list" }, seesPages())), el("small", {}, "Change this any time under More, Connect ChatGPT."), btn("Done", () => { closeSheet(); S.sync(); }, "b main")]);
}
function chatgptSheet(back) {
  const box = el("div", { class: "gap" }); let turn = 0;
  const show = async () => {
    const mine = ++turn;
    if (!S.account.signedIn) return box.replaceChildren(el("p", {}, "ChatGPT can look at the pages you find hard and put quizzes on them in this app. It can also go through your past answers with you. Turn on Backup first, so that ChatGPT can reach your pages."), btn("Go to Backup", () => backupSheet(() => chatgptSheet(back)), "b main"));
    let c; try { c = await S.chatgpt(); } catch (e) { return box.replaceChildren(el("p", {}, "This needs a connection. Check yours and try again."), btn("Try again", show, "b")); }
    if (mine !== turn) return; S.account.chatgpt = c.on;
    if (c.on) {
      const off = btn("Disconnect", () => { const w = el("div", {}, el("p", { style: "margin-bottom:10px" }, `This disconnects it for both ${READERS.map((r) => r.name).join(" and ")}. ChatGPT won't see pages and answers or add quizzes any more. The quizzes you have stay.`), el("div", { class: "pair" }, btn("Keep it", show, "b"), btn("Disconnect", async () => { try { await S.chatgptOff(); toast("ChatGPT is disconnected"); show(); } catch (e) { toast(e.message); } }, "b main"))); off.replaceWith(w); }, "b");
      return box.replaceChildren(el("p", {}, `Connected since ${when(c.at)}. ${c.used ? `Last used ${when(c.used)}.` : "Not used yet."}`), el("p", {}, SHARE), el("p", {}, "In the ChatGPT app, type @Quran and ask, for example:"), el("div", { class: "card" }, SAY.map((t) => el("p", {}, t))), el("p", {}, "Quizzes it makes are under Quizzes."),
        el("div", {}, el("p", { class: "lab" }, "What ChatGPT sees"), el("p", {}, "The pages you marked, your test answers, right and wrong, and your quizzes."), el("div", { class: "list" }, seesPages(),
          toggle("Let it mark pages", get("gpt:marks") === true, (v) => { set("gpt:marks", v); S.sync(); }, "So you can say \u201cI know juz 30\u201d and it marks them"))), noted() || "", off);
    }
    if (reader !== READERS[0].id) return box.replaceChildren(el("p", {}, `It isn't connected. ${READERS.map((r) => r.name).join(" and ")} share one ChatGPT, and it's connected once, from ${READERS[0].name}'s app: More, Connect ChatGPT. After that it works here too.`), btn("Check again", show, "b"));
    const url = btn("Copy the address", async () => { try { await navigator.clipboard.writeText(c.url); toast("Copied"); } catch { toast("Couldn't copy. Type it instead."); } }, "b"), out = el("div", {});
    const step = (n, ...t) => el("div", { class: "row", style: "align-items:baseline" }, el("span", { class: "no" }, n), el("div", { class: "grow" }, ...t));
    const ask = btn("Get a code", async () => {
      ask.disabled = true; let r; try { r = await S.chatgptCode(); } catch (e) { ask.disabled = false; return toast(e.message); }
      ask.disabled = false; ask.lastChild.textContent = "Get a new code";
      const id = ++turn; out.replaceChildren(el("p", { class: "num", style: "font-size:40px;letter-spacing:.08em" }, `${r.code.slice(0, 4)} ${r.code.slice(4)}`), el("small", {}, "Works once, for 10 minutes. Only type it on the page ChatGPT opens."));
      const poll = async () => { if (!box.isConnected || id !== turn) return; if (Date.now() > r.until) return out.replaceChildren(el("small", {}, "That code ran out. Get a new one.")); const x = await S.chatgpt().catch(() => ({})); if (id !== turn) return; if (x.on) { toast("ChatGPT is connected"); show(); } else setTimeout(poll, 2500); }; setTimeout(poll, 2500);
    }, "b main");
    box.replaceChildren(el("p", {}, "Do this once on a computer. After that, ChatGPT can make you quizzes from your iPhone too."), el("div", { class: "list" },
      step(1, "On the computer, open chatgpt.com/plugins. Press Add, then Add custom MCP server."),
      step(2, "Name it Quran, and use this as the server URL:", el("p", { style: "overflow-wrap:anywhere;margin:6px 0 10px;-webkit-user-select:text;user-select:text;color:var(--gold)" }, c.url), url),
      step(3, "Leave Authentication on OAuth, tick the box, and press Create as a plugin. Then press Continue to Quran."),
      step(4, "It asks for a code. Get it here:", el("div", { style: "margin-top:10px" }, ask), out)));
  };
  box.append(el("p", {}, "Checking")); sheet("Connect ChatGPT", [box], { tall: true, back }); show();
}

/* ---------- start ---------- */
function keep() { // hold the chosen mushaf, words and translations on the phone
  navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ keep: get("set:layout") })).catch(() => {});
}
function updates(reg) {
  const born = performance.now(), had = !!navigator.serviceWorker.controller; let mine = false;
  const quiet = () => !player.on && !mode() && !sheetOpen() && !menu && !dock && !picking;
  const take = () => { if (reg.waiting && had && quiet() && (document.hidden || performance.now() - born < 8000)) { mine = true; reg.waiting.postMessage("take"); } };
  navigator.serviceWorker.addEventListener("controllerchange", () => mine && location.reload());
  reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", take));
  document.addEventListener("visibilitychange", () => (document.hidden ? take() : reg.update().catch(() => {})));
  take();
}
let moving, afar;
/** The phone was turned, or the window changed: the same words stay at the top. */
function turned() {
  if (listed) { pager.size(); scrolls(); return list.resize(); }
  const at = seenFirst(), low = pager.v.y < -1; pager.v = { z: 1, x: 0, y: 0 }; pager.size(); scrolls(); if (at && (low || turned.at)) bring(at.s, at.a); turned.at = low;
}
async function start() {
  fit(); theme(); H.forgetAll();
  try { await Promise.all([B.loadIndex(), document.fonts.load("500 13px Spectral"), document.fonts.load("600 17px Spectral"), document.fonts.load("400 14px Spectral")]); }
  catch { document.body.append(el("div", { style: "position:fixed;inset:0;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;padding:40px;text-align:center" }, el("p", {}, "The pages didn't load. Check your connection and try again."), btn("Try again", () => location.reload(), "b"))); return; }
  carryOver(B.index.moved);
  const last = get("last");
  pager = new Pager(host, { count: () => B.count(), draw, tall, onScroll: () => { if (pager.g) away = performance.now(); }, onPage, onTap, onLong, onUp: () => { if (mode() || sheetOpen() || menu || picking) return; closeDock(); hideSheet(); } });
  const n = last ? (last.layout === get("set:layout") ? (last.v || last.layout !== "indopak" ? last.n : B.index.moved.best[last.n - 1]) : B.pageOf(last.s, last.a)) : 1;
  if (ayahs()) { pager.off = true; if (last) spot = { s: last.s, a: last.a }; }
  scrolls(); pager.go(Math.min(n, B.count()));
  addEventListener("resize", () => { fit(); if (host.offsetWidth !== pager.W || host.offsetHeight !== pager.H) turned(); });
  dark.addEventListener("change", () => { theme(); redrawAll(); });
  addEventListener("keydown", (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const by = { ArrowDown: 90, ArrowUp: -90, PageDown: 500, PageUp: -500, " ": 500 }[e.key]; if (by && !listed && tall() && !/BUTTON/.test(e.target.tagName)) return pager.scrollTo(-pager.v.y + by, true); if (e.key === "ArrowLeft" && !listed) pager.go(pager.n + 1, true); else if (e.key === "ArrowRight" && !listed) pager.go(pager.n - 1, true); else if (e.key === "Escape") { closeMenu(); closeDock(); sheetOpen() ? closeSheet() : picking?.stop(); } });
  player.listeners.add(audioChanged);
  onChange((k, v, remote) => { if (remote) { if (/^set:(layout|look|tajweed|alike|view|size|asize|gloss|showtr)/.test(k)) { theme(); H.forgetAll(); clearTimeout(afar); afar = setTimeout(() => { scrolls(); if (listed) redrawAll("again"); else pager.size(); arrange(); }); } else if (/^bm:/.test(k)) redraw(); else if (/^grade:indopak:/.test(k) && v) { clearTimeout(moving); moving = setTimeout(() => { carryOver(B.index.moved); redraw(); }); } } else S.soon(); });
  document.addEventListener("visibilitychange", () => (document.hidden ? clearTimeout(stay) : staying()));
  tidy(); loadMarks(); S.check().then(() => setTimeout(gptNews, 1500)); setTimeout(() => T.fetchChosen(), 2500); navigator.storage?.persist?.().catch(() => {});
  if ("serviceWorker" in navigator && window.VERSION !== "dev") navigator.serviceWorker.register("sw.js").then((r) => { keep(); updates(r); }).catch(() => {});
  const iphone = /iPhone/.test(navigator.userAgent), installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (iphone && !installed && !localStorage.getItem("quran.hint")) { localStorage.setItem("quran.hint", 1); setTimeout(() => sheet("Put it on your Home Screen", [el("p", {}, "Tap the Share button in Safari, then Add to Home Screen. It then opens full screen and works offline.")]), 1200); }
  if (location.hostname === "localhost") window.__t = { merge, play, pager, B, H, Q, R, player, S, get, set, app, go, geo, setView, resize, get list() { return listed ? list : null; }, sheets: { trSheet, similarSheet, listenSheet, ...Q.tests } };
  if (pager.off) { clearTimeout(turning); await toAyahs(); } else await B.loadPage(pager.n).catch(() => {});
  if (sessionStorage.getItem("quran.recite")) { sessionStorage.removeItem("quran.recite"); reciteSheet(); } // opened again because the microphone stayed silent
}
export const ready = start(); // settles once the first page can be seen
