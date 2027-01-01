// Follows someone who reads aloud: which word are they on? It only looks for the place and judges nothing.
// They may start anywhere on the page, go back, or skip ahead: the last sounds are looked for in the pages loaded so far, close by first.
import { BASMALAH, fold, gap, sub, weight } from "./compare.js";
import { Passage } from "./passage.js";

const NEAR = 18, CLOSE = 0.36; // sounds, and how far off they may be, as a share
const TAILS = [[44, 0.32], [28, 0.26], [16, 0.18]]; // the same for searching everywhere, longest first: the fewer sounds, the closer they have to be
const BACK = 10, ON = 14, KEEP = 300; // words around the place, and words back that are still searched

export class Follow extends Passage {
  /** until: the last ayah to recite, when it's an answer. Then it starts at the first word and nothing after that ayah counts. */
  constructor(layout, forms, start, until) { super(layout, forms, start); this.began = !until; this.until = until; this.end = Infinity; this.text = []; this.of = []; this.seen = new Set(); this.heard = 0; this.part = 0; this.ended = false; }
  add(page) {
    const n = this.words.length; super.add(page);
    if (this.until) { const i = this.words.findLastIndex((w) => w.s === this.until[0] && w.a === this.until[1]); if (i >= 0) this.end = i; }
    for (const w of this.words.slice(n)) for (const c of fold(w.optional ? BASMALAH : w.forms[0] ?? "")) { this.text.push(c); this.of.push(w.i); }
  }
  get mistakes() { return []; }
  judged(i) { return this.seen.has(i) ? { said: true } : null; }
  /** The next n words to say: what someone who's stuck needs to hear. page: where they are, if nothing has been said yet. */
  next(n, page) {
    if (this.at < 0 && this.recent?.length > 3) { // too little to be sure of the place, but someone's waiting: the closest match will do
      const m = this.find([...fold(this.recent.slice(-NEAR).map((s) => s.p).join(""))], 0, Infinity); if (m && m.off < 0.3) { this.at = m.z; this.ended = m.whole; this.part = m.part; for (let i = m.a; i <= m.z; i++) this.seen.add(i); }
    }
    let i = this.at < 0 ? (this.until ? 0 : Math.max(0, this.words.findIndex((w) => w.page === page))) : this.at + (this.ended || this.part >= 0.6 ? 1 : 0); const out = [];
    for (; i < this.words.length && out.length < n; i++) if (!this.words[i].optional) out.push(this.words[i]); return out;
  }
  /** Everything up to the last word of an answer has been said. */
  get done() { return this.at >= this.end && (this.ended || this.part >= 0.6); }
  /** These words were just played. They count as said once the reader is past them, repeated or not. */
  gave(words) { this.given = [words[0].i, words.at(-1).i]; if (this.at < 0) this.at = words[0].i - 1; if (words[0].i > this.at) this.ended = true; }
  /** counts: whether a sound belongs to the recitation. */
  check(listener, _, __, counts) {
    if (listener.sounds.length === this.heard) return; this.heard = listener.sounds.length; const S = counts ? listener.sounds.slice(-150).filter(counts) : listener.sounds; this.recent = S;
    const tail = (n) => [...fold(S.slice(-n).map((s) => s.p).join(""))]; let m = null;
    if (this.at >= 0 || this.given || this.until) { if (S.length < (this.at >= 0 || this.given ? 4 : Math.min(6, this.of.findLastIndex((w) => w <= this.end) + 1))) return; m = this.find(tail(NEAR), this.at - BACK, this.at + ON, this.at + 1); if (m && m.off > CLOSE) m = null; }
    if (!m && S.length >= TAILS.at(-1)[0]) for (const [n, far] of TAILS) {
      if (S.length < n) continue; const x = this.find(tail(n), this.at - KEEP, Infinity); if (!x || x.off > far) continue;
      const y = this.find(tail(n), this.at - KEEP, Infinity, null, x); // the same words elsewhere on the page: wait until they part
      if (y && y.off < x.off + 0.1 && S.length < 60) break;
      const sure = this.at < 0 || (this.maybe != null && Math.abs(x.z - this.maybe) < 8); this.maybe = x.z; if (sure) m = x; break; // one that's far from the place has to be heard twice
    }
    if (!m) return; this.maybe = null;
    this.at = m.z; this.ended = m.whole; this.part = m.part; for (let i = m.a; i <= m.z; i++) this.seen.add(i);
    if (this.given && m.z > this.given[1]) { if (m.z <= this.given[1] + ON) for (let i = this.given[0]; i <= this.given[1]; i++) this.seen.add(i); this.given = null; }
  }
  /** Where H fits best between words a and z. near: the word expected. not: a place to leave out. */
  find(H, a, z, near = null, not = null) {
    z = Math.min(z, this.end);
    const lo = this.of.findIndex((w) => w >= a), cost0 = weight(H); if (lo < 0 || !H.length) return null;
    let prev = new Float64Array(H.length + 1), from = new Int32Array(H.length + 1).fill(lo), best = null;
    for (let h = 1; h <= H.length; h++) prev[h] = prev[h - 1] + gap(H[h - 1]);
    for (let t = lo; t < this.text.length && this.of[t] <= z; t++) {
      const c = this.text[t], row = new Float64Array(H.length + 1), f = new Int32Array(H.length + 1); f[0] = t + 1; // may begin anywhere
      for (let h = 1; h <= H.length; h++) {
        const x = prev[h - 1] + sub(c, H[h - 1]), y = prev[h] + gap(c), v = row[h - 1] + gap(H[h - 1]);
        if (x <= y && x <= v) [row[h], f[h]] = [x, from[h - 1]]; else if (y <= v) [row[h], f[h]] = [y, from[h]]; else [row[h], f[h]] = [v, f[h - 1]];
      }
      prev = row; from = f; const w = this.of[t]; if (not && Math.abs(w - not.z) < 4) continue;
      const k = row[H.length] + (near == null ? 0 : 0.12 * Math.abs(w - near));
      if (!best || k < best.k) best = { k, t, off: row[H.length] / cost0, a: this.of[Math.min(f[H.length], t)] };
    }
    if (!best) return null;
    let z1 = this.of[best.t], in1 = 0; for (let t = best.t; t >= 0 && this.of[t] === z1; t--) in1++; // sounds of the last word heard
    let size = in1; for (let t = best.t + 1; this.of[t] === z1; t++) size++;
    if (in1 < 2 && size > 2 && z1 > best.a) { z1--; size = in1 = 1; }
    return { ...best, z: z1, whole: in1 >= size - 1, part: in1 / size };
  }
}
