// Sound as 32 bands of energy, every 10 ms, from 16 kHz audio.
export const BANDS = 32;
const WIN = 400, HOP = 160, FFT = 512, HALF = FFT / 2;
const win = Float32Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const cos = Float32Array.from({ length: HALF }, (_, i) => Math.cos((2 * Math.PI * i) / FFT)), sin = Float32Array.from({ length: HALF }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));
const rev = Uint16Array.from({ length: FFT }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r; });
const mel = (f) => 1127 * Math.log(1 + f / 700), edge = Array.from({ length: BANDS + 2 }, (_, i) => mel(60) + ((mel(7600) - mel(60)) * i) / (BANDS + 1));
const filters = Array.from({ length: BANDS }, (_, b) => { const k = [], w = []; for (let i = 1; i < HALF; i++) { const m = mel((i * 16000) / FFT), v = Math.min((m - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - m) / (edge[b + 2] - edge[b + 1])); if (v > 0) k.push(i), w.push(v); } return { k, w }; });
const re = new Float32Array(FFT), im = new Float32Array(FFT), pw = new Float32Array(HALF);
function frame(x, at, out, o) {
  re.fill(0); im.fill(0);
  for (let i = 0; i < WIN; i++) re[rev[i]] = (x[at + i] - 0.97 * (at + i ? x[at + i - 1] : 0)) * win[i];
  for (let n = 2; n <= FFT; n *= 2) for (let s = 0, h = n / 2, st = FFT / n; s < FFT; s += n) for (let k = 0; k < h; k++) {
    const c = cos[k * st], d = sin[k * st], a = s + k, b = a + h, p = re[b] * c - im[b] * d, q = re[b] * d + im[b] * c;
    re[b] = re[a] - p; im[b] = im[a] - q; re[a] += p; im[a] += q;
  }
  for (let i = 1; i < HALF; i++) pw[i] = re[i] * re[i] + im[i] * im[i];
  for (let b = 0; b < BANDS; b++) { const { k, w } = filters[b]; let e = 0; for (let i = 0; i < k.length; i++) e += w[i] * pw[k[i]]; out[o + b] = e; }
}
/** Energies of a whole clip, one row of BANDS for every 20 ms. */
export function bands(x) {
  const n = Math.floor((x.length - WIN) / HOP / 2), out = new Float32Array(Math.max(0, n) * BANDS), t = new Float32Array(BANDS * 2);
  for (let i = 0; i < n; i++) { frame(x, i * 2 * HOP, t, 0); frame(x, (i * 2 + 1) * HOP, t, BANDS); for (let b = 0; b < BANDS; b++) out[i * BANDS + b] = (t[b] + t[b + BANDS]) / 2; }
  return out;
}
/** The same as audio arrives. */
export class Bands {
  constructor() { this.rest = new Float32Array(0); }
  push(pcm) {
    const x = new Float32Array(this.rest.length + pcm.length); x.set(this.rest); x.set(pcm, this.rest.length);
    const from = this.begun ? 1 : 0, n = Math.max(0, Math.floor((x.length - from - WIN - HOP) / HOP / 2) + 1), y = from ? x.subarray(0) : x, out = new Float32Array(n * BANDS), t = new Float32Array(BANDS * 2);
    for (let i = 0; i < n; i++) { const at = from + i * 2 * HOP; frame(y, at, t, 0); frame(y, at + HOP, t, BANDS); for (let b = 0; b < BANDS; b++) out[i * BANDS + b] = (t[b] + t[b + BANDS]) / 2; }
    const used = from + n * 2 * HOP; if (n) { this.rest = x.slice(used - 1); this.begun = true; } else this.rest = x; // one sample kept for the filter
    return out;
  }
}
