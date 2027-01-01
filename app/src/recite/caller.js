// "Help, two": hears when someone who's stuck asks for the next words, and keeps what's said to the app, and what the app says back, out of the recitation.
import { Bands, BANDS as B } from "./mel.js";
import { EVERY, T, judge, level, unpack } from "./ears.js";
let net;
const load = () => (net ??= fetch("help.bin").then(async (r) => { if (!r.ok) throw Error(r.status); return unpack(await r.arrayBuffer()); }).catch((e) => { net = null; throw e; }));
const LOOK = 0.95, TAIL = 0.3; // seconds: how far back a word that was just heard began, and how long a room goes on sounding

/** Turns "how sure" into words heard. */
export class Decide {
  constructor(o = {}) { Object.assign(this, { help: 0.4, maybe: 0.15, num: 0.35, alone: 0.5, wait: 40, near: 16, n: 0, off: 0, asked: -1e9, hinted: -1e9, last: [], peak: [0, 0, 0], hold: 0, up: false }, o); }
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

export class Caller {
  constructor(say) { Object.assign(this, { say, open: false, bands: new Bands(), rows: new Float32Array(0), n: 0, gone: [], from: null, resting: false, decide: new Decide() }); load().then((x) => (this.net = x)).catch(() => {}); }
  get now() { return this.n / 16000; }
  /** Takes 16 kHz audio. Returns whether it may be recitation. */
  hear(pcm) {
    if (this.resting) { if (this.until && performance.now() > this.until) this.resting = false; else return false; }
    this.n += pcm.length; if (!this.net) return true;
    const b = this.bands.push(pcm), r = new Float32Array(this.rows.length + b.length); r.set(this.rows); r.set(b, this.rows.length); let at = 0;
    for (; r.length - at >= T * B; at += EVERY * B) { const x = this.decide.push(judge(this.net, level(r, at)), this.open); if (x) this.heard(x); if (this.resting) break; }
    this.rows = this.resting ? new Float32Array(0) : r.slice(at); return !this.resting;
  }
  heard(x) {
    const t = Math.max(0, this.now - LOOK);
    if (x.help) { this.from = t; this.gone.push([t, this.now + 0.1]); } else this.gone.push([this.from != null && this.now - this.from < 8 ? this.from : t, this.now]);
    this.say(x);
  }
  rest(on) {
    if (on) { this.resting = true; this.until = 0; this.from = null; this.bands = new Bands(); this.rows = new Float32Array(0); this.decide = new Decide(); } else this.until = performance.now() + TAIL * 1000;
  }
  /** Whether something heard at this second was recited. */
  counts(t) { return !this.gone.some(([a, z]) => t >= a && t < z); }
}
