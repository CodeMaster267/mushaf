// The words the reader should say, page after page, and what became of each. Knows nothing about the screen or the microphone.
import { BASMALAH, REFUGE, compare, distance, weight } from "./compare.js";
import { markSlips } from "./vowels.js";

/** The listener numbers an ayah's words from 1. IndoPak writes two ayahs with other word breaks. */
export function heardAs(layout, s, a, w) {
  if (layout === "indopak" && s === 37 && a === 130 && w === 2) return [3, 4];
  if (layout === "indopak" && s === 72 && a === 16) return [w < 2 ? 1 : w];
  return [w + 1];
}
const OPENING = [BASMALAH, REFUGE]; // not a mistake between surahs
const AHEAD = 60, KEEP = 30; // words to look ahead for, and words back that can still change

export class Passage {
  /** forms: word key -> its legal pronunciations */
  constructor(layout, forms, [s, a]) {
    Object.assign(this, { layout, forms, start: [s, a], words: [], cells: new Map(), final: [], now: [], base: 0, cut: 0, at: -1, began: false });
  }
  /** Adds the next page. */
  add(page) {
    this.lastPage = page.n;
    for (const w of page.words) {
      if (w.a <= 0 || w.w < 0) continue;
      if (!this.began) { if (w.s !== this.start[0] || w.a !== this.start[1] || w.w !== 0) continue; this.began = true; }
      for (const n of heardAs(this.layout, w.s, w.a, w.w)) {
        const key = `${w.s}:${w.a}:${n}`;
        let e = this.words.at(-1);
        if (w.a === 1 && n === 1 && w.s !== 1 && w.s !== 9 && this.words.length && e.key !== key) this.words.push({ i: this.words.length, key: `${w.s}:0:1`, s: w.s, a: 1, w: 0, page: page.n, forms: [BASMALAH], optional: true });
        if (e?.key !== key) this.words.push((e = { i: this.words.length, key, s: w.s, a: w.a, w: w.w, page: page.n, forms: this.forms(key) }));
        this.cells.set(`${page.n}:${w.i}`, e);
      }
    }
  }
  get wantsMore() { return this.words.length < Math.max(this.at, 0) + AHEAD + 40; }
  cell(page, i) { return this.cells.get(`${page}:${i}`); }

  /** Judges everything heard so far. listener: see vowels.js; noted: word key -> slip Tilawa noticed. */
  check(listener, noted, done) {
    const { base, cut } = this, words = this.words.slice(base, Math.max(base, this.at) + AHEAD);
    if (!words.length) return;
    const r = compare(words, listener.heard.slice(cut), { done });
    for (const w of r.words) { w.from += cut; w.to += cut; }
    markSlips(r, words, listener, noted);
    const before = this.now; this.now = r.words.map((w, i) => {
      const extra = r.extras.find((e) => e.after === w.key && !OPENING.some((o) => distance(o, e.heard) / weight(o) < 0.45));
      let kind = null;
      if (w.settled && !words[i].optional) kind = w.state !== "said" ? w.state : w.slip ? "maybe" : extra ? "added" : null;
      const same = before[i + base - (this.nowBase ?? base)];
      const id = kind && `${kind}${w.slip?.heard ?? ""}`;
      return { word: words[i], said: w.state === "said", settled: w.settled, kind, heard: kind === "added" ? extra.heard : w.heard, before: kind === "added" && extra.before, slip: w.slip, id, sure: done || (!!kind && same?.id === id), from: w.from, to: w.to };
    });
    this.nowBase = base;
    const said = this.now.findLastIndex((x) => x.said); this.at = said < 0 ? this.at : base + said;
    // What was said a while ago stays as it is, so a long recitation is as quick to judge as a short one.
    if (done || this.at - base < KEEP * 2) return;
    for (let i = this.at - KEEP; i > base; i--) {
      const x = this.now[i - base], y = this.now[i - base - 1]; if (!x.said || !y.said || x.kind || y.kind || x.word.optional || y.word.optional) continue;
      this.final.push(...this.now.slice(0, i - base).map((z) => ({ ...z, sure: true }))); this.now = this.now.slice(i - base); this.cut = x.from; this.base = this.nowBase = i; break;
    }
  }
  /** A second, slower listening to these words: only what it marks too stays marked. */
  agree(words, listener, noted) {
    const r = compare(words, listener.heard, { done: true }); markSlips(r, words, listener, noted); const at = new Map(r.words.map((w, i) => [w.key, i]));
    for (const x of this.all) {
      const i = at.get(x.word.key), w = r.words[i]; if (!x.kind || !w) continue;
      const near = x.kind === "added" ? [w, r.words[i - 1], r.words[i + 1]] : [w], extra = r.extras.find((e) => near.some((n) => n?.key === e.after) && !OPENING.some((o) => distance(o, e.heard) / weight(o) < 0.45));
      const kind = w.state !== "said" ? w.state : w.slip ? "maybe" : extra ? "added" : null;
      Object.assign(x, { kind, said: w.state === "said", slip: w.slip, heard: kind === "added" ? extra.heard : w.heard, before: kind === "added" && extra.before });
    }
  }
  judged(i) { return i < this.base ? this.final[i] : this.now[i - this.base]; }
  get all() { return [...this.final, ...this.now].filter((x) => !x.word.optional); }
  /** Marks steady enough to show: a guess that changes from one moment to the next stays off the page. */
  get mistakes() { return this.all.filter((x) => x.kind && x.sure); }
}

/** Heard sounds as Arabic letters and vowel marks. */
const SHOW = { a: "\u064e", i: "\u0650", u: "\u064f", ā: "\u064eا", ī: "\u0650ي", ū: "\u064fو" };
const readable = (p) => [...p].map((c, i) => (i === 0 && "aiu".includes(c) ? "ـ" : "") + (SHOW[c] ?? c)).join("");
const VOWEL = { a: "fatha", i: "kasra", u: "damma" };
export function describe({ kind, slip, before, heard }) {
  const as = heard ? readable(heard) : "";
  if (kind === "missed") return { title: "Missed word" };
  if (kind === "wrong") return { title: "Wrong word", heard: as };
  if (kind === "added") return { title: before ? "Extra word before this" : "Extra words after this", heard: as };
  if (slip.unsure || (slip.kind === "letter" && slip.expected === undefined)) return { title: `May be a wrong ${slip.kind === "vowel" ? "harakah" : "letter"}`, why: slip.heard ? `Something like ${readable(slip.heard)} was added.` : "It sounded different." };
  if (slip.kind === "letter") return { title: "May be a wrong letter", why: slip.heard ? `Should be ${slip.expected}, sounded like ${slip.heard}.` : `${slip.expected} wasn't heard.` };
  return { title: "May be a wrong harakah", why: `${slip.last ? "The ending" : "It"} should be ${VOWEL[slip.expected]}, ${slip.heard ? `sounded like ${VOWEL[slip.heard]}` : "but it wasn't heard"}.` };
}
