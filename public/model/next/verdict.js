/**
 * Decides which words of a passage were recited wrongly.
 *
 * The voice model mishears now and then, so nothing is marked just because of what it wrote down. Every word is a
 * question instead: over the sound of this word, how much better does a version with one thing changed fit than the
 * right word? The recitation is heard twice, once as it goes and once knowing what comes next, and fast recitation a third
 * time at another speed. A mistake counts only when all of them say so. How much better it has to fit depends on the kind
 * of change, on whether the changed word is one that the Quran has, on how fast and how clear the recitation is, on
 * whether the same slip seems to be everywhere in it, and on whether the voice model mishears that word from good reciters
 * as well.
 */
import { LIMIT, again, ayahOf, compare, distance, fold, weight, within } from "./compare.js";
import { Fit } from "./fit.js";
import { paceOf } from "./pace.js";

const SHORT = "aiu";
const LONG = "āīū";
const SAME = { a: "ā", i: "ī", u: "ū", ā: "a", ī: "i", ū: "u" };
const VOWELS = SHORT + LONG;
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
 * How much better another version must fit, in the least sure of the hearings, before a word is marked.
 * Found on recordings of people reciting from memory and of fast reciters, with mistakes put in; see README.
 */
export const LIMITS = { end: 3, in: 0.5, long: -1, length: -1, letter: 7, front: 2, person: 1.5, close: 7.5, dropped: 6.5, prefix: 4.5, mute: 2.5, insert: 10, other: 20, word: 11, near: 12.5, missed: 10, extra: 11.5, and: 5 };

/** Every kind of mistake. The list of hard words has them in this order, see hard.js. */
export const KINDS = Object.keys(LIMITS);

/** The hamza that is only said when a reader begins with this word: ʾal-ḥamdu, but ... l-ḥamdu. */
const JOINING = /^ء[aiu](?=[^aiuāīū]{2}|ɫ|لāه)/;
const joins = ({ text, forms }) => (text ? text.startsWith("ٱ") : forms.some((f) => JOINING.test(f)));

/**
 * Adds the ways to say a word that the engine's reference leaves out. It has a word inside an ayah as it is said in one go
 * with its neighbours, before a pause, and alone; a reader can also take a breath before it and go on after it: ʾal-ḥamdu.
 * It has the first word of an ayah only as said after a pause, and the last one as said before a pause or in front of any
 * word: ḥamīm, ḥamīmin. Going straight on to the next ayah its n melts away in front of some letters, ḥamīmi wa-taṣliyatu,
 * and the next word can lose its hamza: ʾaḥaduni llāhu. words: [{ key, forms, text: in Arabic script }] in reading order,
 * changed in place.
 */
export function joinAyahs(words) {
  for (const w of words) {
    const begun = joins(w) && w.forms.find((f) => f[0] === "ء");
    if (!begun) continue;
    const light = w.forms.filter((f) => f[0] !== "ء");
    // In ɫāh the l is heavy after an a.
    const more = light.length ? light.map((f) => begun.slice(0, 2) + (begun[2] === "ɫ" ? "ɫ" + f.slice(1) : f)) : w.forms.map((f) => f.slice(2));
    w.forms = [...new Set([...w.forms, ...more])];
  }
  for (let i = 1; i < words.length; i++) {
    const [w, next] = [words[i - 1], words[i]];
    if (ayahOf(w) === ayahOf(next)) continue;
    const c = next.forms[0][0];
    const nun = w.forms.filter((f) => /[aiu]ن$/.test(f));
    const more = joins(next) ? nun.map((f) => f + "i") : "ينمولر".includes(c) ? nun.map((f) => f.slice(0, -1)) : c === "ب" ? nun.map((f) => f.slice(0, -1) + "ɱ") : [];
    w.forms = [...new Set([...w.forms, ...more])];
  }
  return words;
}

/** Every version of a word with one thing changed: { kind, at, now, ask, text }. first: the first word of the passage. */
function changes(form, first) {
  const out = [];
  const n = form.length;
  for (let at = 0; at < n; at++) {
    const c = form[at];
    const next = form[at + 1];
    const put = (x) => form.slice(0, at) + x + form.slice(at + 1);
    if (isVowel(c)) {
      // Another vowel. How long one is said is a matter of tajweed: kāna for kana is never asked about, kānū is.
      const long = LONG.includes(c);
      if (long && at === 0) continue;
      for (const now of VOWELS)
        if (now !== c && now !== SAME[c]) out.push({ kind: long !== LONG.includes(now) ? "length" : long ? "long" : at === n - 1 ? "end" : "in", at, now, ask: "put", text: put(now) });
      if (long) continue;
      // A vowel left out between two letters. Not in the first or last syllable: nobody can say a word that way.
      if (at > 1 && at < n - 2 && !isVowel(form[at - 1]) && !isVowel(next)) {
        const b = BOUNCED[form[at - 1]];
        out.push({ kind: "mute", at, now: "", ...(b ? { ask: "all", text: form.slice(0, at - 1) + b + form.slice(at + 1) } : { ask: "drop", text: put("") }) });
      }
      continue;
    }
    const plain = PLAIN[c] ?? c;
    const front = at === 0 && n > 3 && /^[وف]a/.test(form); // "wa" or "fa" before a word
    for (const now of LETTERS) {
      if (now === plain || ALIKE.has(plain + now)) continue;
      const kind = at === 0 && PERSON.includes(plain) && PERSON.includes(now) ? "person" : front && "وف".includes(now) ? "front" : CLOSE.has(plain + now) ? "close" : "letter";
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

/** These words only stand in front of others, so the list of words doesn't have them: bi-l-baʾsāʾi for fī l-baʾsāʾi. */
const BEFORE = new Set(["بi", "لi", "كa"]);
const isWord = (text, lexicon) => lexicon.has(text) || BEFORE.has(text);

const known = new WeakMap();
/** The changes to ask about for every legal pronunciation of a word, worked out once. */
function changesOf(word, first) {
  if (!known.has(word)) {
    const legal = new Set(word.forms);
    known.set(word, word.forms.slice(0, 4).map((f) => changes(f, first).filter((c) => !legal.has(c.text))));
  }
  return known.get(word);
}

/** Slips of memory mostly make another word of the Quran. Something else needs this much more evidence. */
export const ODD = { end: 1.5, in: 6, long: 0.5, length: 9, letter: 3, front: 1.5, person: 8, close: 3.5, dropped: 10, mute: 11, insert: 6.5, extra: 7 };
/**
 * When every hearing wrote the same change down, it is hardly ever misheard. Another vowel, or "wa" for "fa", then only has
 * to fit so much better, whether it makes a word of the Quran or not. Anything else needs this much less than it would.
 */
export const AGREED = { in: 2.5, end: 3.5, long: 3, length: 4, front: 3 };
const WRITTEN = 3;
/** That doesn't help where the voice model mishears good reciters as well, by more than this. */
const TRIPS = 5;
/** When no hearing wrote another long vowel down, it takes so much more. */
const UNWRITTEN = { long: 4, length: 4 };
/** A strong qalqalah sounds like a short vowel. */
const BOUNCE = 4;
/** How much more evidence it takes that a word is wrong when every hearing wrote something else there. */
const UNLIKE = 15;
/**
 * The voice model knows Al-Fatihah by heart. It hears the right word there even when something else was said, and hardly
 * ever anything else when it was not, so a change needs this much less evidence.
 */
const BY_HEART = 4;
const knownByHeart = (key) => key.startsWith("1:");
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

/** Whether a word was broken off and taken up again inside itself: yawmaʾidhi, ʾidhin. */
function stutter(heard, form) {
  if (heard.length < form.length + 2) return false;
  for (let a = 2; a <= form.length; a++)
    for (let b = 1; b < a; b++) {
      const twice = form.slice(0, a) + form.slice(b);
      if (Math.abs(twice.length - heard.length) < 3 && distance(twice, heard) / weight(twice) <= 0.2) return true;
    }
  return false;
}

/** A word without the lengths of its vowels. */
const short = (text) => text.replace(/[āīū]/g, (c) => SAME[c]).replace(/([aiu])\1+/g, "$1");
const joined = (text) => text.replace(JOINING, "");
/** Without a short vowel after a letter that bounces when it has none: a strong qalqalah sounds like one. */
const still = (text) => text.replace(/([قطبجد])[aiu](?=[^aiuāīū])/g, "$1");
/** Without a hamza between two vowels: in a hurry it melts away, wa-ʾakhīh becomes wākhīh. */
const melted = (text) => text.replace(/([aiuāīū])ء(?=[aiuāīū])/g, "$1");
/** Whether two words differ only in how they are said: the length of a vowel, a hamza, a qalqalah, or letters that are made alike. */
function tajweed(a, b) {
  const [x, y] = [a, b].map((t) => short(melted(joined(t))));
  return (x.length === y.length && [...x].every((c, i) => c === y[i] || ALIKE.has(c + y[i]))) || (y.length > x.length && still(y) === still(x));
}
/** Whether b is a with one sound put in: ʿalaykum, ʿalaykumā. */
function oneMore(a, b) {
  const [x, y] = [a, b].map((t) => short(joined(t)));
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return y.length === x.length + 1 && x.slice(i) === y.slice(i + 1);
}
/** How many sounds around a word can belong to it. */
const AROUND = 6;

/** A change that fits worse than this, next to the right word, is out of the question. */
const FAR = -15;
/** The seconds around a mark are heard again in ways that hear better than the first time. They have to be this much surer. */
export const SURER = 1.5;
const FLOOR = 1e-6;
const clip = (x) => Math.max(-30, Math.min(60, x));

/** One hearing of a recitation: the sounds the voice model heard, and how likely every other sound was at each moment. */
export class Hearing {
  /** tokens: the sounds the voice model knows, in order. slowed: how many times slower than recited it was heard. again: whether these are some seconds that were heard once more. */
  constructor(tokens, slowed = 1, again = false) {
    this.slowed = slowed;
    this.need = again ? SURER : 0; // a change has to fit so much better here
    this.id = new Map([...tokens].map((t, i) => [t, i + 1]));
    this.sounds = []; // { p, start, end }, in steps of 40 ms
    this.rows = []; // for every 40 ms the chance of each sound (0: none)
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

  /** The same when nothing more will come: for one short ayah a rough idea has to do. */
  get roughPace() {
    return this.slowed * paceOf(this.sounds.map((s) => s.start * 0.04), 5);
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

  /** How well each version of a word fits what was heard as sounds [from, to), next to the right word. > 0: better. right: what else is right. */
  ask(word, lists, from, to, also = []) {
    const x = this.around(from, to);
    if (!x) return null;
    const fits = new Map();
    const fit = (text) => {
      if (!fits.has(text)) fits.set(text, new Fit(x.rows, [...x.before, ...this.ids(text), ...x.after]));
      return fits.get(text);
    };
    const forms = word.forms.map(fit);
    const right = Math.max(...forms.map((f) => f.log), ...also.map((t) => fit(t).log));
    const off = x.before.length;
    const scores = lists.map((list, k) =>
      Float64Array.from(list, ({ at, now, ask, text }) => {
        const f = forms[k];
        const i = off + at;
        const log = ask === "put" ? f.put(i, this.id.get(now)) : ask === "drop" ? f.drop(i) : ask === "add" ? f.add(i + 1, this.id.get(now)) : fit(text).log;
        return clip(log - right) - this.need;
      }),
    );
    return { scores, text: (t) => clip(fit(t).log - right) - this.need };
  }

  /** How much better sounds [from, to) fit the likeliest of `these` texts than the likeliest of `those`. */
  rather(these, those, from, to) {
    const x = this.around(from, to);
    if (!x) return 0;
    const log = (texts) => Math.max(...texts.map((t) => new Fit(x.rows, [...x.before, ...this.ids(t), ...x.after]).log));
    return clip(log(these) - log(those)) - this.need;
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

  /** How long it was quiet before sound `at`, in seconds. */
  quiet(at) {
    const S = this.sounds;
    return at > 0 && at < S.length ? ((S[at].start - S[at - 1].end) * 0.04) / this.slowed : Infinity;
  }

  /** Whether the reader went straight on after sound `to`. Before a pause the last vowel of a word is rightly dropped. */
  runsOn(to) {
    return this.quiet(to) < 0.4;
  }
}

/** The answer of the last time, as long as the hearings say the same there. store: word -> answer. seen: where it was said in each hearing. */
function once(store, word, hearings, seen, work, more = "") {
  const memo = more + seen.map((w, k) => `${w.last} ${w.from} ${w.to} ${w.next} ${Math.min(hearings[k].sounds.length, Math.max(w.to, w.next) + 2)}`).join();
  const old = store.get(word);
  if (old?.memo === memo && old.hearings.every((h, k) => h === hearings[k])) return old.out;
  const out = work();
  store.set(word, { memo, hearings, out });
  return out;
}

const weighed = new WeakMap();
/**
 * How well every change to word i fits, next to the right word, in the hearing that is less sure of it. Only those that fit
 * at all are kept. seen: the word in the comparison of each hearing. ended: the recitation ends with this word.
 */
export function weigh(words, i, hearings, seen, lexicon, ended = false) {
  return once(weighed, words[i], hearings, seen, () => weighNow(words, i, hearings, seen, lexicon, ended), ended ? "ended " : "");
}

/** Every beginning of a word. */
const begun = (forms) => [...new Set(forms.flatMap((f) => [...f].slice(1).map((_, n) => f.slice(0, n + 1))))];

function weighNow(words, i, hearings, seen, lexicon, ended) {
  const { forms, hard } = words[i];
  // Who stops in the middle of a word says nothing wrong.
  const also = ended ? [...begun(forms), ...each(forms, begun(words[i + 1]?.forms ?? []))] : [];
  const heart = knownByHeart(words[i].key) ? BY_HEART : 0;
  const lists = changesOf(words[i], i === 0);
  const asked = hearings.map((h, k) => h.ask(words[i], lists, seen[k].from, seen[k].to, also));
  const out = [];
  if (asked.some((a) => !a)) return out;
  const least = (f) => asked.reduce((n, a) => Math.min(n, f(a)), Infinity);
  const runsOn = hearings.some((h, k) => h.runsOn(seen[k].to));
  // The word as it is said before the next one, with or without its first hamza.
  const going = forms.find((f) => (seen[0].heard[0] === "ء" ? f.slice(2) === forms[0] : f === forms[0].slice(2))) ?? forms[0];
  const form = (!runsOn && forms.find((f) => fold(f) === seen[0].heard)) || going;
  const heard = hearings.map((h, k) => h.sounds.slice(seen[k].from, seen[k].to).map((s) => s.p));
  const where = heard.map((h) => align(form, h));
  // How each hearing wrote a change down. 2: just so, 1: the other sound is there, but so are more differences, 0: not.
  const whole = heard.map((h) => bare(h.join("")));
  const stands = forms.map(() => null);
  const written = ({ at, now, text }, k) => {
    stands[k] ??= heard.map((h) => align(forms[k], h));
    const f = forms[k];
    return heard.map((h, j) => {
      const n = stands[k][j][at];
      if (whole[j] === bare(text)) return 2;
      if (n < 0 || bare(h[n]) !== bare(now)) return 0;
      return bare(h[n - 1]) === bare(f[at - 1]) && bare(h[n + 1]) === bare(f[at + 1]) ? 2 : 1;
    });
  };
  /** A vowel that no hearing heard at all is a vowel left out, not another one. */
  const silent = (at) => heard.every((h, k) => !isVowel(h[where[k][at]]));
  lists.forEach((list, k) => {
    list.forEach((c, j) => {
      const score = least((a) => a.scores[k][j]);
      if (score <= FAR) return;
      if (["end", "in", "length"].includes(c.kind) && (forms[k] !== form || ((c.kind === "in" || !runsOn) && silent(c.at)))) return;
      const real = !lexicon || isWord(c.text, lexicon);
      const trips = hard?.[c.kind] ?? 0;
      const wrote = written(c, k);
      const agreed = wrote.every((w) => w === 2);
      let more = (real ? 0 : (ODD[c.kind] ?? 0)) + (c.kind === "insert" && c.ask === "all" ? BOUNCE : 0) + trips - heart;
      if (!wrote.some(Boolean)) more += UNWRITTEN[c.kind] ?? 0;
      if (agreed && c.kind in AGREED) more = Math.min(more, AGREED[c.kind] - LIMITS[c.kind] + Math.max(0, trips - TRIPS));
      const less = agreed && !(c.kind in AGREED) ? WRITTEN : 0;
      const x = { ...c, form: forms[k], real, fits: score, score: score - more + less, less };
      out.push({ ...x, slip: slip(x), beside: beside(x) });
    });
  });
  // What was heard as a whole, another word of the Quran or no word at all. Sounds around it that belong to no word can be
  // a part of it: minhu for min, wa-kam for kam.
  const wrong = seen.some((w) => w.state === "wrong");
  const right = forms.map(fold);
  const tried = new Set();
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const ends = seen.map((w) => [a ? Math.max(w.last, w.from - AROUND) : w.from, b ? Math.min(Math.max(w.to, w.next), w.to + AROUND) : w.to]);
    hearings.forEach((h, k) => {
      const text = h.sounds.slice(...ends[k]).map((s) => s.p).join("");
      const x = fold(text);
      if (!x || tried.has(x) || right.some((f) => tajweed(f, x) || stutter(x, f))) return;
      const real = lexicon && isWord(text, lexicon);
      if (!real && (a || b || !wrong)) return;
      tried.add(x);
      const kind = !real ? "other" : right.some((f) => oneMore(f, x) || oneMore(x, f)) ? "near" : "word";
      const score = Math.min(...hearings.map((g, j) => g.ask(words[i], [], ...ends[j], also)?.text(text) ?? -Infinity));
      const less = whole.every((w) => w === bare(x)) ? WRITTEN : 0;
      out.push({ kind, text, score: score - (hard?.[kind] ?? 0) + less, less });
    });
  }
  // What was said there can be so far from the word that every hearing wrote it down in its own way, or nothing.
  const own = heard.map((h) => h.join(""));
  if (own.some(Boolean)) out.push({ kind: "other", text: own.find(Boolean), score: Math.min(...asked.map((a, k) => a.text(own[k]))) - (hard?.other ?? 0) - UNLIKE });
  // A hearing can leave a sound or two at the place of a word that was left out, so that it looks like a wrong one.
  if (seen.some((w) => w.state !== "said")) out.push({ kind: "missed", score: least((a) => a.text("")) - (hard?.missed ?? 0) });
  return out;
}

/** What a hearing wrote, without the lengths of vowels and the colouring of letters. */
const bare = (text) => (text === undefined ? "" : short(fold(text)));

const slip = ({ kind, form, at, now }) => (kind in ODD ? `${kind === "dropped"} ${PLAIN[form[at]] ?? form[at]} ${now}` : "");
const beside = ({ form, at }) => `${form[at - 1]} ${form[at + 1]}`;

/**
 * The best of every kind for each word, once a slip that fits at other words of the recitation as well counts for less. Not
 * the same slip at the same place of another word, when it makes a word of the Quran: that is how memory slips, wa-innahu
 * for wa-annahu all through a surah.
 */
function settle(found) {
  const places = new Map(); // slip -> every word it fits at all, best first
  found.forEach((list, i) => {
    for (const c of list ?? []) {
      if (!c.slip) continue;
      if (!places.has(c.slip)) places.set(c.slip, []);
      places.get(c.slip).push({ i, fits: c.fits, beside: c.beside });
    }
  });
  for (const all of places.values()) all.sort((x, y) => y.fits - x.fits);
  return found.map((list, i) => {
    if (!list) return null;
    const best = {};
    for (const c of list) {
      const twin = places.get(c.slip)?.find((p) => p.i !== i && !(c.real && p.beside === c.beside));
      const score = c.score - 0.5 * Math.max(0, (twin?.fits ?? BLURRED) - BLURRED);
      if (!(best[c.kind]?.score >= score)) best[c.kind] = { ...c, score };
    }
    return best;
  });
}

/** Every way to say one of a and then one of b. */
const each = (a, b) => a.flatMap((x) => b.map((y) => x + y));

const swapped = new WeakMap();
/**
 * Two neighbouring words said the other way round: word -> what was said instead of it. The hearings can cut such a pair
 * apart in different places, so it is one question about both words.
 */
export function weighSwaps(words, hearings, results, looks = []) {
  const out = new Map();
  for (let i = 1; i < words.length; i++) {
    const near = looks.filter((l) => l.about(i - 1) && l.about(i));
    const heard = [...hearings, ...near.map((l) => l.hearing)];
    const pairs = results.map((r) => [r.words[i - 1], r.words[i]]);
    if (pairs.some(([a, b]) => !a?.settled || !b?.settled || b.next <= a.last || b.last !== a.to) || pairs.flat().every((w) => w.state === "said")) continue;
    const [a, b] = [words[i - 1], words[i]];
    // Better than the right order, and than one of them left out. Either can be taken for sounds that belong to no word, so
    // those around the two are a part of the question.
    const seen = [...pairs, ...near.map((l) => [l.words[i - 1], l.words[i]])].map(([x, y]) => ({ last: x.last, from: x.from, to: y.to, next: y.next }));
    const score = once(swapped, b, heard, seen, () => {
      const right = [...each(a.forms, b.forms), ...a.forms, ...b.forms];
      return Math.min(...heard.map((h, k) => h.rather(each(b.forms.slice(0, 3), a.forms.slice(0, 3)), right, seen[k].last, seen[k].next)));
    });
    if (score > FAR) for (const [w, k, said] of [[a, i - 1, b], [b, i, a]]) {
      const x = { kind: "word", text: said.forms[0], score: score - (w.hard?.word ?? 0), pair: i };
      if (!(out.get(k)?.score >= x.score)) out.set(k, x);
    }
  }
  return out;
}

/** An extra closer than this to the text around it is a word begun too early, or part of one said again. */
const PART = 0.3;
/** A longer one closer than this to anything in the passage, in as many pieces as it takes, is only starting over. */
const AGAIN = 0.35;
const LONGER = 4;
/** Less than this is no word, only "wa" and "fa" are, and the words lā, mā and fī when they are heard exactly. */
const LEAST = 2.5;
const LITTLE = /^.[āīū]$/;
/** Closer than this it is the same. */
const TWICE = 0.2;

/** Whether an extra after word i is what was just said, once more, or the beginning of what follows. */
function twice(extra, forms, i) {
  const same = (f) => distance(f, extra) / Math.max(weight(f), weight(extra)) <= TWICE;
  let run = "";
  for (let a = i; a >= Math.max(0, i - 12); a--) if (same((run = forms[a][0] + run))) return true;
  return forms[i].some((f) => f.endsWith(extra)) || same(((forms[i + 1]?.[0] ?? "") + (forms[i + 2]?.[0] ?? "")).slice(0, extra.length));
}

const sounding = new WeakMap(); // lexicon -> its words without colouring, and what was looked up
function plain(lexicon) {
  if (!sounding.has(lexicon)) {
    const words = new Set([...lexicon].map(fold));
    sounding.set(lexicon, { words, all: [...words].map((f) => [f, weight(f)]), asked: new Map() });
  }
  return sounding.get(lexicon);
}

/** Whether these sounds are nearly a word of the Quran. */
function nearWord(heard, lexicon) {
  if (!lexicon) return true;
  const { all, asked } = plain(lexicon);
  if (!asked.has(heard)) {
    const w = weight(heard);
    asked.set(heard, all.some(([f, v]) => Math.abs(v - w) <= TWICE * Math.max(v, w) && distance(f, heard) <= TWICE * Math.max(v, w)));
  }
  return asked.get(heard);
}

/** Whether these sounds are two words of the Quran: mi rabbihim. */
function phrase(heard, lexicon) {
  const { words } = plain(lexicon);
  for (let a = 2; a + 2 <= heard.length; a++) if (Math.max(a, heard.length - a) >= SURE && words.has(heard.slice(0, a)) && words.has(heard.slice(a))) return true;
  return false;
}

/** A silence this long, in seconds, sets apart what somebody says besides reciting. A sound that is held can take nearly as long. */
const SILENCE = 1;
/** A word of so many sounds isn't said by chance. */
const SURE = 5;

/** Whether a word of the Quran is among these sounds, or they are one, give or take a sound. */
function recited(heard, lexicon) {
  if (!lexicon) return true;
  const { words } = plain(lexicon);
  if (words.has(heard) || (heard.length >= SURE && nearWord(heard, lexicon))) return true;
  for (let a = 0; a + SURE <= heard.length; a++) for (let b = a + SURE; b <= Math.min(heard.length, a + 15); b++) if (words.has(heard.slice(a, b))) return true;
  return false;
}

/**
 * Where the recitation is over and the reader says something else, "okay, done": after a silence, with no word of the
 * passage from there on and no other word of the Quran. The number of a sound, Infinity: nowhere.
 */
function talkFrom(hearing, { path }, lexicon) {
  const heard = fold(hearing.heard);
  let from = Infinity;
  let t = path.length - 1;
  for (let at = heard.length - 1; at > 0; at--) {
    for (; t >= 0 && path[t].from >= at; t--) if (path[t].off <= LIMIT && path[t].to - path[t].from >= SURE - 1) return from;
    if (hearing.quiet(at) < SILENCE) continue;
    if (recited(heard.slice(at, from), lexicon)) return from;
    from = at;
  }
  return from;
}

/** Somebody starts over less often than they go on, so that has to fit so much better. */
const STARTS = 5;
/**
 * What is said between word i and the next one by a reader who starts over: the beginning of the next word, or the word that
 * was just said once more. When what was heard is no word of the Quran, also the next word with the beginning of what comes
 * after it, maybe past a word: lā tu..., lā dhalūlun tuthīru.
 */
function startingOver(words, i, real) {
  const forms = (k) => words[k]?.forms.slice(0, 2) ?? [];
  const begins = (k) => begun([...forms(k), ...forms(k).map((f) => melted(f).replace(/([aiu])\1/g, "$1"))]); // wab... for wa-ʾabīhi
  const again = [...begins(i + 1), ...forms(i + 1), ...forms(i).flatMap((f) => [f, "ء" + f])];
  if (!real) for (const k of [i + 2, i + 3]) again.push(...begun(forms(k).slice(0, 1)), ...each(forms(i + 1).slice(0, 1), begun(forms(k).slice(0, 1))));
  return [...new Set(again)];
}

/** What a reader put between two words, from every hearing: { after, kind, heard, real: a word of the Quran, score, time }. */
export function weighExtras(words, hearings, results, lexicon, looks = []) {
  const out = new Map();
  const folded = words.map((w) => w.forms.map(fold));
  results.forEach((result, q) => {
    for (const e of result.extras) {
      const i = words.findIndex((w) => w.key === e.after);
      // Who reads on after the last word makes no mistake.
      if (i === words.length - 1 || results.some((c) => !c.words[i])) continue;
      const heard = hearings[q].sounds.slice(e.from, e.to).map((s) => s.p).join("");
      const size = weight(e.heard);
      if (lexicon?.has(heard) && (size >= LEAST || LITTLE.test(e.heard))) {
        // Exactly a word of the Quran: it was put in, also when the passage has it a few words away.
        if (twice(e.heard, folded, i)) continue;
      } else {
        if (e.again || (size < LEAST && !/^[وف]a$/.test(e.heard))) continue;
        // A whole word from before the last one, without what came after it, is no new start.
        const whole = folded.slice(Math.max(0, i - 2), i).some((fs) => fs.some((f) => distance(f, e.heard) / size <= PART));
        const text = folded.slice(whole ? i : Math.max(0, i - 2), i + 4).map((fs) => fs[0]).join("");
        if (e.heard.length > 2 && within(e.heard, text) <= PART) continue;
        if (size > LONGER && again(e.heard, folded, i) <= AGAIN) continue;
        // What made the reader go back is a slip they noticed, unless it's a whole word, maybe after the beginning of the next one.
        const after = (n) => e.heard.length - n >= SURE && folded[i + 1].some((f) => f.startsWith(e.heard.slice(0, n))) && plain(lexicon).words.has(e.heard.slice(n));
        if (e.back && !nearWord(e.heard, lexicon) && ![1, 2, 3].some(after)) continue;
      }
      // "Wa" or "fa", maybe with the beginning of the next word, or whole words.
      const kind = /^[وف]a/.test(e.heard) && words[i + 1]?.forms.some((f) => fold(f).startsWith(e.heard.slice(2))) ? "and" : "extra";
      // A sound of the words around it can stick to it.
      const real = kind === "and" || !lexicon || [heard, heard.slice(1), heard.slice(0, -1)].some((t) => t.length > 2 && lexicon.has(t)) || phrase(e.heard, lexicon);
      // Somebody else was spoken to, or coughed at.
      if (!real && Math.min(hearings[q].quiet(e.from), hearings[q].quiet(e.to)) >= SILENCE && !recited(e.heard, lexicon)) continue;
      // One hearing can take for the beginning of the next word what the other one sets apart, so both words belong to the question.
      // So does what a reader says who only starts over: sounds broken off in the middle are easily misheard.
      const over = kind === "and" ? [] : startingOver(words, i, real);
      const near = looks.filter((l) => l.about(i) && l.about(i + 1));
      const score = Math.min(...[...hearings, ...near.map((l) => l.hearing)].map((h, k) => {
        const [a, b] = [i, i + 1].map((n) => (results[k] ?? near[k - results.length]).words[n]);
        const goesOn = b && b.to > b.from && b.from >= a.to && b.from - a.to <= 2 * e.heard.length + 4;
        const [left, right] = [a.to > a.from ? words[i].forms : [""], goesOn ? words[i + 1].forms : [""]];
        const [extra, to] = [each(left, each([heard], right)), goesOn ? b.to : Math.max(a.to, a.next, k === q ? e.to : 0)];
        return Math.min(h.rather(extra, each(left, right), a.from, to), over.length ? h.rather(extra, each(left, each(over, right)), a.from, to) + STARTS : Infinity);
      })) - (real ? 0 : ODD.extra) - (words[i].hard?.[kind] ?? 0);
      if (!(out.get(e.after)?.score >= score)) out.set(e.after, { after: e.after, kind, heard: e.heard, real, score, time: hearings[q].time(e.from, e.to) });
    }
  });
  return [...out.values()];
}

const WHOLE = ["missed", "other", "word", "near"];
/** The score of a change without what it was given because every hearing wrote it down. */
const own = ({ score, less = 0 }) => score - less;
/** What a mark says about a word: the wrong word altogether, or the one sound that changed. */
function slipOf({ kind, at, now, form }) {
  if (["end", "in", "long", "length"].includes(kind)) return { kind: "vowel", expected: form[at], heard: now, last: kind === "end" };
  if (kind === "mute") return { kind: "vowel", expected: form[at], heard: "", last: false };
  if (kind === "insert") return { kind: "insert", heard: now, after: PLAIN[form[at]] ?? form[at] };
  if (kind === "prefix") return { kind: "prefix", heard: now };
  return { kind: "letter", expected: PLAIN[form[at]] ?? form[at], heard: now };
}

const SMALL = ["end", "in", "letter", "front", "person", "close", "dropped", "prefix"];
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

/** A first sound this soon after the microphone came on, in seconds, means that the reader had begun before that. */
const EARLY = 0.3;

/**
 * The last word that can't be judged because the reader had begun before the microphone was on. That can be in the middle
 * of a word, and what is left of it can look like the word before: everything up to the first word that was heard whole.
 */
function cutOff(words) {
  const first = words.findIndex((w) => w.state !== "missed");
  const whole = words.findIndex((w, i) => i >= first && w.off === 0);
  return first >= 0 && whole >= 0 && whole <= first + 2 ? whole : first;
}

/** Heard once more: this much before a mark and after it, in seconds. */
const [SOONER, LATER] = [3, 2];
/** A mark that is this much above its limit is certain without that: none of 694 real ones was gone afterwards, and 1 of 3 wrong ones. */
const CERTAIN = 20;
/** So many sounds at the ends of those seconds can be cut off. */
const EDGE = 3;

/**
 * Some seconds of the recitation that were heard once more, `from` to `to`. Both hearings heard the same there, give or
 * take a sound, so the words are where the first hearing has them: what lies between the sounds that both heard of two
 * neighbours belongs to either. about: whether the word with this number was said in these seconds.
 */
function lookAt({ hearing, from, to }, first, said) {
  const [S, L] = [first.sounds, hearing.sounds];
  const inside = (k) => first.time(k, k + 1)[0] >= from && first.time(k, k + 1)[1] <= to;
  let a = 0;
  while (a < S.length && !inside(a)) a++;
  let b = a;
  while (b < S.length && inside(b)) b++;
  const at = align(S.slice(a, b).map((s) => s.p).join(""), L.map((s) => s.p));
  const before = [0];
  for (const n of at) before.push(n < 0 ? before.at(-1) : n + 1);
  const after = [L.length];
  for (const n of [...at].reverse()) after.unshift(n < 0 ? after[0] : n);
  const clamp = (n) => Math.max(0, Math.min(b - a, n - a));
  const words = said.map((w) => w && { ...w, last: before[clamp(w.last)], from: before[clamp(w.from)], to: Math.max(before[clamp(w.from)], after[clamp(w.to)]), next: after[clamp(w.next)] });
  const about = (i) => !!said[i] && (said[i].from - EDGE >= a || a === 0) && (said[i].to + EDGE <= b || b === S.length) && said[i].from >= a && said[i].to <= b;
  return { hearing, words, about };
}

/**
 * The marks to hear once more, in another way: [{ id, time }]. id: the key of a word, with a + for something added after
 * it. What the voice model mishears in one way it mostly hears right in another, and a real mistake is there every time.
 */
export function doubts({ words, extras }) {
  return words.flatMap((w) => [
    ...((w.slip || (w.settled && w.state !== "said")) && !w.certain ? [{ id: w.key, time: w.time }] : []),
    ...extras.filter((e) => e.after === w.key && !e.certain).map((e) => ({ id: `${w.key}+`, time: e.time })),
  ]);
}

/** The seconds of the recitation around such marks: [{ from, to, marks }]. Give what was heard there to `verdict` as `closer`. */
export function around(marks) {
  const out = [];
  for (const m of marks) {
    const [from, to] = [Math.max(0, m.time[0] - SOONER), m.time[1] + LATER];
    const near = out.at(-1);
    if (near && from >= near.from && from < near.to - LATER && to - near.from < 15) (near.to = Math.max(to, near.to)), near.marks.push(m);
    else out.push({ from, to, marks: [m] });
  }
  return out;
}

/**
 * words: [{ key, forms: [legal pronunciations], hard: how much more evidence each kind of change needs, see hard.js }] in
 * reading order. hearings: of the same recitation, two or more; none as long as the reader is only followed. lead: the
 * hearing that shows how far the reader is, if it isn't the first of them. done: the reader has stopped. lexicon: every
 * word of the Quran as it is pronounced, in a Set. from: when the microphone came on, in seconds. begun: whether the
 * reader was reciting already then. Returns what `compare` returns, with the marks every hearing agrees on, when each
 * marked word was said (time: [from, to] in seconds), and how many words at the beginning weren't heard whole because of
 * that, so that nothing can be said about them (notHeard).
 */
export function verdict(words, hearings, { done = false, limits = LIMITS, lead = hearings[0], lexicon, from = 0, begun = false, closer = [] } = {}) {
  const results = hearings.map((h) => compare(words, h.heard, { done }));
  const looks = closer.map((l) => lookAt(l, hearings[0], results[0].words));
  const ahead = lead === hearings[0] ? results[0] : compare(words, lead.heard, { done });
  // Who begins with a later ayah than the first hasn't left anything out.
  const begin = Math.min(...[ahead, ...results].map((r) => r.begin));
  const first = words.findIndex((w) => ayahOf(w) === ayahOf(words[begin]));
  const seenBy = ahead.words.map((w, i) => {
    const seen = results.map((r) => r.words[i]);
    return i >= first && seen.length > 0 && seen.every((x) => x?.settled) ? seen : null;
  });
  const swaps = weighSwaps(words, hearings, results, looks);
  const found = seenBy.map((seen, i) => {
    if (!seen) return null;
    const near = looks.filter((l) => l.about(i));
    const [heard, all] = [[...hearings, ...near.map((l) => l.hearing)], [...seen, ...near.map((l) => l.words[i])]];
    return [...weigh(words, i, heard, all, lexicon, done && results.some((r) => r.now === words[i].key)), ...(swaps.has(i) ? [swaps.get(i)] : [])];
  });
  const bests = settle(found);
  // The less clear and the faster the recitation, the more evidence a mark takes.
  const more = 0.5 * unclear(found.filter(Boolean)) + 0.5 * Math.max(0, (hearings[0]?.pace ?? 0) - FAST);
  const cut = hearings[0]?.sounds.length && (begun || hearings[0].time(0, 1)[0] - from < EARLY) ? cutOff(ahead.words) : -1;
  const notHeard = ahead.words.slice(0, cut + 1).some((w) => w.state !== "said" || w.off > 0) ? cut + 1 - first : 0;
  const crossed = new Set(); // around two words in the wrong order: an extra there is one of the two
  const chosen = []; // the change inside each word that is marked
  const out = ahead.words.map((w, i) => {
    const seen = seenBy[i];
    const settled = !!seen;
    if (!settled) return { key: w.key, state: w.state, settled, heard: w.heard };
    const time = hearings[0].time(seen[0].from, seen[0].to);
    if (i <= cut) return { key: w.key, state: "said", settled, heard: w.heard, time, cut: true };
    const marks = Object.values(bests[i]).filter((b) => b.score - more > limits[b.kind]).sort((x, y) => y.score - x.score);
    const whole = marks.find((b) => WHOLE.includes(b.kind));
    const certain = marks.some((b) => b.score - more > limits[b.kind] + CERTAIN);
    const small = marks.find((b) => !WHOLE.includes(b.kind)) ?? (whole && ["وa", "فa"].flatMap((now) => (words[i].forms.some((f) => now + f === whole.text) ? [{ kind: "prefix", now, score: whole.score, less: whole.less }] : []))[0]);
    if (!marks.length) return { key: w.key, state: "said", settled, heard: w.heard, time };
    if (whole?.kind === "missed") return { key: w.key, state: "missed", settled, heard: "", time, certain };
    if (whole?.pair) for (const k of [-2, -1, 0]) crossed.add(words[whole.pair + k]?.key);
    if (!small || (whole && own(whole) > own(small) + 3)) return { key: w.key, state: "wrong", settled, heard: whole.text, time, certain };
    chosen[i] = small;
    return { key: w.key, state: "said", settled, heard: w.heard, slip: slipOf(small), time, certain };
  });
  const place = new Map(words.map((w, i) => [w.key, i]));
  const extras = weighExtras(words, hearings, results, lexicon, looks).filter((e) => {
    const i = place.get(e.after);
    if (!out[i].settled || crossed.has(e.after) || e.score - more <= limits[e.kind]) return false;
    // One slip is one mark: an extra can be a part of the wrong word beside it, or the "wa" that was put before the next one.
    const [a, b] = [out[i], out[i + 1]];
    e.certain = e.score - more > limits[e.kind] + CERTAIN;
    return !(a.state === "wrong" && fold(a.heard).endsWith(e.heard)) && !(b?.state === "wrong" && fold(b.heard).startsWith(e.heard)) && !(b?.slip?.kind === "prefix" && e.heard.startsWith(b.slip.heard));
  });
  // What is left of a wrong word or of an extra can look like another first letter of the next word.
  chosen.forEach((c, i) => {
    if (c.at === 0 && ["letter", "close", "person", "front"].includes(c.kind) && (out[i - 1]?.state === "wrong" || extras.some((e) => e.after === words[i - 1]?.key))) out[i] = { key: out[i].key, state: "said", settled: true, heard: out[i].heard, time: out[i].time };
  });
  // What is said after the recitation is over is nobody's mistake.
  const over = hearings.map((h, k) => talkFrom(h, results[k], lexicon));
  if (over.length && over.every((at) => at < Infinity)) {
    const last = Math.max(...results.map((r, k) => r.words.findLastIndex((w) => w.to > w.from && w.from + w.to < 2 * over[k])));
    const since = hearings[0].time(over[0], over[0] + 1)[0];
    const before = extras.filter((e) => e.time[0] < since);
    if (before.length < extras.length || out.slice(last + 1).some((w) => w.slip || (w.settled && w.state !== "said"))) return { words: out.slice(0, last + 1), extras: before, now: words[last]?.key ?? null, notHeard };
  }
  return { words: out, extras, now: ahead.now, notHeard };
}
