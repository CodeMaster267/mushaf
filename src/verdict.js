/**
 * Decides which words of a passage were recited wrongly.
 *
 * The voice model mishears now and then, so nothing is marked just because of what it wrote down. Every word is a
 * question instead: over the sound of this word, how much better does a version with one thing changed fit than the
 * right word? The recitation is heard twice, once as it is and once slowed down a little, and a mistake counts only when
 * both hearings say so.
 */
import { compare, fold, weight, within } from "./compare.js";
import { Fit } from "./fit.js";

const SHORT = "aiu";
const VOWELS = "aiuāīū";
const isVowel = (c) => c !== undefined && VOWELS.includes(c);
const LETTERS = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي";
const pairs = (groups) => new Set(groups.flatMap((g) => [...g].flatMap((a) => [...g].filter((b) => b !== a).map((b) => a + b))));
/** Letters that differ only by how they are made. Mixing them up is a matter of tajweed, so it is never asked about. */
const ALIKE = pairs(["قك", "صس", "ضد", "طت", "حه", "عء", "ذز", "ثس", "ظذ", "خح", "ظض", "شس", "غخ"]);
/** Letters that are easily misheard for one another. */
const CLOSE = pairs(["ثتفس", "ذزدظنل", "خقغحه", "صضسزظ", "دتط", "فب", "من", "ءوه"]);
/** Beginnings of a verb that change who does it: naʿbudu, yaʿbudu, taʿbudu, aʿbudu. */
const PERSON = "ءنيت";
/** The same letter in another colouring counts as that letter. */
const PLAIN = { ɫ: "ل", ʀ: "ر", ŋ: "ن", ɱ: "م", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د" };

/**
 * How much better another version must fit, in the less sure of the two hearings, before a word is marked.
 * Found on recordings of people reciting from memory with mistakes put in; see README.
 */
export const LIMITS = { end: 3, in: 3, letter: 4, person: 3, close: 8, dropped: 4, prefix: 4, mute: Infinity, insert: Infinity, other: 6, accepted: Infinity, missed: 0, extra: 0 };

/** Every version of a word with one thing changed: { kind, at, now, ask, text }. first: the first word of the passage. */
function changes(form, first) {
  const out = [];
  const n = form.length;
  for (let at = 0; at < n; at++) {
    const c = form[at];
    const next = form[at + 1];
    const put = (x) => form.slice(0, at) + x + form.slice(at + 1);
    if (isVowel(c)) {
      if (!SHORT.includes(c)) continue;
      for (const now of SHORT) if (now !== c) out.push({ kind: at === n - 1 ? "end" : "in", at, now, ask: "put", text: put(now) });
      if (at > 0 && at < n - 1 && !isVowel(form[at - 1]) && !isVowel(next)) out.push({ kind: "mute", at, now: "", ask: "drop", text: put("") });
      continue;
    }
    const plain = PLAIN[c] ?? c;
    for (const now of LETTERS) {
      if (now === plain || ALIKE.has(plain + now)) continue;
      const kind = at === 0 && PERSON.includes(plain) && PERSON.includes(now) ? "person" : CLOSE.has(plain + now) ? "close" : "letter";
      out.push({ kind, at, now, ask: "put", text: put(now) });
    }
    if (n > 2 && !(first && at === 0)) out.push({ kind: "dropped", at, now: "", ask: "drop", text: put("") });
    if (next !== undefined && !isVowel(next)) for (const now of SHORT) out.push({ kind: "insert", at, now, ask: "add", text: form.slice(0, at + 1) + now + form.slice(at + 1) });
  }
  // "Wa" and "fa" are easily added or left out.
  if (/^[وف]a/.test(form) && n > 4) {
    if (!first) out.push({ kind: "dropped", at: 0, now: "", ask: "all", text: form.slice(2) });
  } else for (const now of ["وa", "فa"]) out.push({ kind: "prefix", at: 0, now, ask: "all", text: now + form });
  return out;
}

const known = new WeakMap();
/** The changes to ask about for every legal pronunciation of a word, worked out once. */
function changesOf(word, first) {
  if (!known.has(word)) {
    const legal = new Set(word.forms);
    known.set(word, word.forms.slice(0, 3).map((f) => changes(f, first).filter((c) => !legal.has(c.text))));
  }
  return known.get(word);
}

/** Which heard sound stands for each sound of the expected word: an index into heard, or -1. */
function align(form, heard) {
  const n = form.length;
  const m = heard.length;
  const D = Array.from({ length: n + 1 }, (_, i) => new Float64Array(m + 1).fill(i));
  const cost = (a, b) => (a === b ? 0 : isVowel(a) === isVowel(b) ? 0.6 : 1.6);
  for (let j = 1; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + cost(form[i - 1], heard[j - 1]), D[i - 1][j] + 1, D[i][j - 1] + 1);
  const out = new Array(n).fill(-1);
  for (let i = n, j = m; i > 0; ) {
    if (j > 0 && Math.abs(D[i][j] - D[i - 1][j - 1] - cost(form[i - 1], heard[j - 1])) < 1e-9) out[--i] = --j;
    else if (Math.abs(D[i][j] - D[i - 1][j] - 1) < 1e-9) i--;
    else j--;
  }
  return out;
}

const FLOOR = 1e-6;
const clip = (x) => Math.max(-30, Math.min(60, x));

/** One hearing of a recitation: the sounds the voice model heard, and how likely every other sound was at each moment. */
export class Hearing {
  /** tokens: the sounds the voice model knows, in order. slowed: how many times slower than recited it was heard. */
  constructor(tokens, slowed = 1) {
    this.slowed = slowed;
    this.id = new Map([...tokens].map((t, i) => [t, i + 1]));
    this.sounds = []; // { p, start, end }, in steps of 40 ms
    this.rows = []; // for every 40 ms the chance of each sound (0: none)
    this.asked = new Map();
  }

  /** Takes the next piece of evidence from the voice model. */
  take({ phonemes, posteriors: p }) {
    for (const s of phonemes) if (s.p !== "§") this.sounds.push(s);
    const size = this.id.size + 1;
    for (let t = 0; p && t < p.nFrames; t++) {
      const row = new Float64Array(size);
      let listed = 0;
      let others = size;
      for (let k = t * p.k; k < (t + 1) * p.k; k++) {
        if (!row[p.ids[k]]) others--;
        row[p.ids[k]] += p.probs[k];
        listed += p.probs[k];
      }
      // What the listed sounds leave over belongs to the rest.
      const rest = others ? Math.max(0, 1 - listed) / others : 0;
      const all = listed + rest * others;
      for (let i = 0; i < size; i++) row[i] = Math.max(FLOOR, (row[i] || rest) / all);
      this.rows.push(row);
    }
  }

  get heard() {
    return this.sounds.map((s) => s.p).join("");
  }

  ids(text) {
    return [...text].map((c) => this.id.get(c));
  }

  /** The stretch around sounds [from, to): its moments, and the two sounds heard before and after. */
  around(from, to) {
    const S = this.sounds;
    const a = Math.max(0, from - 2);
    const b = Math.min(S.length, to + 2);
    if (b <= a) return null;
    return {
      rows: this.rows.slice(Math.max(0, S[a].start - 1), S[b - 1].end + 2),
      before: S.slice(a, from).map((s) => this.id.get(s.p)),
      after: S.slice(to, b).map((s) => this.id.get(s.p)),
    };
  }

  /** How well each version of a word fits what was heard as sounds [from, to), next to the right word. > 0: better. */
  ask(word, lists, from, to) {
    const memo = `${from} ${to} ${Math.min(this.sounds.length, to + 2)}`;
    const old = this.asked.get(word);
    if (old?.memo === memo) return old;
    const x = this.around(from, to);
    if (!x) return null;
    const fits = new Map();
    const fit = (text) => {
      if (!fits.has(text)) fits.set(text, new Fit(x.rows, [...x.before, ...this.ids(text), ...x.after]));
      return fits.get(text);
    };
    const forms = word.forms.map(fit);
    const right = Math.max(...forms.map((f) => f.log));
    const off = x.before.length;
    const scores = lists.map((list, k) =>
      Float64Array.from(list, ({ at, now, ask, text }) => {
        const f = forms[k];
        const i = off + at;
        const log = ask === "put" ? f.put(i, this.id.get(now)) : ask === "drop" ? f.drop(i) : ask === "add" ? f.add(i + 1, this.id.get(now)) : fit(text).log;
        return clip(log - right);
      }),
    );
    const answer = { memo, scores, text: (t) => clip(fit(t).log - right) };
    this.asked.set(word, answer);
    return answer;
  }

  /** How much better the sounds between [from, to) fit with an extra in them than without. */
  extra(text, from, to) {
    const x = this.around(from, to);
    if (!x) return 0;
    const log = (t) => new Fit(x.rows, [...x.before, ...this.ids(t), ...x.after]).log;
    return clip(log(text) - log(""));
  }

  /** Whether the reader went straight on after sound `to`. Before a pause the last vowel of a word is rightly dropped. */
  runsOn(to) {
    const S = this.sounds;
    return to > 0 && to < S.length && ((S[to].start - S[to - 1].end) * 40) / this.slowed < 400;
  }
}

/**
 * Everything there is to know about word i: for every kind of change the version that fits best in the less sure hearing.
 * seen: the word in the comparison of each hearing.
 */
export function weigh(words, i, hearings, seen) {
  const { forms } = words[i];
  const lists = changesOf(words[i], i === 0);
  const asked = hearings.map((h, k) => h.ask(words[i], lists, seen[k].from, seen[k].to));
  const best = {};
  if (asked.some((a) => !a)) return best;
  const keep = (kind, score, more) => {
    if (!(best[kind]?.score >= score)) best[kind] = { kind, score, ...more };
  };
  const least = (f) => asked.reduce((n, a) => Math.min(n, f(a)), Infinity);
  const runsOn = hearings.some((h, k) => h.runsOn(seen[k].to));
  const form = (!runsOn && forms.find((f) => fold(f) === seen[0].heard)) || forms[0];
  const heard = hearings.map((h, k) => h.sounds.slice(seen[k].from, seen[k].to).map((s) => s.p));
  lists.forEach((list, k) => {
    list.forEach((c, j) => {
      if ((c.kind === "end" || c.kind === "in") && forms[k] !== form) return;
      const score = least((a) => a.scores[k][j]);
      if (!(best[c.kind]?.score >= score)) keep(c.kind, score, { ...c, form: forms[k] });
    });
  });
  // A vowel that no hearing heard at all is a vowel left out, not another one.
  const where = heard.map((h) => align(form, h));
  for (const kind of ["end", "in"]) {
    const b = best[kind];
    if (b && (kind === "in" || !runsOn) && heard.every((h, k) => !isVowel(h[where[k][b.at]]))) delete best[kind];
  }
  const other = seen.some((w) => w.state === "wrong") ? "other" : "accepted";
  for (const h of new Set(heard.map((h) => h.join("")))) if (h && !forms.some((f) => fold(f) === fold(h))) keep(other, least((a) => a.text(h)), { text: h });
  if (seen.some((w) => w.state === "missed")) keep("missed", least((a) => a.text("")));
  return best;
}

/** An extra closer than this to the text around it is a word begun too early, or part of one said again. */
const PART = 0.3;

/** What a reader put between two words, from every hearing: { after, heard, score }. */
export function weighExtras(words, hearings, results) {
  const out = new Map();
  for (const r of results)
    for (const e of r.extras) {
      if (e.before) continue; // mostly a breath or a click at the very start, heard as "wa"
      const i = words.findIndex((w) => w.key === e.after);
      const text = fold(words.slice(Math.max(0, i - 2), i + 4).map((w) => w.forms[0]).join(""));
      if (e.heard.length > 2 && within(fold(e.heard), text) <= PART) continue;
      if (results.some((c) => !c.words[i])) continue;
      const score = Math.min(...hearings.map((h, k) => h.extra(e.heard, results[k].words[i].to, results[k].words[i + 1]?.from ?? h.sounds.length)));
      if (!(out.get(e.after)?.score >= score)) out.set(e.after, { after: e.after, heard: e.heard, score });
    }
  return [...out.values()];
}

/** What a mark says about a word: the wrong word altogether, or the one sound that changed. */
function slipOf({ kind, at, now, form }) {
  if (kind === "end" || kind === "in") return { kind: "vowel", expected: form[at], heard: now, last: kind === "end" };
  if (kind === "mute") return { kind: "vowel", expected: form[at], heard: "", last: false };
  if (kind === "insert") return { kind: "insert", heard: now, after: PLAIN[form[at]] ?? form[at] };
  if (kind === "prefix") return { kind: "prefix", heard: now };
  return { kind: "letter", expected: PLAIN[form[at]] ?? form[at], heard: now };
}

/**
 * words: [{ key, forms: [legal pronunciations] }] in reading order. hearings: one or more, of the same recitation.
 * done: the reader has stopped. Returns what `compare` returns, with the marks every hearing agrees on.
 */
export function verdict(words, hearings, { done = false, limits = LIMITS } = {}) {
  const results = hearings.map((h) => compare(words, h.heard, { done }));
  const [first] = results;
  const out = first.words.map((w, i) => {
    const seen = results.map((r) => r.words[i]);
    const settled = seen.every((x) => x?.settled);
    if (!settled) return { key: w.key, state: w.state, settled, heard: w.heard };
    const best = weigh(words, i, hearings, seen);
    const marks = Object.values(best).filter((b) => b.score > limits[b.kind]).sort((x, y) => y.score - x.score);
    const whole = marks.find((b) => b.kind === "missed" || b.kind === "other");
    const small = marks.find((b) => !["missed", "other", "accepted"].includes(b.kind));
    if (!marks.length) return { key: w.key, state: "said", settled, heard: w.heard };
    if (whole?.kind === "missed") return { key: w.key, state: "missed", settled, heard: "" };
    if (!small || whole?.score > small.score + 3) return { key: w.key, state: "wrong", settled, heard: (whole ?? marks[0]).text };
    return { key: w.key, state: "said", settled, heard: w.heard, slip: slipOf(small) };
  });
  const settled = new Set(out.filter((w) => w.settled).map((w) => w.key));
  return { words: out, extras: weighExtras(words, hearings, results).filter((e) => settled.has(e.after) && e.score > limits.extra) };
}
