/**
 * Decides which words of a passage were recited wrongly.
 *
 * The voice model mishears now and then, so nothing is marked just because of what it wrote down. Every word is a
 * question instead: over the sound of this word, how much better does a version with one thing changed fit than the
 * right word? The recitation is heard twice, once as it goes and once knowing what comes next, and a mistake counts only
 * when both hearings say so. How much better it has to fit depends on the kind of change, on whether the changed word is
 * one that the Quran has, on how fast and how clear the recitation is, and on whether the same slip seems to be
 * everywhere in it.
 */
import { compare, fold, within } from "./compare.js";
import { Fit } from "./fit.js";
import { paceOf } from "./pace.js";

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
/** How these letters sound when no vowel follows. */
const BOUNCED = { ق: "Q", ط: "T", ب: "B", ج: "J", د: "D" };

/**
 * How much better another version must fit, in the less sure of the two hearings, before a word is marked.
 * Found on recordings of people reciting from memory and of fast reciters, with mistakes put in; see README.
 */
export const LIMITS = { end: 1.5, in: 0.5, letter: 5, person: 1, close: 4.7, dropped: 6.5, prefix: 4.5, mute: 0.5, insert: 4, other: 15, accepted: Infinity, missed: 0, extra: 6 };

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
      // A vowel left out between two letters. Not in the first or last syllable: nobody can say a word that way.
      if (at > 1 && at < n - 2 && !isVowel(form[at - 1]) && !isVowel(next)) {
        const b = BOUNCED[form[at - 1]];
        out.push({ kind: "mute", at, now: "", ...(b ? { ask: "all", text: form.slice(0, at - 1) + b + form.slice(at + 1) } : { ask: "drop", text: put("") }) });
      }
      continue;
    }
    const plain = PLAIN[c] ?? c;
    for (const now of LETTERS) {
      if (now === plain || ALIKE.has(plain + now)) continue;
      const kind = at === 0 && PERSON.includes(plain) && PERSON.includes(now) ? "person" : CLOSE.has(plain + now) ? "close" : "letter";
      out.push({ kind, at, now, ask: "put", text: put(now) });
    }
    if (n > 2 && !(first && at === 0)) out.push({ kind: "dropped", at, now: "", ask: "drop", text: put("") });
    if (next !== undefined && !isVowel(next)) for (const now of SHORT) out.push({ kind: "insert", at, now, ask: BOUNCED[plain] ? "all" : "add", text: form.slice(0, at) + plain + now + form.slice(at + 1) });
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

/** Changes to one sound of a word. */
const ONE = ["end", "in", "letter", "person", "close", "dropped", "mute", "insert"];
/** Slips of memory mostly make another word of the Quran. One that makes no such word needs this much more evidence. */
const ODD = 2;
/** A slip that fits better than this at another word too: this voice, or this microphone, blurs the two sounds. */
const BLURRED = -3;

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

/** A change that fits worse than this, next to the right word, is out of the question. */
const FAR = -15;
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

  /** Sounds a second, as recited. 0: too few to tell. */
  get pace() {
    return this.slowed * paceOf(this.sounds.map((s) => s.start * 0.04));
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

  /** When sounds [from, to) were said, in seconds of the recitation. Nothing between them: when it should have been. */
  time(from, to) {
    const end = (s) => ((s.end + 1) * 0.04) / this.slowed;
    const start = (s) => (s.start * 0.04) / this.slowed;
    const S = this.sounds;
    if (to > from) return [start(S[from]), end(S[to - 1])];
    const last = from > 0 ? end(S[from - 1]) : 0;
    return [last, from < S.length ? start(S[from]) : last];
  }

  /** Whether the reader went straight on after sound `to`. Before a pause the last vowel of a word is rightly dropped. */
  runsOn(to) {
    const S = this.sounds;
    return to > 0 && to < S.length && ((S[to].start - S[to - 1].end) * 40) / this.slowed < 400;
  }
}

/**
 * How well every change to word i fits, next to the right word, in the hearing that is less sure of it. Only those that fit
 * at all are kept. seen: the word in the comparison of each hearing.
 */
export function weigh(words, i, hearings, seen, lexicon) {
  const { forms } = words[i];
  const lists = changesOf(words[i], i === 0);
  const asked = hearings.map((h, k) => h.ask(words[i], lists, seen[k].from, seen[k].to));
  const out = [];
  if (asked.some((a) => !a)) return out;
  const least = (f) => asked.reduce((n, a) => Math.min(n, f(a)), Infinity);
  const runsOn = hearings.some((h, k) => h.runsOn(seen[k].to));
  const form = (!runsOn && forms.find((f) => fold(f) === seen[0].heard)) || forms[0];
  const heard = hearings.map((h, k) => h.sounds.slice(seen[k].from, seen[k].to).map((s) => s.p));
  const where = heard.map((h) => align(form, h));
  /** A vowel that no hearing heard at all is a vowel left out, not another one. */
  const silent = (at) => heard.every((h, k) => !isVowel(h[where[k][at]]));
  lists.forEach((list, k) => {
    list.forEach((c, j) => {
      const score = least((a) => a.scores[k][j]);
      if (score <= FAR) return;
      if ((c.kind === "end" || c.kind === "in") && (forms[k] !== form || ((c.kind === "in" || !runsOn) && silent(c.at)))) return;
      const odd = ONE.includes(c.kind) && !!lexicon && !lexicon.has(c.text);
      out.push({ ...c, form: forms[k], fits: score, score: score - (odd ? ODD : 0) });
    });
  });
  const other = seen.some((w) => w.state === "wrong") ? "other" : "accepted";
  for (const h of new Set(heard.map((h) => h.join("")))) if (h && !forms.some((f) => fold(f) === fold(h))) out.push({ kind: other, text: h, score: least((a) => a.text(h)) });
  if (seen.some((w) => w.state === "missed")) out.push({ kind: "missed", score: least((a) => a.text("")) });
  return out;
}

const slip = ({ kind, form, at, now }) => (ONE.includes(kind) ? `${kind === "dropped"} ${PLAIN[form[at]] ?? form[at]} ${now}` : "");

/** The best of every kind for each word, once a slip that fits at other words of the recitation as well counts for less. */
function settle(found) {
  const places = new Map(); // slip -> the two words it fits best, and how well
  found.forEach((list, i) => {
    for (const c of list ?? []) {
      const k = slip(c);
      if (!k) continue;
      const two = places.get(k) ?? places.set(k, []).get(k);
      const mine = two.find((p) => p.i === i);
      if (mine) mine.fits = Math.max(mine.fits, c.fits);
      else two.push({ i, fits: c.fits });
      two.sort((a, b) => b.fits - a.fits).splice(2);
    }
  });
  return found.map((list, i) => {
    if (!list) return null;
    const best = {};
    for (const c of list) {
      const twin = places.get(slip(c))?.find((p) => p.i !== i);
      const score = c.score - 0.5 * Math.max(0, (twin?.fits ?? BLURRED) - BLURRED);
      if (!(best[c.kind]?.score >= score)) best[c.kind] = { ...c, score };
    }
    return best;
  });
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
      const between = results.map((c, k) => [c.words[i].to, c.words[i + 1]?.from ?? hearings[k].sounds.length]);
      const score = Math.min(...hearings.map((h, k) => h.extra(e.heard, ...between[k])));
      if (!(out.get(e.after)?.score >= score)) out.set(e.after, { after: e.after, heard: e.heard, score, time: hearings[0].time(...between[0]) });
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

const SMALL = ["end", "in", "letter", "person", "close", "dropped", "prefix"];
/** How well the best small change fits the middle word of a clear recitation, next to the right word. */
const CLEAR = -6;

/**
 * How unclear a recitation is. In a clear one every change fits far worse than the right word; in a hurried or a distant
 * one much fits nearly as well. found: what `weigh` says about each word. 0: as clear as most, higher: less clear.
 */
function unclear(found) {
  const fits = found.map((list) => Math.max(FAR, ...list.filter((c) => SMALL.includes(c.kind)).map((c) => c.fits)));
  fits.push(...new Array(5).fill(CLEAR)); // a few words say little about the whole
  fits.sort((x, y) => x - y);
  const half = (fits.length - 1) / 2;
  return (fits[Math.floor(half)] + fits[Math.ceil(half)]) / 2 - CLEAR;
}

/** Faster than this, in sounds a second, the voice model mishears more and more. */
const FAST = 9;

/** A first sound this soon, in seconds, means that the reader had begun before the recording did. */
const EARLY = 0.3;

/**
 * words: [{ key, forms: [legal pronunciations] }] in reading order. hearings: of the same recitation, two or more; none as
 * long as the reader is only followed. lead: the hearing that shows how far the reader is, if it isn't the first of them.
 * done: the reader has stopped. Returns what `compare` returns, with the marks every hearing agrees on, and when each
 * marked word was said (time: [from, to] in seconds). lexicon: every word of the Quran as it is pronounced, in a Set.
 */
export function verdict(words, hearings, { done = false, limits = LIMITS, lead = hearings[0], lexicon } = {}) {
  const results = hearings.map((h) => compare(words, h.heard, { done }));
  const ahead = lead === hearings[0] ? results[0] : compare(words, lead.heard, { done });
  const seenBy = ahead.words.map((w, i) => {
    const seen = results.map((r) => r.words[i]);
    return seen.length > 0 && seen.every((x) => x?.settled) ? seen : null;
  });
  const found = seenBy.map((seen, i) => seen && weigh(words, i, hearings, seen, lexicon));
  const bests = settle(found);
  // The less clear and the faster the recitation, the more evidence a mark takes.
  const more = 0.5 * unclear(found.filter(Boolean)) + 0.5 * Math.max(0, (hearings[0]?.pace ?? 0) - FAST);
  // Nobody can tell what was said before the recording began.
  const cut = hearings[0]?.sounds.length && hearings[0].time(0, 1)[0] < EARLY ? ahead.words.findIndex((w) => w.state !== "missed") : -1;
  const out = ahead.words.map((w, i) => {
    const seen = seenBy[i];
    const settled = !!seen;
    if (!settled) return { key: w.key, state: w.state, settled, heard: w.heard };
    if (i <= cut) return { key: w.key, state: "said", settled, heard: w.heard };
    const marks = Object.values(bests[i]).filter((b) => b.score - more > limits[b.kind]).sort((x, y) => y.score - x.score);
    const whole = marks.find((b) => b.kind === "missed" || b.kind === "other");
    const small = marks.find((b) => !["missed", "other", "accepted"].includes(b.kind));
    if (!marks.length) return { key: w.key, state: "said", settled, heard: w.heard };
    const time = hearings[0].time(seen[0].from, seen[0].to);
    if (whole?.kind === "missed") return { key: w.key, state: "missed", settled, heard: "", time };
    if (!small || whole?.score > small.score + 3) return { key: w.key, state: "wrong", settled, heard: (whole ?? marks[0]).text, time };
    return { key: w.key, state: "said", settled, heard: w.heard, slip: slipOf(small), time };
  });
  const settled = new Set(out.filter((w) => w.settled).map((w) => w.key));
  return { words: out, extras: weighExtras(words, hearings, results).filter((e) => settled.has(e.after) && e.score - more > limits.extra) };
}
