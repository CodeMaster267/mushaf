/**
 * Listens for one changed vowel or letter inside a word that was otherwise said correctly, such as Malika for Maliki.
 * The voice model's best guess often hides such slips, because it learned from correct recitation. So this asks a
 * narrower question: over the sound of this word, is a version with one vowel or letter changed more likely than the
 * correct one, and by how much?
 */
import { PosteriorFrames } from "../node_modules/@tilawa/core/dist/engine/ctc.js";

const SHORT = "aiu";
const PAIRS = ["قك", "صس", "ضد", "طت", "حه", "عء", "ذز", "ثس", "ظذ", "خح", "ظض", "شس", "غخ"];
const swaps = new Map();
for (const p of PAIRS) for (const [a, b] of [p, p[1] + p[0]]) swaps.set(a, [...(swaps.get(a) ?? []), b]);

export class Listener {
  constructor(tokens) {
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

  get heard() {
    return this.sounds.map((s) => s.p).join("");
  }

  /** The likeliest single change to a word heard as sounds [from, to), or null. score > 0: likelier than the correct word. */
  slip(forms, from, to) {
    const S = this.sounds;
    const a = Math.max(0, from - 2);
    const b = Math.min(S.length, to + 2);
    if (b <= a) return null;
    const memo = `${from} ${to} ${b} ${forms[0]}`;
    if (this.memo.has(memo)) return this.memo.get(memo);
    const f0 = Math.max(this.frames.startFrame, S[a].start - 1);
    const f1 = Math.min(this.frames.endFrame, S[b - 1].end + 2);
    const before = S.slice(a, from).map((s) => this.id.get(s.p));
    const after = S.slice(to, b).map((s) => this.id.get(s.p));
    const cost = (text) => this.frames.nll([...before, ...[...text].map((c) => this.id.get(c)), ...after], f0, f1);
    const correct = Math.min(...forms.map(cost));
    const legal = new Set(forms);
    const best = { vowel: null, letter: null };
    for (const f of forms.slice(0, 3))
      [...f].forEach((c, i) => {
        const vowel = SHORT.includes(c);
        const others = vowel ? [...SHORT].filter((v) => v !== c) : (swaps.get(c) ?? []);
        for (const o of others) {
          const text = f.slice(0, i) + o + f.slice(i + 1);
          if (legal.has(text)) continue;
          const score = correct - cost(text);
          const kind = vowel ? "vowel" : "letter";
          if (!best[kind] || score > best[kind].score) best[kind] = { kind, score, at: i, last: i === f.length - 1, expected: c, heard: o, text };
        }
      });
    this.memo.set(memo, best);
    return best;
  }
}

const VOWELS = "aiuāīū";
/** Tilawa's pronunciation classes that mean a different vowel or letter was said, rather than a tajweed point. */
export const SLIP_CLASSES = ["short_vowel", "long_vowel", "consonant_h_ha", "consonant_ain_hamza", "consonant_sad_sin", "consonant_dad_dal", "consonant_ta_ta", "consonant_qaf_kaf", "consonant_dhal_zay", "consonant_tha_sin", "consonant_zha_dhal", "consonant_kha_ha", "consonant_shin_sin", "consonant_other"];

/**
 * Adds slips to the words `compare` accepted. tilawa: word key -> class, from Tilawa's own pronunciation events.
 * A word gets `slip: { kind, expected, heard }`, where heard is "" when an expected ending was not heard at all.
 */
export function markSlips(result, words, listener, tilawa) {
  result.words.forEach((w, i) => {
    if (w.state !== "said" || !w.settled) return;
    const forms = words[i].forms;
    const best = listener.slip(forms, w.from, w.to);
    const vowel = best?.vowel;
    const end = forms[0].at(-1);
    const S = listener.sounds;
    const runsOn = S[w.to] && (S[w.to].start - S[w.to - 1].end) * 40 < 400; // a vowel is rightly dropped before a pause
    const own = tilawa.get(w.key);
    if (vowel && vowel.score > -1) w.slip = vowel;
    else if ("aiu".includes(end) && !VOWELS.includes(w.heard.at(-1)) && runsOn && vowel?.score > -9) w.slip = { kind: "vowel", expected: end, heard: "", last: true };
    else if (best?.letter && best.letter.score > 0) w.slip = best.letter;
    else if (own) w.slip = own.includes("vowel") && vowel ? { ...vowel, unsure: true } : { kind: own.includes("vowel") ? "vowel" : "letter", unsure: true };
  });
  return result;
}
