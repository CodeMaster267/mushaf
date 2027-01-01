// One recitation: microphone in, judged words out.
import { load } from "./engine.js";
import { open as openMic } from "../mic.js";
import { Listener, SLIP_CLASSES } from "./vowels.js";
import { net } from "./net.js";
import { Passage } from "./passage.js";
import { Follow } from "./follow.js";
import { Caller } from "./caller.js";
import { Pacer, join, secondFactor, slower } from "./pace.js";
export { describe, Passage } from "./passage.js";
export { Follow };
export { reference } from "./engine.js";
/** Gets the listener ready ahead of time. */
export const warmUp = () => load(() => {}).catch(() => {});

/** follow: only find the place, judge nothing and keep no sound. until: the last ayah, when it's an answer. onSay({help} or {words}): "help" or a number was said. page(n) loads a page. onChange(passage) runs after every check. Returns {stop, rest, asking, context} at once; stop() gives the finished passage, or null. */
export function recite({ start, follow, until, layout, first, count, page, onStatus, onAgain, onLive, onLevel, onChange, onSay, onError, feed, opened }) {
  const prepared = feed ? null : opened || openMic(); // opened: in the tap itself, which this may be too late for
  let mic, session, listener, passage, timer, over = false, adding, engine, enough = false;
  const noted = new Map(), voice = new Voice(), pacer = new Pacer(); // the pacer slows a fast reader down for the listener
  const caller = follow && onSay ? new Caller((x) => !over && onSay(x)) : null, counts = (x) => caller.counts(pacer.time(x.start * 0.04)); // what's said to the app isn't recitation
  const more = () => (adding ??= (async () => { try { while (passage.wantsMore && (passage.lastPage ?? first - 1) < count) passage.add(await page((passage.lastPage ?? first - 1) + 1)); } finally { adding = null; } })());
  const check = (done) => { listener.take(session.evidence()); if (!done) pacer.follow(listener.sounds); passage.check(listener, noted, done, caller && counts); passage.fast = pacer.turns.length > 1; onChange(passage); if (passage.wantsMore) more().catch(() => {}); };
  const release = () => { try { prepared?.release(); } catch {} };
  const fail = (e) => { if (over) return; over = true; clearInterval(timer); if (mic) mic.stop().catch(() => {}); else release(); onError(e); };
  /** A fast reader is easily misheard, so what was marked is listened to again, slower. Only what both hear stays marked. */
  async function again() {
    const S = listener.sounds, factor = secondFactor(pacer.turns.length > 1 ? Math.max(9.5, pacer.overall(S)) : pacer.overall(S)); if (factor === 1) return;
    const time = (n) => (S[n] ? pacer.time(S[n].start * 0.04) : Infinity), list = stretches(passage.all, passage.at, time), total = list.reduce((n, x) => n + x.long, 0); let gone = 0;
    for (const x of list) {
      const pcm = voice.cut(x.from, x.to); if (!pcm) continue;
      const slow = slower(pcm, factor), words = passage.words.slice(x.a, x.z + 4), noted = new Map(), o = open(engine, words[0].key, words.at(-1).key, noted);
      try {
        for (let i = 0; i < slow.length; i += 16000) {
          onAgain?.(Math.min(99, Math.round((100 * (gone + (x.long * i) / slow.length)) / total)));
          await new Promise((r) => setTimeout(r)); if (enough) return; // lets the page show it
          await o.session.pushAudio(slow.subarray(i, i + 16000), 16000);
        }
        await o.session.end(); o.listener.take(o.session.evidence()); passage.agree(words, o.listener, noted); gone += x.long;
      } finally { o.session.dispose(); }
    }
    onChange(passage);
  }
  const begun = (async () => {
    const { tilawa, tokens, forms } = await load((t) => !over && onStatus(t)); if (over) return;
    passage = new (follow ? Follow : Passage)(layout, forms, start, until); await more(); if (over) return;
    const end = passage.words.at(-1), { s, a } = passage.words[0];
    engine = { tilawa, tokens }; ({ session, listener } = open(engine, `${s}:${a}`, end.key, noted));
    const push = session.pushAudio.bind(session);
    session.pushAudio = async (pcm, rate) => { if (caller && !caller.hear(pcm)) return []; if (!follow) voice.push(pcm); const x = pacer.push(pcm); return x.length ? push(x, rate) : []; };
    if (feed) { onLive(); await feed(session, () => over || check()); return; }
    onStatus("Starting the microphone"); await prepared.heard((t) => !over && onStatus(t)); if (over) return;
    let sound = performance.now(); const { context, stream, release: free } = prepared;
    mic = await tilawa.listen(session, { prepared: { context, stream, release: free }, onLevel: (db) => { if (db > -119) sound = performance.now(); onLevel(db); }, onError: fail });
    if (over) { await mic.stop(); return; }
    onLive(); let last = (sound = performance.now());
    timer = setInterval(() => {
      const now = performance.now(); if (now - last > 2000) sound = now; last = now; // the page itself was held up
      if (now - sound > 4000) return fail(Object.assign(Error("microphone: silent"), { reason: "silent" })); // a call, another app or the phone took it away
      try { check(); } catch (e) { fail(e); }
    }, follow ? 300 : 600);
  })().catch(fail);
  return {
    /** The microphone's own sound output. */
    get context() { return prepared?.context; },
    /** on: a reciter is speaking, so nothing is listened to. */
    rest(on) { caller?.rest(on); },
    /** on: the reader is being asked how many words, so a number on its own counts. */
    asking(on) { if (caller) caller.open = on; },
    /** Stops listening again: the first result stands. */
    skip() { enough = true; },
    /** quiet: the result isn't wanted. */
    async stop(quiet) {
      if (over) return null; over = true; clearInterval(timer);
      if (!mic) release(); // it may not have got that far
      if (!session) return null;
      try { if (feed) { await begun; await session.end(); } else if (mic) await mic.stop(); else return null; if (quiet || follow) return null; check(true); await again().catch((e) => console.warn(e)); passage.clip = (x) => {
        const S = listener.sounds, ms = (f) => pacer.time(f * 0.04) * 1000, c = S[x.from] && voice.clip(ms(S[x.from].start), ms(S[Math.max(x.from, x.to - 1)].end)), a = Math.max(0, x.from - 30), z = Math.min(S.length - 1, x.to + 15);
        return c && { ...c, pace: +((z - a) / Math.max(0.2, (ms(S[z].end) - ms(S[a].start)) / 1000)).toFixed(1) }; // sounds a second around the word
      }; return passage; }
      finally { session.dispose(); }
    },
  };
}

function open({ tilawa, tokens }, from, to, noted) {
  const at = (k) => { const [surah, ayah] = k.split(":").map(Number); return { surah, ayah: ayah || 1 }; };
  const session = tilawa.startMemorization({ from: at(from), to: at(to) }, { confirm: { after: "next-word" }, pronunciation: { classes: SLIP_CLASSES } }), listener = new Listener(tokens, net);
  session.subscribe((e) => { if (e.type === "checker" && e.state === "confirmed" && SLIP_CLASSES.includes(e.errorClass)) noted.set(`${e.location.surah}:${e.location.ayah}:${e.location.word}`, e.errorClass); });
  session.onAudio((pcm) => listener.hear(pcm)); return { session, listener };
}

const WHOLE = 25, MOST = 60; // seconds: up to WHOLE all of it is heard again, after that only the parts around marks, and never more than MOST
/** What to hear again: words a to z, seconds from to to. time: when a sound was said. */
export function stretches(all, at, time) {
  const said = all.filter((x) => x.said && x.word.i <= at); if (!all.some((x) => x.kind) || !said.length) return [];
  const make = (p, q) => { const from = Math.max(0, time(p.from) - 0.3), to = time(Math.max(q.from, q.to - 1)) + 0.7; return { a: p.word.i, z: q.word.i, from, to, long: to - from }; }, last = said.at(-1);
  const w = make(said[0], last); if (w.long <= WHOLE) return [{ ...w, from: 0, to: Infinity }];
  const out = []; let sum = 0;
  for (const x of all) {
    if (!x.kind) continue;
    const p = said.findLast((y) => y.word.i <= x.word.i - 7 && !y.kind) ?? said[0], q = said.find((y) => y.word.i >= x.word.i + 5 && !y.kind) ?? last, s = make(p, q), o = out.at(-1);
    const joined = o && s.a <= o.z, more = joined ? Math.max(0, s.to - o.to) : s.long; if (o && sum + more > MOST) break; sum += more;
    if (!joined) out.push(s); else if (more) Object.assign(o, { z: s.z, to: s.to, long: s.to - o.from });
  }
  return out;
}

/** The last 20 minutes of the recitation, in memory only. It's gone once the results are closed, unless the reader sends a few seconds of it. */
class Voice {
  constructor() { this.parts = []; this.n = 0; this.gone = 0; }
  push(pcm) { const p = Int16Array.from(pcm, (x) => Math.max(-1, Math.min(1, x)) * 32767); this.parts.push(p); this.n += p.length; while (this.n > 1200 * 16000) { const q = this.parts.shift(); this.n -= q.length; this.gone += q.length; } }
  /** Seconds from to to of the recitation, as it was said, or null if that's gone. */
  cut(from, to) {
    const a = Math.round(from * 16000), b = Math.min(this.gone + this.n, to * 16000); if (a < this.gone || b <= a) return null;
    let at = this.gone; const out = [];
    for (const p of this.parts) { if (at + p.length > a && at < b) out.push(Float32Array.from(p.subarray(Math.max(0, a - at), Math.min(p.length, Math.round(b - at))), (x) => x / 32767)); at += p.length; }
    return join(out);
  }
  /** From 8 s before a word to 4 s after it, 16 kHz. */
  clip(from, to) {
    if (!(from >= 0)) return null;
    const a = Math.max(this.gone, Math.round((from - 8000) * 16)), b = Math.min(this.gone + this.n, Math.round((Math.min(to, from + 6000) + 4000) * 16)); if (b <= a) return null;
    const out = new Int16Array(b - a); let at = this.gone;
    for (const p of this.parts) { if (at + p.length > a && at < b) { const s = Math.max(0, a - at), e = Math.min(p.length, b - at); out.set(p.subarray(s, e), at + s - a); } at += p.length; }
    return { pcm: out, at: (from * 16 - a) / 16000 };
  }
}
