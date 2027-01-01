/**
 * Fast recitation. The voice model mishears a fast reader, so it hears the recitation slowed down to a calm pace, without
 * changing the voice.
 */

/**
 * How many times slower than recited the hearings are that decide about mistakes, for a reader at this pace. Teachers
 * recite 6 to 8 sounds a second, fast reciters (hadr) 11 to 15.
 */
export const slowedFor = (pace) => Math.round(Math.max(1, Math.min(1.8, pace / 8)) * 20) / 20;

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

export function join(list) {
  const o = new Float32Array(list.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of list) {
    o.set(x, p);
    p += x.length;
  }
  return o;
}
