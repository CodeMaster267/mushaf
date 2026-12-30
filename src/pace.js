/**
 * Fast recitation. The voice model learned from unhurried recitation and mishears a fast reader, so fast recitation is
 * slowed down for it, without changing the voice. Ordinary recitation passes through untouched, sample for sample.
 */

/** Sounds per second. Teachers' recordings run at 6 to 8, fast recitation (hadr) at 11 to 15. */
const FAST = 9.5;
const round = (x) => Math.round(x * 10) / 10;

/** How much slower a reader at this pace should be heard. 1: as is. */
export const factorFor = (pace) => (pace < FAST ? 1 : Math.min(1.8, round(pace / 8)));
/** The same for listening again afterwards: slower still, so that the two make different errors. */
export const secondFactor = (pace) => (pace < FAST ? 1 : Math.min(2.5, round(pace / 5.7)));

/** Keeps only the mistakes of the second listening that the first one marked too. */
export function agree(second, first) {
  const at = new Map(first.words.map((w, i) => [w.key, i]));
  const marked = (w) => w && w.settled && (w.state !== "said" || w.slip);
  const near = (key, test) => [-1, 0, 1].some((d) => test(first.words[at.get(key) + d]));
  const words = second.words.map((w) => {
    if (w.state === "said" && !w.slip) return w;
    if (marked(first.words[at.get(w.key)])) return w;
    const { slip, ...rest } = w;
    return { ...rest, state: "said" };
  });
  const extras = second.extras.filter((e) => near(e.after, (w) => w && (marked(w) || first.extras.some((x) => x.after === w.key))));
  return { words, extras };
}

/** Sounds per second over the last sounds, leaving out pauses and long madds. times: seconds. 0: too few to tell. */
export function paceOf(times, last = Infinity) {
  let n = 0;
  let s = 0;
  for (let i = times.length - 1; i > 0 && n < last; i--) {
    const d = times[i] - times[i - 1];
    if (d > 0.6) continue;
    n++;
    s += d;
  }
  return n < 15 || !s ? 0 : n / s;
}

const SIZE = 640; // 40 ms windows at 16 kHz, half overlapping
const HOP = SIZE / 2;
const SEEK = 160;
const win = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));

/** Slows audio down as it arrives, by overlap-add at the best-matching points. */
export class Slower {
  constructor(factor = 1) {
    this.x = new Float32Array(0); // audio not used up yet
    this.first = 0; // where x starts in all the audio pushed
    this.sent = 0; // samples given out
    this.next = 0; // where the audio last given out continues, in all the audio pushed
    this.turns = []; // { out, in, factor }: from `out` samples given out, which continue at `in`
    this.set(factor);
  }
  set(factor) {
    if (factor === this.factor) return;
    this.factor = factor;
    this.want = this.next;
    this.turns.push({ out: this.sent, in: this.next, factor });
  }
  push(pcm) {
    if (this.factor === 1 && !this.x.length && this.next === this.first) {
      this.first += pcm.length;
      this.next = this.first;
      this.sent += pcm.length;
      return pcm;
    }
    const x = new Float32Array(this.x.length + pcm.length);
    x.set(this.x);
    x.set(pcm, this.x.length);
    this.x = x;
    if (this.factor === 1) return this.rest();
    const out = [];
    // Each step fades from what was just given out into the best match near the wanted place, half a window long.
    for (; Math.max(this.want + SEEK, this.next) - this.first + HOP <= x.length; this.want += HOP / this.factor) {
      const a = this.next - this.first;
      const w = Math.round(this.want) - this.first;
      let best = a;
      let top = -Infinity;
      for (let p = Math.max(0, w - SEEK); p <= w + SEEK; p += 2) {
        let c = 0;
        let e = 1e-6;
        for (let i = 0; i < HOP; i += 4) {
          c += x[p + i] * x[a + i];
          e += x[p + i] * x[p + i];
        }
        c /= Math.sqrt(e);
        if (c > top) [top, best] = [c, p];
      }
      const o = new Float32Array(HOP);
      for (let i = 0; i < HOP; i++) o[i] = x[a + i] * win[HOP + i] + x[best + i] * win[i];
      out.push(o);
      this.next = this.first + best + HOP;
    }
    const drop = Math.max(0, Math.min(this.next, Math.round(this.want) - SEEK) - this.first);
    this.x = x.slice(drop);
    this.first += drop;
    this.sent += out.length * HOP;
    return join(out);
  }
  /** Everything still held back, as is. */
  rest() {
    const o = this.x.slice(this.next - this.first);
    this.first = this.next += o.length;
    this.x = new Float32Array(0);
    this.sent += o.length;
    return o;
  }
  /** Seconds into the original audio, from seconds into what was given out. */
  time(s) {
    const t = this.turns.findLast((t) => t.out <= s * 16000) ?? this.turns[0];
    return (t.in + (s * 16000 - t.out) / t.factor) / 16000;
  }
}

export function join(list) {
  const o = new Float32Array(list.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of list) {
    o.set(x, p);
    p += x.length;
  }
  return o;
}

export function slower(pcm, factor) {
  const s = new Slower(factor);
  return join([s.push(pcm), s.rest()]);
}

/** Follows the reader's pace and slows the audio for the voice model when needed. */
export class Pacer extends Slower {
  /** sounds: everything the voice model heard so far, placed in the audio given out. */
  follow(sounds) {
    const from = this.turns.at(-1).out / 640 + 5;
    const fresh = sounds.slice(-40).filter((s) => s.start > from);
    const p = paceOf(fresh.map((s) => this.time(s.start * 0.04)));
    if (!p) return;
    const f = factorFor(p);
    if ((f === 1 && this.factor > 1 && p < FAST - 1) || (f > 1 && Math.abs(f - this.factor) > 0.25)) this.set(f);
  }
  /** Pace of the whole recitation. */
  overall(sounds) {
    return paceOf(sounds.map((s) => this.time(s.start * 0.04)));
  }
}
