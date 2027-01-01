// Listens for "help" and then "one", "two" or "three", all on the phone. A small network made only for these four words:
// it looks at the last second of sound ten times a second and says how sure it is of each. How it was made: README.
import { Bands, BANDS as B } from "./mel.js";
export const T = 50, EVERY = 5; // steps of 20 ms: how much it looks at, and how often
const LAYERS = [[B, 64, 5], [64, 64, 3], 0, [64, 96, 3], [96, 96, 3], 0, [96, 112, 3], [112, 112, 3]];

/** Unpacks the weights: for each layer a scale and an offset per output as 32-bit numbers, then its weights as bytes. */
export function unpack(buf) {
  const out = []; let p = 0; const v = new DataView(buf), floats = (n) => { const f = Float32Array.from({ length: n }, (_, i) => v.getFloat32(p + i * 4, true)); p += n * 4; return f; };
  for (const l of [...LAYERS, [224, 4, 1]]) { if (!l) { out.push(0); continue; } const [a, b, k] = l, s = floats(b), off = floats(b), q = new Int8Array(buf, p, a * b * k), w = new Float32Array(a * b * k); p += w.length; for (let o = 0, i = 0; o < b; o++) for (let j = 0; j < a * k; j++, i++) w[i] = q[i] * s[o]; out.push({ a, b, k, w, off }); }
  if (p !== buf.byteLength) throw Error("wrong size"); return out;
}
/** x: T rows of B levels. Returns how sure it is of help, one, two and three, each 0 to 1. */
export function judge(net, x) {
  let n = T, cur = x, d = B;
  for (const l of net.slice(0, -1)) {
    if (!l) { const m = n >> 1, y = new Float32Array(m * d); for (let t = 0; t < m; t++) for (let c = 0; c < d; c++) y[t * d + c] = Math.max(cur[2 * t * d + c], cur[(2 * t + 1) * d + c]); cur = y; n = m; continue; }
    const { a, b, k, w, off } = l, half = k >> 1, y = new Float32Array(n * b);
    for (let t = 0; t < n; t++) { const from = Math.max(0, half - t), to = Math.min(k, n + half - t), base = (t - half) * a; for (let o = 0; o < b; o++) { let v = off[o]; const row = o * k * a; for (let i = from * a, z = to * a; i < z; i++) v += w[row + i] * cur[base + i]; if (v > 0) y[t * b + o] = v; } }
    cur = y; d = b;
  }
  const f = new Float32Array(2 * d); for (let c = 0; c < d; c++) { let m = -Infinity, s = 0; for (let t = 0; t < n; t++) { const v = cur[t * d + c]; if (v > m) m = v; s += v; } f[c] = m; f[d + c] = s / n; }
  const { w, off } = net.at(-1); return [0, 1, 2, 3].map((o) => { let v = off[o]; for (let i = 0; i < 2 * d; i++) v += w[o * 2 * d + i] * f[i]; return 1 / (1 + Math.exp(-v)); });
}
/** Levels inside a window against its loudest spot, so that volume doesn't matter. */
export function level(P, from = 0, out = new Float32Array(T * B)) { let m = 1e-9; for (let i = 0; i < T * B; i++) if (P[from + i] > m) m = P[from + i]; const top = Math.log(m); for (let i = 0; i < T * B; i++) out[i] = Math.max(-9, Math.log(P[from + i] + 1e-12) - top) / 3 + 1.5; return out; }
