/**
 * Fast recitation. The voice model mishears a fast reader, so it hears the recitation slowed down to a calm pace, without
 * changing the voice.
 */

/** Teachers recite 6 to 8 sounds a second, fast reciters (hadr) 11 to 15. Up to this many the voice model hears well. */
const CALM = 9;
const SLOWEST = 1.8;
/**
 * How the seconds around a mark are heard again: so many times slower still, and with the voice so many times lower, which
 * slows it down as well. What the model mishears in one way it mostly hears right in another.
 */
export const AGAIN = [
  { slower: 1.15, lower: 1.08 },
  { slower: 1, lower: 0.88 },
];
const rounded = (x) => Math.round(x * 20) / 20;

/** How many times slower than recited the hearings are that decide about mistakes, for a reader at this pace. */
export const slowedFor = (pace) => rounded(Math.max(1, Math.min(SLOWEST, pace / CALM)));

/** So many sounds say well enough how fast somebody recites. */
const SURE = 80;
/** More than this takes too long to hear again for a small difference. */
const LONG = 400;

/**
 * Whether the hearings that decide should start over at another speed, now that the reader's pace is known better.
 * now, to: how many times slower than recited they are and would be. n: how many sounds were heard so far. The more was
 * said, the longer it takes to hear it again, most of all at the end (done), when somebody waits for the result.
 */
export function startOver(now, to, n, done) {
  if (to === 1 && now !== 1 && n > SURE && n < LONG && !done) return true; // a calm reader after all, and one hearing is there already
  const off = n <= SURE ? (done ? 0.15 : 0.3) : Math.max(done ? 0.2 : 0, Math.min(0.25, 0.12 * Math.sqrt(n / SURE)));
  return Math.abs(Math.log(now / to)) >= off;
}

/** Sounds a second, leaving out pauses and long madds. times: when each begins, in seconds. few: with fewer than this it can't be told, and is 0. */
export function paceOf(times, few = 15) {
  let n = 0;
  let s = 0;
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (d > 0.6) continue;
    n++;
    s += d;
  }
  return n < few || !s ? 0 : n / s;
}

const SIZE = 640; // 40 ms windows at 16 kHz, half overlapping
const HOP = SIZE / 2;
const SEEK = 160;
const win = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));

/** Slows audio down as it arrives, by overlap-add at the best-matching points. */
export class Slower {
  constructor(factor = 1) {
    this.factor = factor;
    this.x = new Float32Array(0); // audio not used up yet
    this.first = 0; // where x starts in all the audio pushed
    this.next = 0; // where the audio last given out continues
    this.want = 0; // where it would continue at an even pace
  }
  push(pcm) {
    if (this.factor === 1) return pcm;
    const x = new Float32Array(this.x.length + pcm.length);
    x.set(this.x);
    x.set(pcm, this.x.length);
    this.x = x;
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
    return join(out);
  }
  /** Everything still held back, as is. */
  rest() {
    const o = this.x.slice(this.next - this.first);
    this.first = this.next += o.length;
    this.x = new Float32Array(0);
    return o;
  }
}

const REACH = 32;
const FINE = 256;
/** The same sound played that much slower, which makes the voice lower. */
export function lowered(x, by) {
  if (by === 1) return x;
  const keep = 0.95 * Math.min(1, by); // what would be too high for 16 kHz is left out
  const filter = new Float32Array(REACH * FINE + 2); // from its middle outwards
  for (let i = 0; i < REACH * FINE; i++) {
    const a = (Math.PI * keep * i) / FINE;
    filter[i] = keep * (i ? Math.sin(a) / a : 1) * (0.5 + 0.5 * Math.cos((Math.PI * i) / (REACH * FINE)));
  }
  const out = new Float32Array(Math.round(x.length * by));
  for (let i = 0; i < out.length; i++) {
    const at = i / by;
    const last = Math.min(x.length - 1, Math.floor(at + REACH));
    let sum = 0;
    for (let k = Math.max(0, Math.ceil(at - REACH)); k <= last; k++) {
      const d = Math.abs(k - at) * FINE;
      const n = d | 0;
      sum += x[k] * (filter[n] + (d - n) * (filter[n + 1] - filter[n]));
    }
    out[i] = sum;
  }
  return out;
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
