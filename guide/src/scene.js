// A piece of a real mushaf page that can be touched. Drawing is the app's own.
import * as B from "../../app/src/book.js";
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const live = new Set(); // every scene on the page, so a change of theme redraws them all
const seen = new IntersectionObserver((es) => es.forEach((e) => { const s = e.target.scene; s.near = e.isIntersecting; if (s.near) { s.wake(); if (e.intersectionRatio > 0.3 || e.intersectionRect.height > innerHeight * 0.4) s.write(); } }), { rootMargin: "60px 0px", threshold: [0, 0.31, 0.6] });

/** opts: span [surah, first ayah, last ayah] (first ayah 0 takes in the surah's heading) and max lines, layout, pitch (line height in ems), write (words appear in reading order when first seen) */
export class Scene {
  constructor(host, opts = {}) {
    Object.assign(this, { host, layout: "indopak", max: 15, pitch: 2, write: () => {}, tajweed: true, target: new Map(), at: new Map(), hl: null, flash: null, marked: new Set(), near: false });
    const { write, ...rest } = opts; Object.assign(this, rest); this.intro = write !== false && !calm.matches;
    this.write = () => { if (this.written || !this.page) return; this.written = true; if (this.intro) { this.t0 = performance.now(); this.wake(); } };
    this.c = document.createElement("canvas"); this.c.className = "scene"; this.c.setAttribute("role", "img"); host.append(this.c);
    this.c.scene = this; live.add(this); seen.observe(this.c);
    new ResizeObserver(() => this.size()).observe(host);
    this.ready = this.load();
  }
  async load() {
    const [su, a, z] = this.span, p = await B.loadPage((this.n = B.pageOf(su, a || 1, this.layout)), this.layout), rows = p.words.filter((w) => w.s === su && w.a >= (a ? a : -1) && w.a <= z).map((w) => w.line);
    this.from = Math.min(...rows); this.to = Math.min(Math.max(...rows) + 1, this.from + this.max); // found by ayah, so a change of page layout in the app carries through
    this.full = p; this.page = this.crop(p); this.c.setAttribute("aria-label", `Part of page ${this.n}, ${B.surah(p.first.s).name}`);
    this.size(true); if (this.near) this.write();
    return this;
  }
  crop(p) { const words = p.words.filter((w) => w.line >= this.from && w.line < this.to).map((w) => ({ ...w, line: w.line - this.from })); return { ...p, words, lines: p.lines.slice(this.from, this.to), first: words.find((w) => w.a > 0) }; }
  async show(opts = {}) { Object.assign(this, opts); this.target.clear(); this.at.clear(); this.flash = this.hl = null; await this.load(); }
  size(force) {
    const W = this.host.clientWidth; if (!W || !this.page || (!force && W === this.W)) return;
    this.W = W; const em = B.geometry(this.page, { W: W + 26, H: 1000, sat: 0, sab: 0 }).em, pitch = em * this.pitch, rows = this.page.lines.length;
    this.H = Math.round(pitch * rows + 12); this.dpr = Math.min(3, Math.max(2, devicePixelRatio || 1));
    this.g = { W, H: this.H, fx: -5, y0: -60, y1: this.H + 60, em, k: em / 1000, pitch, top: 6, cx: W / 2 }; // the page's own border is off the edge
    this.c.width = Math.round(W * this.dpr); this.c.height = Math.round(this.H * this.dpr); this.c.style.cssText = `width:${W}px;height:${this.H}px`; this.paint();
  }
  words() { return this.page ? this.page.words.filter((w) => w.a > 0 && w.w >= 0) : []; }
  wordAt(e) { const r = this.c.getBoundingClientRect(); return this.page && B.wordAt(this.page, this.g, ((e.clientX - r.left) * this.W) / r.width, ((e.clientY - r.top) * this.H) / r.height); }
  /** hide(word) -> true to hide. Words fade towards it. */
  hide(f, now) { for (const w of this.words()) { const v = f(w) ? 1 : 0; this.target.set(w.i, v); if (now || calm.matches) this.at.set(w.i, v); } this.wake(); }
  isHidden(w) { return this.target.get(w.i) === 1; }
  reveal(w) { this.target.set(w.i, 0); this.wake(); }
  wake() { if (!this.raf && this.page) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.tick(t)); } }
  tick(t) {
    this.raf = 0; const dt = Math.min(50, t - this.last); this.last = t; let moving = false;
    for (const [i, v] of this.target) { const a = this.at.get(i) ?? 0; if (a === v) continue; const n = a + (v - a) * (1 - Math.exp(-dt / 70)); this.at.set(i, Math.abs(v - n) < 0.02 ? v : n); moving = true; }
    if (this.t0) { if (t - this.t0 > this.page.words.length * 11 + 400) { this.t0 = 0; this.onWritten?.(); } moving = true; }
    this.paint(t); if (moving && this.near) { this.raf = requestAnimationFrame((x) => this.tick(x)); }
  }
  paint(t = performance.now()) {
    if (!this.page || !this.g) return;
    const waiting = this.intro && !this.written, t0 = this.t0;
    B.drawPage(this.c.getContext("2d"), this.page, this.g, { theme: B.theme(), tajweed: this.tajweed, hl: this.hl, flash: this.flash, marked: this.marked, alike: this.alike, mistake: this.mistakes && ((w) => this.mistakes.get(w.i)),
      hidden: (w) => { const a = this.at.get(w.i) ?? 0; if (waiting) return 1; if (!t0) return a; return Math.max(a, 1 - Math.max(0, Math.min(1, (t - t0 - (w.i - this.page.words[0].i) * 11) / 380))); } }, { S: this.dpr, tx: 0, ty: 0 });
  }
  /** tap(word), hold(word, event). A moving finger scrolls the guide instead. */
  touch({ tap, hold }) {
    let p = null, timer; const stop = () => { clearTimeout(timer); p = null; this.c.classList.remove("held"); };
    this.c.addEventListener("pointerdown", (e) => { p = [e.clientX, e.clientY]; if (hold) timer = setTimeout(() => { if (!p) return; const w = this.wordAt(e); stop(); if (w) hold(w, e); }, 420); });
    this.c.addEventListener("pointermove", (e) => { if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 9) stop(); });
    this.c.addEventListener("pointerup", (e) => { const was = p; stop(); if (was && tap) { const w = this.wordAt(e); if (w) tap(w); } });
    this.c.addEventListener("pointercancel", stop);
    this.c.addEventListener("contextmenu", (e) => e.preventDefault());
  }
}
export const redrawAll = () => live.forEach((s) => s.paint());

/** Random words to hide, in one fixed order, so moving the slider only adds or removes. */
export class Gaps {
  constructor(scene, { pct = 0, keep = 0, tail = 0 } = {}) { Object.assign(this, { scene, pct, keep, tail }); this.fresh(); }
  fresh() { this.order = this.scene.words().map((w) => [Math.random(), w]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); this.shown = new Set(); }
  apply(now) { const ends = new Map(); for (const w of this.scene.full?.words || []) ends.set(w.a, Math.max(w.w, ends.get(w.a) ?? 0)); const can = this.order.filter((w) => w.w >= this.keep && w.w <= ends.get(w.a) - this.tail); // tail: how many of an ayah's last words always show
    this.set = new Set(can.slice(0, Math.round((can.length * this.pct) / 100)).map((w) => w.i)); this.scene.hide((w) => this.set.has(w.i) && !this.shown.has(w.i), now); this.tell?.(this.left(), this.order.length); }
  left() { return [...this.set].filter((i) => !this.shown.has(i)).length; }
  tap(w) { if (!this.set.has(w.i) || this.shown.has(w.i)) return false; this.shown.add(w.i); this.scene.reveal(w); this.tell?.(this.left(), this.order.length); return true; }
  all() { for (const i of this.set) this.shown.add(i); this.apply(); }
}

/** A whole page with its border, for the page strip and cards. */
export async function fullPage(canvas, n, W, H, layout = "indopak") {
  const p = await B.loadPage(n, layout), dpr = Math.min(3, Math.max(2, devicePixelRatio || 1));
  canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", `Page ${n}, ${B.surah(p.first.s).name}`);
  const k = Math.min(1, W / 290), paint = () => B.drawPage(canvas.getContext("2d"), p, B.geometry(p, { W: W / k, H: H / k, sat: 0, sab: 0 }), { theme: B.theme(), tajweed: true }, { S: dpr * k, tx: 0, ty: 0 }); // a small card is a shrunken page, so its labels still fit
  if (canvas.drawn) live.delete(canvas.drawn); live.add((canvas.drawn = { paint })); paint(); return p;
}
