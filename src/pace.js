/**
 * How fast someone is reciting, and the same recitation at an ordinary pace. The voice model learned from unhurried
 * recitation, so a fast reader is slowed down for it, without changing the voice. Ordinary recitation is left untouched.
 */

/** Sounds per second while reading, leaving out pauses. 0 until enough was heard to tell. */
export function pace(sounds, last = Infinity) {
  let n = 0;
  let frames = 0;
  for (let i = sounds.length - 1; i > 0 && n < last; i--) {
    const d = sounds[i].start - sounds[i - 1].start;
    if (d > 25) continue; // a second or more: a pause or a long madd
    n++;
    frames += d;
  }
  return n < 12 ? 0 : n / (frames * 0.04);
}

const SIZE = 640; // 40 ms windows at 16 kHz, half overlapping
const HOP = SIZE / 2;
const SEEK = 160;
const win = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));

/** The same voice r times slower (r > 1), by overlap-add at the best-matching points. */
export function slower(x, r) {
  if (r === 1) return x;
  const out = new Float32Array(Math.floor(x.length * r) + SIZE);
  let prev = 0;
  for (let o = 0, k = 0; ; o += HOP, k++) {
    const want = Math.round(o / r);
    if (want + SIZE + SEEK >= x.length) return out.subarray(0, o);
    let best = want;
    if (k) {
      const next = prev + HOP;
      let top = -Infinity;
      for (let p = Math.max(0, want - SEEK); p <= want + SEEK; p += 2) {
        let c = 0;
        let e = 1e-6;
        for (let i = 0; i < HOP; i += 4) {
          c += x[p + i] * x[next + i];
          e += x[p + i] * x[p + i];
        }
        c /= Math.sqrt(e);
        if (c > top) [top, best] = [c, p];
      }
    }
    for (let i = 0; i < SIZE; i++) out[o + i] += x[best + i] * win[i];
    prev = best;
  }
}
