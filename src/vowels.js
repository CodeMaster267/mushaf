/**
 * Listens for one changed vowel or letter inside a word that was otherwise said correctly, such as Malika for Maliki.
 * The voice model's best guess often hides such slips, because it learned from correct recitation. So this asks a
 * narrower question: over the sound of this word, is a version with one vowel or letter changed more likely than the
 * correct one, and by how much?
 */
import { PosteriorFrames } from "../node_modules/@tilawa/core/dist/engine/ctc.js";
import { fold } from "./compare.js";
import { Spectrum, align, judge } from "./sound.js";

const SHORT = "aiu";
const VOWELS = "aiuāīū";
const LETTERS = "ءبتثجحخدذرزسشصضطظعغفقكلمنهوي";
const NEAR = new Set(["قك", "صس", "ضد", "طت", "حه", "عء", "ذز", "ثس", "ظذ", "خح", "ظض", "شس", "غخ"].flatMap((p) => [p, p[1] + p[0]]));
// Letters that are easily misheard for one another. Saying one for the other is only marked when it was very clear.
const CLOSE = new Set(["ثتفس", "ذزدظنل", "خقغحه", "صضسزظ", "دتط", "فب", "من", "ءوه"].flatMap((g) => [...g].flatMap((a) => [...g].filter((b) => b !== a).map((b) => a + b))));
// The same letter in another colouring counts as that letter.
const PLAIN = { ɫ: "ل", ʀ: "ر", ŋ: "ن", ɱ: "م", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د" };

/** Every version of a word with one sound changed: [kind, position, the sound now, the whole word]. */
function* changes(f) {
  for (let i = 0; i < f.length; i++) {
    const c = f[i];
    const put = (o) => f.slice(0, i) + o + f.slice(i + 1);
    if (VOWELS.includes(c)) {
      if (SHORT.includes(c)) for (const v of SHORT) if (v !== c) yield ["vowel", i, v, put(v)];
      continue;
    }
    const plain = PLAIN[c] ?? c;
    for (const o of LETTERS) if (o !== plain && !NEAR.has(plain + o)) yield [CLOSE.has(plain + o) ? "close" : "letter", i, o, put(o)];
    if (f.length > 2) yield ["dropped", i, "", put("")];
  }
  // "Wa" and "fa" are easily added or left out.
  if (/^[وف]a/.test(f) && f.length > 4) yield ["dropped", 0, "", f.slice(2)];
  else for (const o of ["وa", "فa"]) yield ["prefix", 0, o, o + f];
}

export class Listener {
  /** net: the vowel judge of sound.js, or nothing to go by the voice model alone. */
  constructor(tokens, net) {
    this.net = net;
    this.spectrum = new Spectrum();
    this.id = new Map([...tokens].map((t, i) => [t, i + 1]));
    this.frames = new PosteriorFrames(this.id.size);
    this.sounds = [];
    this.chunks = 0;
    this.memo = new Map();
  }

  /** Takes the evidence chunks of a session; chunks already taken are skipped. */
  take(evidence) {
    for (; this.chunks < evidence.length; this.chunks++) {
      const e = evidence[this.chunks];
      if (e.posteriors) this.frames.append(e.posteriors);
      this.sounds.push(...e.phonemes.filter((p) => p.p !== "§"));
    }
  }

  /** Takes the audio of the session, 16 kHz. */
  hear(pcm) {
    this.spectrum.push(pcm);
  }

  get heard() {
    return this.sounds.map((s) => s.p).join("");
  }

  /** The likeliest single change to a word heard as sounds [from, to), or null. score > 0: likelier than the correct word. */
  slip(forms, from, to, base = forms[0]) {
    const S = this.sounds;
    const a = Math.max(0, from - 2);
    const b = Math.min(S.length, to + 2);
    if (b <= a) return null;
    const memo = `${from} ${to} ${b} ${base} ${forms[0]}`;
    if (this.memo.has(memo)) return this.memo.get(memo);
    const f0 = Math.max(this.frames.startFrame, S[a].start - 1);
    const f1 = Math.min(this.frames.endFrame, S[b - 1].end + 2);
    const before = S.slice(a, from).map((s) => this.id.get(s.p));
    const after = S.slice(to, b).map((s) => this.id.get(s.p));
    const cost = (text) => this.frames.nll([...before, ...[...text].map((c) => this.id.get(c)), ...after], f0, f1);
    const correct = Math.min(...forms.map(cost));
    const legal = new Set(forms);
    const best = { vowels: [] };
    for (const f of forms.slice(0, 3))
      for (const [kind, at, heard, text] of changes(f)) {
        if (legal.has(text)) continue;
        const score = correct - cost(text);
        if (kind === "vowel" && f === base) best.vowels.push({ at, heard, score });
        if (!best[kind] || score > best[kind].score) best[kind] = { kind, score, at, last: at === f.length - 1, expected: PLAIN[f[at]] ?? f[at], heard, text };
      }
    this.memo.set(memo, best);
    return best;
  }

  /** How much better the sounds the voice model wrote down fit than the word itself. Small when it was unsure. */
  margin(forms, from, to) {
    const S = this.sounds;
    const a = Math.max(0, from - 2);
    const b = Math.min(S.length, to + 2);
    const ids = (x, y) => S.slice(x, y).map((s) => this.id.get(s.p));
    const cost = (mid) => this.frames.nll([...ids(a, from), ...mid, ...ids(to, b)], Math.max(this.frames.startFrame, S[a].start - 1), Math.min(this.frames.endFrame, S[b - 1].end + 2));
    return Math.min(...forms.map((f) => cost([...f].map((c) => this.id.get(c))))) - cost(ids(from, to));
  }

  /**
   * Every short vowel of a word that could be another one: { at, heard, e, a, silent }. e: how much better the change
   * fits the voice model; a: how much better it fits the bare sound; silent: the voice model heard no vowel there.
   */
  vowels(form, from, to, best) {
    const S = this.sounds;
    const where = align(form, S.slice(from, to).map((s) => s.p));
    const out = [];
    for (const { at, heard, score } of best.vowels) {
      const j = where[at];
      const silent = j < 0 || !VOWELS.includes(S[from + j].p);
      if (silent && at < form.length - 1) continue;
      // Two short vowels in a row can't be Arabic: the first is what was said, the second what the voice model expected.
      const twice = !silent && j > 0 && S[from + j].p === form[at] && S[from + j - 1].p === heard;
      const x = this.net && this.spectrum.around(silent ? S[to - 1].start * 40 + 80 : S[from + j - twice].start * 40);
      const y = x && judge(this.net, x);
      out.push({ at, heard, silent, e: score, a: y ? y[SHORT.indexOf(heard)] - y[SHORT.indexOf(form[at])] : 0 });
    }
    return out;
  }
}

/** The one pronunciation class of Tilawa that matters for memorization. The others are tajweed. */
export const SLIP_CLASSES = ["short_vowel"];

/** Below this the voice model wasn't sure it heard another word, so the reader gets the benefit of the doubt. */
const UNSURE = 8;
/** Beginnings of a verb that change who does it: naʿbudu, yaʿbudu, taʿbudu, aʿbudu. */
const PERSON = "ءنيت";

/** The voice model can write the beginning it heard next to the one it expected, as in "nayaʿbudu". Returns the first. */
function bothPersons(form, heard) {
  const c = heard?.[2];
  if (!PERSON.includes(form[0]) || !PERSON.includes(c ?? " ") || c === form[0] || heard[0] !== form[0]) return "";
  return "aiu".includes(heard[1]) && "aiu".includes(heard[3]) && heard.slice(4) === fold(form).slice(2) ? c : "";
}

/**
 * Adds slips to the words `compare` accepted. tilawa: word key -> class, from Tilawa's own pronunciation events.
 * A word gets `slip: { kind, expected, heard }`, where heard is "" when an expected ending was not heard at all.
 */
export function markSlips(result, words, listener, tilawa) {
  const S = listener.sounds;
  result.words.forEach((w, i) => {
    const forms = words[i].forms;
    if (w.state === "wrong" && w.settled) {
      const margin = listener.margin(forms, w.from, w.to);
      if (globalThis.L) w.raw = { margin, sites: [] };
      if (margin < UNSURE) w.state = "said";
      return;
    }
    if (w.state !== "said" || !w.settled) return;
    const runsOn = S[w.to] && (S[w.to].start - S[w.to - 1].end) * 40 < 400; // a vowel is rightly dropped before a pause
    const form = (!runsOn && forms.find((f) => fold(f) === w.heard)) || forms[0];
    const best = listener.slip(forms, w.from, w.to, form);
    if (!best) return;
    const vowels = listener.vowels(form, w.from, w.to, best).filter((v) => runsOn || !v.silent);
    const fit = (v) => v.a + 0.5 * v.e;
    const vowel = vowels.sort((x, y) => fit(y) - fit(x))[0];
    const { letter, close, dropped, prefix } = best;
    const person = letter?.at === 0 && PERSON.includes(letter.expected) && PERSON.includes(letter.heard);
    const change = [letter, close, i === 0 && dropped?.at === 0 ? null : dropped, prefix].filter((b) => b?.score > (b === letter ? (person ? 0.3 : 3) : b === close ? 8 : 4)).sort((x, y) => y.score - x.score)[0];
    if (globalThis.L) w.raw = { ...best, sites: vowels, runsOn, own: tilawa.get(w.key) };
    const twice = bothPersons(form, w.heard);
    if (twice) w.slip = { kind: "letter", at: 0, expected: form[0], heard: twice };
    else if (change) w.slip = { ...change, kind: "letter" };
    else if (vowel && fit(vowel) > (vowel.silent ? 0 : 0.5)) w.slip = { kind: "vowel", expected: form[vowel.at], heard: vowel.heard, last: vowel.at === form.length - 1 };
    else if (tilawa.has(w.key)) w.slip = { kind: "vowel", unsure: true };
  });
  return result;
}
