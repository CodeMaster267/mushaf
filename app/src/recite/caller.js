// "Help, two": hears when someone who's stuck asks for the next words, and keeps what's said to the app, and what the app says back, out of the recitation.
import { Bands, BANDS as B } from "./mel.js";
import { EVERY, T, judge, level, unpack } from "./ears.js";
let net;
const load = () => (net ??= fetch("help.bin").then(async (r) => { if (!r.ok) throw Error(r.status); return unpack(await r.arrayBuffer()); }).catch((e) => { net = null; throw e; }));
const LOOK = 0.95, TAIL = 0.3; // seconds: how far back a word that was just heard began, and how long a room goes on sounding

/** Turns "how sure" into words heard. */
export class Decide {
  constructor(o = {}) { Object.assign(this, { help: 0.4, maybe: 0.15, num: 0.25, alone: 0.5, wait: 40, near: 16, n: 0, off: 0, asked: -1e9, hinted: -1e9, last: [], peak: [0, 0, 0], hold: 0, up: false }, o); }
  /** One look, every 100 ms. open: a number on its own counts. Returns {help: true}, {words: n} or null. */
  push(p, open) {
    this.last.push(p); if (this.last.length > 3) this.last.shift(); this.n++; if (this.off > 0) { this.off--; return null; } // the same words are still in view
    const s = [0, 1, 2, 3].map((k) => this.last.reduce((a, v) => a + v[k], 0) / 3); let out = null;
    if (s[0] >= this.help) { if (!this.up) out = { help: true }; this.up = true; this.asked = this.n; } else if (s[0] < this.maybe) this.up = false;
    if (s[0] >= this.maybe) this.hinted = this.n;
    const sure = open || this.n - this.asked <= this.wait, hint = this.n - this.hinted <= this.near; if (!sure && !hint) { this.peak = [0, 0, 0]; this.hold = 0; return out; }
    const q = s.slice(1), now = Math.max(...q), top = Math.max(...this.peak); q.forEach((v, i) => (this.peak[i] = Math.max(this.peak[i], v)));
    if (top < (sure ? this.num : this.alone) || !(now < top - 0.02 || this.hold++ >= 3)) return out;
    const words = this.peak.indexOf(Math.max(...this.peak)) + 1; this.clear(); this.up = true; this.off = 12; return { words };
  }
  clear() { this.asked = this.hinted = -1e9; this.last = []; this.peak = [0, 0, 0]; this.hold = 0; }
}

/** Whether the word heard at step `at` stood on its own: 0.4 s of quiet before it and 0.5 s after. Someone who's stuck has stopped, and a wrong "help" comes in the middle of recitation. e: how loud every 20 ms was, up to now. */
export function apart(e, at) {
  let p = Math.max(0, at - 50); for (let i = p; i < at; i++) if (e[i] > e[p]) p = i;
  const low = Math.max(e[p] * 0.06, 4 * [...e].sort((a, b) => a - b)[(e.length * 0.05) | 0]), edge = (d, n) => { for (let i = p, q = 0; i < e.length; i += d) { if (i < 0) return 0; q = e[i] < low ? q + 1 : 0; if (q >= n) return i - d * (n - 1); } return Infinity; };
  return edge(1, 25) - edge(-1, 20) <= 45;
}

export class Caller {
  constructor(say) { Object.assign(this, { say, open: false, bands: new Bands(), rows: new Float32Array(0), loud: [], maybe: null, n: 0, gone: [], from: null, resting: false, decide: new Decide() }); load().then((x) => (this.net = x)).catch(() => {}); }
  get now() { return this.n / 16000; }
  /** Takes 16 kHz audio. Returns whether it may be recitation. */
  hear(pcm) {
    if (this.resting) { if (this.until && performance.now() > this.until) this.resting = false; else return false; }
    this.n += pcm.length; if (!this.net) return true;
    const b = this.bands.push(pcm), r = new Float32Array(this.rows.length + b.length); r.set(this.rows); r.set(b, this.rows.length); let at = 0;
    for (let i = 0; i < b.length; i += B) { let e = 0; for (let k = 0; k < B; k++) e += b[i + k]; this.loud.push(e); if (this.maybe) this.maybe.ago++; }
    if (this.loud.length > 225) this.loud = this.loud.slice(-225);
    for (; r.length - at >= T * B; at += EVERY * B) { const x = this.decide.push(judge(this.net, level(r, at)), this.open); if (x) this.heard(x); if (this.resting) break; }
    this.rows = this.resting ? new Float32Array(0) : r.slice(at); if (this.maybe && !this.resting) this.settle(); return !this.resting;
  }
  heard(x) {
    const t = Math.max(0, this.now - LOOK);
    if (x.help) { const part = [t, this.now + 0.1]; this.from = t; this.gone.push(part); this.maybe = { part, ago: 0 }; return; } // asks back once it's sure that nobody was reciting
    this.gone.push([this.from != null && this.now - this.from < 8 ? this.from : t, this.now]); this.maybe = null; this.say(x);
  }
  settle() {
    const { part, ago } = this.maybe; if (apart(this.loud, this.loud.length - ago)) { this.maybe = null; this.say({ help: true }); } else if (ago > 80) { this.maybe = null; this.from = null; this.gone.splice(this.gone.indexOf(part), 1); } // it was recitation
  }
  rest(on) {
    if (on) { this.resting = true; this.until = 0; this.from = this.maybe = null; this.loud = []; this.bands = new Bands(); this.rows = new Float32Array(0); this.decide = new Decide(); } else this.until = performance.now() + TAIL * 1000;
  }
  /** Whether something heard at this second was recited. */
  counts(t) { return !this.gone.some(([a, z]) => t >= a && t < z); }
}
