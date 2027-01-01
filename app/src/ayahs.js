// The ayah by ayah view: a whole surah down the screen, each ayah with its translations, and the meaning under each word if wanted.
// Arabic is drawn in pieces, and only the pieces near the screen are kept. Heights are all known before anything shows, so nothing jumps.
import * as B from "./book.js";
import * as H from "./hide.js";
import * as T from "./tr.js";
import { get } from "./state.js";
import { el, icon } from "./ui.js";

const dpr = () => Math.min(3, Math.max(2, devicePixelRatio || 1)), pen = document.createElement("canvas").getContext("2d"), FONT = "Spectral, Georgia, serif";
/** A meaning on as few lines as fit in max. */
function wrap(text, size, max) {
  pen.font = `400 ${size}px ${FONT}`; const out = [""]; let wide = 0;
  for (const w of text.split(" ")) { const t = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (out.at(-1) && pen.measureText(t).width > max) out.push(w); else out[out.length - 1] = t; }
  for (const l of out) wide = Math.max(wide, pen.measureText(l).width); return { lines: text ? out : [], wide };
}
/** Arabic words set to a width, as elements. words: [{p: page, w: word}]. means: the meanings under them, [[text, words it covers]], or null.
 * look: {hl(s, a, w), hidden(p, w)}. Returns {nodes, refresh(force), at(x, y): the word under a point of the screen, rowOf(w): where it is, free()} */
export function arabic(words, width, { em, means, look = {}, mid }) {
  const k = em / 1000, gap = em * (means ? 0.42 : 0.27), pitch = em * 2.08, fs = Math.max(13, Math.min(18, 7 + em * 0.24)), lh = fs * 1.22, cells = [];
  let i = 0;
  const take = (ws, text) => { const arab = ws.reduce((n, x) => n + x.w.own[0] * k, 0) + (ws.length - 1) * em * 0.2, f = Math.min(1, width / arab), t = text && wrap(text, fs, Math.min(width, Math.max(arab, fs * 6.4))); cells.push({ ws, f, arab: arab * f, t, wide: Math.max(arab * f, t?.wide || 0) }); };
  if (means) for (const [text, n] of means) { take(words.slice(i, i + n), text); i += n; }
  for (; i < words.length; i++) take([words[i]]);
  const rows = []; let row = null, x = 0;
  for (const c of cells) {
    if (!row || x + c.wide > width + 0.5) {
      const carry = row && c.ws[0].w.w === -1 && row.cells.length > 1 ? row.cells.pop() : null; // the ayah's number never stands alone
      rows.push((row = { cells: [], x: 0 })); x = 0; if (carry) { row.cells.push(carry); carry.x = 0; x = carry.wide + gap; }
    }
    c.x = x; row.cells.push(c); x += c.wide + gap;
  }
  const spots = []; let y = 0;
  rows.forEach((r, n) => {
    const lines = Math.max(0, ...r.cells.map((c) => c.t?.lines.length || 0)), full = r.cells.at(-1).x + r.cells.at(-1).wide, shift = mid ? (width - full) / 2 : 0; r.y = y; r.h = pitch + (means ? lines * lh + em * 0.3 : 0); y += r.h;
    for (const c of r.cells) { const right = width - shift - c.x - (c.wide - c.arab) / 2; let at = right; for (const o of c.ws) { const w = o.w.own[0] * k * c.f; at -= w; spots.push({ ...o, f: c.f, row: n, x: at, y: r.y, wide: w, h: pitch, cell: c }); at -= em * 0.2 * c.f; } c.mid = width - shift - c.x - c.wide / 2; }
  });
  // pieces of whole rows, none taller than a screen
  const parts = []; for (const r of rows) { const p = parts.at(-1); if (p && r.y + r.h - p.y < 620) { p.rows.push(r); p.h = r.y + r.h - p.y; } else parts.push({ y: r.y, h: r.h, rows: [r] }); }
  const state = (o) => { const a = o.w.a > 0 && o.w.w >= 0 ? look.hidden?.(o.p, o.w) || 0 : 0; return `${a.toFixed(2)}${look.hl?.(o.w) ? "h" : ""}`; };
  const paint = (p) => {
    const c = p.c, d = dpr(), t = B.THEMES[B.theme()]; p.seen = p.spots.map(state).join(); p.look = key();
    if (!p.on) { c.width = Math.ceil((width + 2 * PAD) * d); c.height = Math.ceil(p.h * d); p.on = true; }
    const x = c.getContext("2d"), base = [d, PAD * d, -p.y * d], flat = () => x.setTransform(d, 0, 0, d, PAD * d, -p.y * d); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    for (const o of p.spots) if (look.hl?.(o.w)) { flat(); x.fillStyle = t.hl; x.beginPath(); x.roundRect(o.x - em * 0.1, o.y + pitch * 0.06, o.wide + em * 0.2, pitch * 0.9, 6); x.fill(); }
    for (const o of p.spots) {
      const gone = o.w.a > 0 && o.w.w >= 0 ? look.hidden?.(o.p, o.w) || 0 : 0; if (gone >= 1) continue; x.globalAlpha = 1 - gone; const own = o.w.own;
      B.drawWord(x, o.p.set, o.w, o.x + own[1] * k * o.f, o.y + pitch * 0.5 + em * 0.26, k, base, o.w.w === -1 || o.w.kind === 0 ? t.mark : t.ink, get("set:tajweed") ? B.tajweedColours(o.p.layout) : null, own[2] * o.f);
    }
    x.globalAlpha = 1;
    if (means) { flat(); x.fillStyle = t.soft; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = `400 ${fs}px ${FONT}`; for (const r of p.rows) for (const c of r.cells) c.t?.lines.forEach((l, i) => x.fillText(l, c.mid, r.y + pitch + fs * 0.85 + i * lh)); }
  };
  const key = () => `${B.theme()}${get("set:tajweed")}`, PAD = 6;
  for (const p of parts) { p.spots = spots.filter((s) => s.y >= p.y - 0.1 && s.y < p.y + p.h - 0.1); p.c = el("canvas", { class: "ar-part", "aria-hidden": "true" }); p.c.width = p.c.height = 0; p.c.style.cssText = `width:${width + 2 * PAD}px;height:${p.h}px;margin:0 ${-PAD}px`; p.c.piece = p; p.paint = () => paint(p); p.free = () => { p.c.width = p.c.height = 0; p.on = false; }; }
  return {
    nodes: parts.map((p) => p.c), parts, height: y,
    refresh: (force) => { for (const p of parts) if (p.on && (force || p.look !== key() || p.seen !== p.spots.map(state).join())) paint(p); },
    at(X, Y) { for (const p of parts) { const r = p.c.getBoundingClientRect(); if (Y < r.top || Y >= r.bottom || !r.width) continue; const q = r.width / (width + 2 * PAD), x = (X - r.left) / q - PAD, v = (Y - r.top) / q + p.y; const row = p.rows.find((o) => v >= o.y && v < o.y + o.h); let best = null, far = 14; for (const o of p.spots) { if (o.y !== row?.y) continue; const c = o.cell, l = means && c.ws.length === 1 ? Math.min(o.x, c.mid - c.wide / 2) : o.x, z = means && c.ws.length === 1 ? Math.max(o.x + o.wide, c.mid + c.wide / 2) : o.x + o.wide, d = x < l ? l - x : x > z ? x - z : 0; if (d < far) { far = d; best = o; } } return best; } return null; },
    rowOf(w) { const o = spots.find((s) => s.w.w === w) || spots[0]; return { y: o.y, h: rows[o.row].h }; },
  };
}
/** Draws pieces as they come near the screen, and lets go of them when they're far. */
const nearby = (root) => new IntersectionObserver((list) => { for (const e of list) { const p = e.target.piece; if (e.isIntersecting) { if (!p.on) p.paint(); } else if (p.on) p.free(); } }, { root, rootMargin: "700px 0px" });

/** The words of every ayah of a surah, and its heading. */
async function surahWords(s) {
  const layout = get("set:layout"), n = B.surah(s).ayahs, from = B.pageOf(s, 1, layout), to = Math.min(B.count(layout), B.pageOf(s, n, layout) + 2), pages = await Promise.all(Array.from({ length: to - from + 1 }, (_, i) => B.loadPage(from + i, layout))), ayahs = Array.from({ length: n }, () => []), name = [], opening = [];
  for (const p of pages) for (const w of p.words) if (w.s === s) (w.kind === 0 ? name : w.a > 0 ? ayahs[w.a - 1] : opening).push({ p, w });
  return { s, layout, pages, ayahs, name, opening };
}

/** host: the element to fill. on: {tap(page, word), blank(), hold(page, word, point), menu(surah, ayah, page, word, point), play(s, a), similar(s, a), moved(s, a), hl(): {s, a, w}, alike(s, a)} */
export function ayahView(host, on) {
  const box = el("div", { class: "ayahs", tabindex: -1, role: "region", "aria-label": "Ayah by ayah" }); host.append(box);
  let now = null, list = [], width = 0, turn = 0, cur = null, io = null, touched = 0, was = null, fly = 0, quiet = 0, last = "";
  const em = () => 30 * (get("set:asize") || 1), hl = (w) => { const h = on.hl(); return h && h.s === w.s && h.a === w.a && (h.w == null || h.w === w.w); }, look = { hl, hidden: H.amount };
  const size = () => Math.min(680, box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) - parseFloat(getComputedStyle(box).paddingRight));
  const set = (o) => { // the Arabic of one ayah
    o.ar?.nodes.forEach((c) => { io.unobserve(c); c.piece.free(); }); const words = now.ayahs[o.a - 1];
    o.ar = arabic(words, width, { em: em(), look, means: now.words && B.meanings(now.words, o.a, words.filter((x) => x.w.w >= 0).length) });
    o.box.replaceChildren(...o.ar.nodes); o.ar.nodes.forEach((c) => io.observe(c));
  };
  const trs = (o) => { const ids = get("set:showtr") ? T.chosen() : []; o.tr.replaceChildren(...ids.map((id, i) => { const rows = now.tr[i], t = rows?.[B.gid(now.s, o.a) - 1]; return el("div", { class: "tr" }, ids.length > 1 && el("small", {}, now.names[i]), el("p", { dir: "auto", class: t ? "" : "soft" }, t || (rows === null ? "Not on the phone yet. It downloads when you're online." : "Loading"))); })); };
  const tops = () => list.map((o) => o.el.offsetTop);
  /** The ayah at the top of the screen, and how far into it. */
  const top = () => { const y = box.scrollTop + edge(), t = tops(); let i = t.findLastIndex((v) => v <= y + 8); if (i < 0) i = 0; return list[i] && { a: list[i].a, by: y - t[i] }; };
  const edge = () => parseFloat(getComputedStyle(box).paddingTop) || 0;
  const back = (h) => { const o = h && list[h.a - 1]; if (o) { quiet = performance.now() + 200; box.scrollTop = Math.max(0, o.el.offsetTop - edge() + h.by); } };
  async function load(s) {
    const mine = ++turn, trOn = get("set:showtr"), ids = trOn ? T.chosen() : [], [w, words] = await Promise.all([surahWords(s), get("set:gloss") ? B.json(`words/${s}`).catch(() => null) : null]); if (mine !== turn) return false;
    // a connection that's slow or gone never holds up the Arabic: what isn't there in a moment is filled in later
    const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 350))]), got = ids.map((id) => T.load(id)), names = ids.every((id) => T.TOP.some((t) => t.id === id)) ? Promise.resolve(T.TOP) : T.list().catch(() => T.TOP), called = (all) => ids.map((id) => all.find((t) => t.id === id)?.name || "Translation");
    const [tr, known] = await Promise.all([soon(Promise.all(got.map((p) => p.catch(() => null)))), soon(names)]); if (mine !== turn) return false;
    now = { ...w, words, names: called(known || T.TOP), tr: tr || ids.map(() => undefined) };
    if (!known) names.then((all) => { if (mine !== turn) return; now.names = called(all); const h = top(); list.forEach(trs); back(h); });
    if (!tr) got.forEach((p, i) => p.catch(() => null).then((rows) => { if (mine !== turn) return; now.tr[i] = rows; const h = top(); list.forEach(trs); back(h); }));
    return true;
  }
  function build() {
    io?.disconnect(); io = nearby(box); width = size(); const { s } = now, x = B.surah(s); box.style.setProperty("--tr", Math.round(Math.max(16, Math.min(25, 13.5 + em() * 0.13)) * 2) / 2 + "px");
    const other = (d) => { const n = s + d; return n >= 1 && n <= 114 && el("button", { type: "button", class: "b wide", onclick: () => show(n, 1) }, `${d > 0 ? "Next" : "Previous"}: ${B.surah(n).name}`); }, still = (words, size) => { const a = arabic(words, width, { em: size, mid: true }); a.nodes.forEach((c) => io.observe(c)); return a; };
    now.still = [now.name.length && still(now.name, 27), now.opening.length && still(now.opening, Math.min(30, width / 10.5))].filter(Boolean);
    list = now.ayahs.map((_, i) => {
      const a = i + 1, k = `${s}:${a}`, o = { a, box: el("div", { class: "ar", role: "img", "aria-label": B.ref(s, a) }), tr: el("div", {}) };
      const mark = el("span", { class: "marked" }, icon("mark", true)), name = el("button", { type: "button", class: "num ref", "aria-label": `Menu for ${B.ref(s, a)}`, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(), f = now.ayahs[i][0]; on.menu(f.p, f.w, { X: r.left, Y: r.bottom }); } }, k, mark);
      o.mark = () => { mark.hidden = get(`bm:${k}`) == null; }; o.mark();
      o.el = el("article", {}, el("header", {}, name, on.alike(s, a) && el("button", { type: "button", class: "ib", "aria-label": `Ayahs similar to ${k}`, onclick: () => on.similar(s, a) }, icon("same")), el("button", { type: "button", class: "ib", "aria-label": `Play ${k}`, onclick: () => on.play(s, a) }, icon("play"))), o.box, o.tr);
      set(o); trs(o); return o;
    });
    box.replaceChildren(other(-1) || "", el("div", { class: "title" }, el("div", { class: "band", role: "img", "aria-label": `Surah ${x.name}` }, now.name.length ? now.still[0].nodes : ""), el("p", { class: "num" }, `${s}. ${x.name}`), el("small", { class: "num" }, `${x.meaning}, ${x.ayahs} ayahs`), now.opening.length > 0 && el("div", { class: "opening", role: "img", "aria-label": "Bismillah" }, now.still.at(-1).nodes)), ...list.map((o) => o.el), other(1) || "");
  }
  const tell = () => { const t = top(); if (!t || !now) return; cur = { s: now.s, a: t.a }; const k = `${now.s}:${t.a}`; if (k !== last) { last = k; on.moved(now.s, t.a); } };
  /** Opens at an ayah. */
  async function show(s, a = 1, { light, smooth } = {}) {
    cur = { s, a }; if (!now || now.s !== s || now.layout !== get("set:layout")) { let ok; try { ok = await load(s); } catch { box.replaceChildren(el("div", { class: "title" }, el("p", {}, navigator.onLine ? "This surah didn't load." : "This surah isn't on the phone yet. Connect once to download it."), el("button", { type: "button", class: "b", onclick: () => show(s, a) }, "Try again"))); now = null; list = []; return; } if (!ok) return; build(); smooth = false; }
    const o = list[a - 1]; if (!o) return; const y = a === 1 ? 0 : Math.max(0, o.el.offsetTop - edge() - 4); was = null;
    if (smooth) slide(y); else { stop(); box.scrollTop = y; } last = ""; tell(); cur = { s, a };
    if (light) { o.el.classList.remove("lit"); o.el.offsetWidth; o.el.classList.add("lit"); setTimeout(() => o.el.classList.remove("lit"), 2600); }
  }
  const stop = () => { cancelAnimationFrame(fly); fly = 0; };
  function slide(y) { stop(); y = Math.max(0, Math.min(y, box.scrollHeight - box.clientHeight)); let at = box.scrollTop, then = performance.now(); const f = (t) => { const dt = Math.min(34, t - then); then = t; at = y + (at - y) * Math.exp(-dt / 130); if (Math.abs(at - y) < 0.6) { at = y; fly = 0; } else fly = requestAnimationFrame(f); box.scrollTop = at; }; fly = requestAnimationFrame(f); }
  let tick = 0;
  box.addEventListener("scroll", () => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; clearTimeout(box.t); box.t = setTimeout(tell, 90); }); }, { passive: true });
  /* fingers: the screen scrolls by itself, so only taps and holds are looked for */
  let down = null, hold = 0, held = 0;
  const find = (x, y) => { for (const o of list) { const r = o.box.getBoundingClientRect(); if (y >= r.top && y < r.bottom) return o.ar.at(x, y); } return null; };
  box.addEventListener("pointerdown", (e) => {
    touched = performance.now(); stop(); clearTimeout(hold); down = { x: e.clientX, y: e.clientY }; held = 0; if (e.button || e.target.closest("button,.tr")) return;
    hold = setTimeout(() => { const w = down && find(down.x, down.y); if (w) { held = performance.now(); on.hold(w.p, w.w, { X: down.x, Y: down.y }); } }, 430);
  });
  box.addEventListener("pointermove", (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) { clearTimeout(hold); down = null; } });
  for (const t of ["pointerup", "pointercancel", "scroll"]) box.addEventListener(t, () => { clearTimeout(hold); if (t !== "scroll") down = null; });
  box.addEventListener("wheel", () => { touched = performance.now(); stop(); }, { passive: true }); box.addEventListener("contextmenu", (e) => { if (!e.target.closest(".tr")) e.preventDefault(); });
  box.addEventListener("click", (e) => { if (e.target.closest("button") || held || String(getSelection())) return; const w = find(e.clientX, e.clientY); if (!w || !on.tap(w.p, w.w)) on.blank(); });
  /** Keeps the word being said on the screen, unless the reader has scrolled elsewhere. */
  function follow() {
    const h = on.hl(); if (!h || !now || h.kind === "pick") { was = null; return; } const k = `${h.s}:${h.a}:${h.w}`; if (k === was?.k) return;
    const seen = !was || was.in; if (h.s !== now.s) { if (seen && performance.now() - touched > 1500) show(h.s, h.a); return; } const o = list[h.a - 1]; if (!o) return;
    const spot = () => { const r = h.w == null ? { y: 0, h: 60 } : o.ar.rowOf(h.w); return { y: o.box.offsetTop + o.el.offsetTop + r.y - box.scrollTop, h: r.h }; }, { y, h: tall } = spot(), T0 = edge(), room = box.clientHeight - T0 - (parseFloat(getComputedStyle(box).paddingBottom) || 0), inside = y + tall > T0 && y < T0 + room;
    if ((seen || inside) && !down && performance.now() - touched > 1500 && (y < T0 + 4 || y > T0 + room * 0.6)) { slide(box.scrollTop + y - T0 - room * 0.14); was = { k, in: true }; } else was = { k, in: inside };
  }
  const visible = () => list.filter((o) => o.ar.parts.some((p) => p.on));
  return {
    el: box, show, follow, tops, get at() { return cur; }, get pages() { return now?.pages || []; }, get ready() { return !!now; },
    /** Draws what has changed. */
    refresh(force) { for (const o of visible()) o.ar.refresh(force); if (force) now?.still?.forEach((a) => a.refresh(true)); },
    marks() { list.forEach((o) => o.mark()); },
    /** The size of the letters: the ayahs on the screen at once, the rest when the finger rests. */
    resize() {
      if (!now) return; if (size() !== width) return void this.rebuild(); const h = top(); const f = h && list[h.a - 1].el.offsetHeight, near = list.filter((o) => Math.abs(o.a - (h?.a || 1)) < 4); width = size(); box.style.setProperty("--tr", Math.round(Math.max(16, Math.min(25, 13.5 + em() * 0.13)) * 2) / 2 + "px"); near.forEach(set);
      const put = () => back(h && { a: h.a, by: h.by <= 0 ? h.by : (h.by / f) * list[h.a - 1].el.offsetHeight }); put(); clearTimeout(box.r); box.r = setTimeout(() => { list.filter((o) => !near.includes(o)).forEach(set); put(); }, 180);
    },
    /** Everything again, in the same place: after another mushaf, translation or width. */
    async rebuild() { if (!cur) return; const h = top() || { a: cur.a, by: 0 }, s = cur.s; if (!(await load(s).catch(() => false))) return; build(); back(h); },
    hidden(v) { box.hidden = v; if (v) { stop(); ++turn; } },
  };
}
