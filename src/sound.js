/**
 * Judges a vowel by its sound alone: about a quarter of a second of audio, with no idea which word it is in.
 * The voice model learned from correct recitation and tends to write the vowel that belongs there; this can't.
 */
const BANDS = 20;
const HOP = 160;
const FFT = 512;
const STEPS = 10; // blocks of 3 frames (30 ms) per vowel
const FROM = -17; // first frame, counted from where the voice model placed the vowel
export const SIZE = BANDS * STEPS;

const win = Float32Array.from({ length: 400 }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 399));
const cos = Float32Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const sin = Float32Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));
const rev = Uint16Array.from({ length: FFT }, (_, i) => parseInt(i.toString(2).padStart(9, "0").split("").reverse().join(""), 2));
const mel = (f) => 1127 * Math.log(1 + f / 700);
const edge = Array.from({ length: BANDS + 2 }, (_, i) => mel(80) + ((mel(6500) - mel(80)) * i) / (BANDS + 1));
const filters = Array.from({ length: BANDS }, (_, b) => {
  const out = [];
  for (let k = 1; k < FFT / 2; k++) {
    const m = mel((k * 16000) / FFT);
    const w = Math.min((m - edge[b]) / (edge[b + 1] - edge[b]), (edge[b + 2] - m) / (edge[b + 2] - edge[b + 1]));
    if (w > 0) out.push([k, w]);
  }
  return out;
});
const re = new Float32Array(FFT);
const im = new Float32Array(FFT);
function frame(pcm, at, out) {
  re.fill(0);
  im.fill(0);
  for (let i = 0; i < 400; i++) re[rev[i]] = (pcm[at + i] - 0.97 * (pcm[at + i - 1] ?? 0)) * win[i];
  for (let n = 2; n <= FFT; n *= 2)
    for (let s = 0, h = n / 2, step = FFT / n; s < FFT; s += n)
      for (let k = 0; k < h; k++) {
        const c = cos[k * step], d = sin[k * step], a = s + k, b = a + h;
        const x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
  for (let b = 0; b < BANDS; b++) {
    let e = 1e-7;
    for (const [k, w] of filters[b]) e += w * (re[k] * re[k] + im[k] * im[k]);
    out.push(Math.log(e));
  }
}

/** The spectrum of a take, extended as audio arrives. */
export class Spectrum {
  constructor() {
    this.bands = [];
    this.rest = new Float32Array(0);
    this.sum = new Float64Array(BANDS);
    this.loud = 0;
  }
  push(pcm) {
    const x = new Float32Array(this.rest.length + pcm.length);
    x.set(this.rest);
    x.set(pcm, this.rest.length);
    let at = 0;
    for (; at + 400 <= x.length; at += HOP) {
      const n = this.bands.length;
      frame(x, at, this.bands);
      let e = 0;
      for (let b = 0; b < BANDS; b++) e += this.bands[n + b];
      if (e / BANDS > -9) {
        this.loud++;
        for (let b = 0; b < BANDS; b++) this.sum[b] += this.bands[n + b];
      }
    }
    this.rest = x.slice(at);
  }
  get frames() {
    return this.bands.length / BANDS;
  }
  /** The sound around a moment, evened out for the voice and microphone. */
  around(ms) {
    const f = Math.round(ms / 10) + FROM;
    if (f < 0 || f + STEPS * 3 > this.frames || !this.loud) return null;
    const out = new Float32Array(SIZE);
    for (let s = 0; s < STEPS; s++)
      for (let b = 0; b < BANDS; b++) {
        let v = 0;
        for (let i = 0; i < 3; i++) v += this.bands[(f + s * 3 + i) * BANDS + b];
        out[s * BANDS + b] = v / 3 - this.sum[b] / this.loud;
      }
    return out;
  }
}

/** Two-layer network. x: features; returns the log chance of a, i and u. */
export function judge(net, x) {
  const { h, w1, b1, w2, b2 } = net;
  const y = [b2[0], b2[1], b2[2]];
  for (let j = 0; j < h; j++) {
    let v = b1[j];
    for (let i = 0; i < SIZE; i++) v += w1[j * SIZE + i] * x[i];
    if (v > 0) for (let k = 0; k < 3; k++) y[k] += w2[k * h + j] * v;
  }
  const top = Math.max(...y);
  const z = top + Math.log(y.reduce((n, v) => n + Math.exp(v - top), 0));
  return y.map((v) => v - z);
}

/** Which heard sound stands for each sound of the expected word: an index into heard, or -1. */
export function align(form, heard) {
  const V = "aiuāīū";
  const n = form.length, m = heard.length;
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const cost = (a, b) => (a === b ? 0 : V.includes(a) === V.includes(b) ? 0.6 : 1.6);
  for (let i = 1; i <= n; i++) D[i][0] = i;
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
