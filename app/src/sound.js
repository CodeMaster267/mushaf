// Short sounds: the beep at a mistake, and a few words from a reciter for someone who's stuck.
import { late } from "./tick.js";
let own, lent, stale = false;
// On an iPhone a sound output that was made before the app went to the background can stay silent afterwards, so the next tap makes a new one.
document.addEventListener("visibilitychange", () => { if (document.hidden) stale = true; });
/** Has to run inside a tap once, or iPhone keeps the sound off. */
export function ready() { try { if (stale && own) { own.close().catch(() => {}); own = null; } stale = false; own ??= new (window.AudioContext || window.webkitAudioContext)(); if (own.state !== "running") own.resume().catch(() => {}); } catch {} }
/** While the microphone is on, sound goes out through its own context: a second one can crackle on iPhone. */
export const lend = (c) => (lent = c);
export const context = () => (lent && lent.state !== "closed" ? lent : own);

export function beep() {
  ready(); const c = context(); if (!c) return;
  const go = () => { const t = c.currentTime + 0.01, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.006); g.gain.setValueAtTime(0.32, t + 0.07); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); g.connect(c.destination); for (const [f, v] of [[988, 1], [1976, 0.22]]) { const o = c.createOscillator(), h = c.createGain(); o.frequency.value = f; h.gain.value = v; o.connect(h).connect(g); o.start(t); o.stop(t + 0.21); } };
  c.state === "running" ? go() : c.resume().then(go).catch(() => {});
}

const held = new Map(); // the last few ayahs, decoded
export function fetched(url) {
  if (!held.has(url)) { held.set(url, (async () => { const r = await fetch(url); if (!r.ok) throw Error(r.status); return context().decodeAudioData(await r.arrayBuffer()); })().catch((e) => { held.delete(url); throw e; })); while (held.size > 4) held.delete(held.keys().next().value); }
  return held.get(url);
}
/** Plays stretches one after another: [{url, from, to}], in seconds. wanted: asked just before it starts, since loading can take a while. Returns {start: when each begins, in ms, done, stop}. */
export async function stretch(list, wanted = () => true) {
  const c = context(), got = await Promise.all(list.map((x) => fetched(x.url))), off = await late(); if (c.state !== "running") await c.resume(); if (!wanted()) throw Error("late");
  let t = c.currentTime + 0.03, last; const t0 = t, start = [], all = [];
  for (const [i, x] of list.entries()) {
    const from = Math.max(0, x.from + off), long = Math.min(x.to + off, got[i].duration) - from, s = c.createBufferSource(), g = c.createGain(); if (!(long > 0)) throw Error("no sound");
    s.buffer = got[i]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(x.gain ?? 1, t + 0.02); g.gain.setValueAtTime(x.gain ?? 1, t + long - 0.04); g.gain.linearRampToValueAtTime(0, t + long);
    s.connect(g).connect(c.destination); s.start(t, from, long); all.push(s); start.push((t - t0) * 1000); t += long + 0.12; last = s;
  }
  return { start, done: new Promise((r) => { last.onended = r; setTimeout(r, (t - c.currentTime) * 1000 + 1500); }), stop: () => all.forEach((s) => { try { s.stop(); } catch {} }) };
}
