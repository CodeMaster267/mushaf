// One recitation: microphone in, judged words out.
import { load, prepare } from "./engine.js";
import { Listener, SLIP_CLASSES } from "./vowels.js";
import { net } from "./net.js";
import { Passage } from "./passage.js";
export { describe, Passage } from "./passage.js";
export { reference } from "./engine.js";

/** page(n) loads a page. onChange(passage) runs after every check. Returns {stop} at once; stop() gives the finished passage, or null. */
export function recite({ start, layout, first, count, page, onStatus, onLive, onLevel, onChange, onError, feed }) {
  const prepared = feed ? null : prepare(); // has to happen inside the tap on iPhone
  let mic, session, listener, passage, timer, over = false, adding;
  const noted = new Map(), voice = new Voice();
  const more = () => (adding ??= (async () => { try { while (passage.wantsMore && (passage.lastPage ?? first - 1) < count) passage.add(await page((passage.lastPage ?? first - 1) + 1)); } finally { adding = null; } })());
  const check = (done) => { listener.take(session.evidence()); passage.check(listener, noted, done); onChange(passage); if (passage.wantsMore) more().catch(() => {}); };
  const release = () => { try { prepared?.release(); } catch {} };
  const fail = (e) => { if (over) return; over = true; clearInterval(timer); if (mic) mic.stop().catch(() => {}); else release(); onError(e); };
  const begun = (async () => {
    const { tilawa, tokens, forms } = await load((t) => !over && onStatus(t)); if (over) return;
    passage = new Passage(layout, forms, start); await more(); if (over) return;
    const end = passage.words.at(-1), [s, a] = start;
    session = tilawa.startMemorization({ from: { surah: s, ayah: a }, to: { surah: end.s, ayah: end.a } }, { confirm: { after: "next-word" }, pronunciation: { classes: SLIP_CLASSES } });
    listener = new Listener(tokens, net);
    session.subscribe((e) => { if (e.type === "checker" && e.state === "confirmed" && SLIP_CLASSES.includes(e.errorClass)) noted.set(`${e.location.surah}:${e.location.ayah}:${e.location.word}`, e.errorClass); });
    session.onAudio((pcm) => { listener.hear(pcm); voice.push(pcm); });
    if (feed) { onLive(); await feed(session, () => over || check()); return; }
    mic = await tilawa.listen(session, { prepared, onLevel, onError: fail });
    if (over) { await mic.stop(); return; }
    onLive(); timer = setInterval(() => { try { check(); } catch (e) { fail(e); } }, 600);
  })().catch(fail);
  return {
    async stop() {
      if (over) return null; over = true; clearInterval(timer);
      if (!session) { release(); return null; }
      try { if (feed) { await begun; await session.end(); } else if (mic) await mic.stop(); else return null; check(true); passage.clip = (x) => {
        const S = listener.sounds, c = voice.clip(S[x.from]?.start * 40, S[Math.max(x.from, x.to - 1)]?.end * 40), a = Math.max(0, x.from - 30), z = Math.min(S.length - 1, x.to + 15);
        return c && { ...c, pace: +((z - a) / Math.max(0.2, (S[z].end - S[a].start) * 0.04)).toFixed(1) }; // sounds a second around the word
      }; return passage; }
      finally { session.dispose(); }
    },
  };
}

/** The last 20 minutes of the recitation, in memory only. It's gone once the results are closed, unless the reader sends a few seconds of it. */
class Voice {
  constructor() { this.parts = []; this.n = 0; this.gone = 0; }
  push(pcm) { const p = Int16Array.from(pcm, (x) => Math.max(-1, Math.min(1, x)) * 32767); this.parts.push(p); this.n += p.length; while (this.n > 1200 * 16000) { const q = this.parts.shift(); this.n -= q.length; this.gone += q.length; } }
  /** From 8 s before a word to 4 s after it, 16 kHz. */
  clip(from, to) {
    if (!(from >= 0)) return null;
    const a = Math.max(this.gone, Math.round((from - 8000) * 16)), b = Math.min(this.gone + this.n, Math.round((Math.min(to, from + 6000) + 4000) * 16)); if (b <= a) return null;
    const out = new Int16Array(b - a); let at = this.gone;
    for (const p of this.parts) { if (at + p.length > a && at < b) { const s = Math.max(0, a - at), e = Math.min(p.length, b - at); out.set(p.subarray(s, e), at + s - a); } at += p.length; }
    return { pcm: out, at: (from * 16 - a) / 16000 };
  }
}
