import { loadReferenceIndex } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/web";
import { compare } from "./compare.js";
import { Listener, SLIP_CLASSES, markSlips } from "./vowels.js";
const L = (window.L = {});
let seed = 3;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
L.init = async () => {
  L.asset = await (await fetch("ref.json")).json();
  L.ix = loadReferenceIndex(L.asset);
  L.t = await createTilawa({ reference: L.asset, wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true });
  L.at = new Map(L.ix.words.map((w, i) => [`${w.surah}:${w.ayah}:${w.word}`, i]));
};
const words = (s, a, b) => L.ix.words.flatMap((w, i) => (w.surah === s && w.ayah >= a && w.ayah <= b ? [{ key: `${s}:${w.ayah}:${w.word}`, forms: [...L.ix.wordForms[i]] }] : []));
const cache = new Map();
L.audio = async (u) => {
  if (!cache.has(u)) cache.set(u, (async () => (await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(await (await fetch(u)).arrayBuffer())).getChannelData(0))());
  return cache.get(u);
};
const segs = new Map();
L.verse = async (rec, s, a) => {
  const k = `${rec} ${s}:${a}`;
  if (!segs.has(k)) {
    const j = (await (await fetch(`https://api.quran.com/api/v4/recitations/${rec}/by_ayah/${s}:${a}?fields=segments`)).json()).audio_files[0];
    segs.set(k, { url: j.url.startsWith("http") ? j.url : j.url.startsWith("//") ? "https:" + j.url : "https://verses.quran.com/" + j.url, seg: new Map(j.segments.map((x) => (x.length === 4 ? [x[1], [x[2], x[3]]] : [x[0], [x[1], x[2]]]))) });
  }
  const v = segs.get(k);
  return { pcm: await L.audio(v.url), seg: v.seg };
};
const cut = (v, w) => v.pcm.slice(Math.round(v.seg.get(w)[0] * 16), Math.round(v.seg.get(w)[1] * 16));
L.splice = (v, w, donor) => {
  const [a, b] = v.seg.get(w).map((t) => Math.round(t * 16));
  const d = donor.slice();
  const f = 160;
  for (let i = 0; i < f; i++) (d[i] *= i / f), (d[d.length - 1 - i] *= i / f);
  const out = new Float32Array(a + d.length + v.pcm.length - b);
  out.set(v.pcm.subarray(0, a));
  out.set(d, a);
  out.set(v.pcm.subarray(b), a + d.length);
  return out;
};
L.noisy = (x) => {
  let e = 0;
  for (const v of x) e += v * v;
  const n = Math.sqrt(e / x.length) * 0.25;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] + 0.3 * (x[i - 700] ?? 0) + (rnd() * 2 - 1) * n;
  return y;
};
L.run = async (s, a, b, pcm, pronunciation = { classes: SLIP_CLASSES }) => {
  const q = L.t.startMemorization({ surah: s, fromAyah: a, toAyah: b }, { confirm: { after: "next-word" }, pronunciation });
  const own = [];
  q.subscribe((e) => e.type === "checker" && e.state === "confirmed" && own.push(`${e.location.surah}:${e.location.ayah}:${e.location.word} ${e.errorClass}`));
  await q.pushAudio(pcm, 16000);
  await q.pushAudio(new Float32Array(8000), 16000);
  await q.end();
  const l = new Listener(L.asset.inventory.compact_tokens);
  l.take(q.evidence());
  q.dispose();
  const W = words(s, a, b);
  const c = compare(W, l.heard, { level: "strict", done: true });
  const noted = new Map(own.map((x) => x.split(" ")).filter((x) => SLIP_CLASSES.includes(x[1])));
  markSlips(c, W, l, noted);
  return { heard: l.heard, sounds: l.sounds, own, extras: c.extras, words: c.words };
};
/** Words that occur with different final vowels in different ayahs, both inside an ayah. */
L.pairs = () => {
  const by = new Map();
  const n = new Map();
  L.ix.words.forEach((w) => n.set(`${w.surah}:${w.ayah}`, w.word));
  L.ix.words.forEach((w, i) => {
    const p = L.ix.wordForms[i][0];
    const len = n.get(`${w.surah}:${w.ayah}`);
    if (w.word === len || w.word === 1 || len > 20 || len < 4 || p.length < 4 || !"aiu".includes(p.at(-1))) return;
    const m = by.get(p.slice(0, -1)) ?? by.set(p.slice(0, -1), {}).get(p.slice(0, -1));
    (m[p.at(-1)] ??= []).push(w);
  });
  return [...by].filter(([, m]) => Object.keys(m).length > 1);
};
/** One word replaced by a recording of the same word with another final vowel, or (control) with the same one. */
L.trial = async (rec, target, donor, noisy) => {
  const v = await L.verse(rec, target.surah, target.ayah);
  const d = await L.verse(rec, donor.surah, donor.ayah);
  if (!v.seg.get(target.word) || !d.seg.get(donor.word)) return null;
  let pcm = L.splice(v, target.word, cut(d, donor.word));
  if (noisy) pcm = L.noisy(pcm);
  const r = await L.run(target.surah, target.ayah, target.ayah, pcm);
  const k = `${target.surah}:${target.ayah}:${target.word}`;
  const w = r.words.find((x) => x.key === k);
  return { k, w, own: r.own.filter((x) => x.startsWith(k + " ")).map((x) => x.split(" ")[1]), rest: r.words.filter((x) => x.key !== k), ownRest: r.own.filter((x) => !x.startsWith(k + " ")).length };
};
L.sweep = async (recs, n, out) => {
  const P = L.pairs();
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  while (out.length < n) {
    const [, m] = pick(P);
    const vs = Object.keys(m);
    const from = pick(vs);
    const to = pick(vs.filter((x) => x !== from));
    const target = pick(m[from]);
    const same = m[from].filter((x) => x !== target);
    const rec = pick(recs);
    const noisy = rnd() < 0.5;
    try {
      const changed = await L.trial(rec, target, pick(m[to]), noisy);
      const control = same.length ? await L.trial(rec, target, pick(same), noisy) : null;
      if (changed) out.push({ rec, noisy, from, to, changed, control });
    } catch (e) {
      (L.errors ??= []).push(String(e.message));
      if (L.errors.length > 40) return;
    }
  }
};

/** Pairs of words, as recorded elsewhere, that differ in one consonant. */
L.letterPairs = () => {
  const n = new Map();
  L.ix.words.forEach((w) => n.set(`${w.surah}:${w.ayah}`, w.word));
  const by = new Map();
  L.ix.words.forEach((w, i) => {
    const f = L.ix.wordForms[i][0];
    const len = n.get(`${w.surah}:${w.ayah}`);
    if (w.word === len || len > 18 || len < 3 || f.length < 5) return;
    for (let k = 0; k < f.length - 1; k++) {
      if ("aiuāīū".includes(f[k])) continue;
      const key = f.slice(0, k) + "*" + f.slice(k + 1);
      if (!by.has(key)) by.set(key, {});
      (by.get(key)[f[k]] ??= []).push(w);
    }
  });
  return [...by].filter(([, m]) => Object.keys(m).length > 1);
};
const PL = { ɫ: "ل", ʀ: "ر", ŋ: "ن", ɱ: "م", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د" };
const pick = (a) => a[Math.floor(rnd() * a.length)];
L.letters = async (recs, n, out) => {
  const P = L.letterPairs();
  while (out.length < n && (L.errors ?? []).length < 40) {
    const [, m] = pick(P);
    const ks = Object.keys(m);
    const from = pick(ks);
    const to = pick(ks.filter((x) => (PL[x] ?? x) !== (PL[from] ?? from)));
    if (!to) continue;
    const target = pick(m[from]);
    const same = m[from].filter((x) => x !== target);
    const rec = pick(recs);
    const noisy = rnd() < 0.5;
    try {
      const changed = await L.trial(rec, target, pick(m[to]), noisy);
      const control = same.length && rnd() < 0.4 ? await L.trial(rec, target, pick(same), noisy) : null;
      if (changed) out.push({ rec, noisy, from, to, changed, control });
    } catch (e) {
      (L.errors ??= []).push(String(e.message));
    }
  }
};
/** Replaces the last consonant and vowel of a word with the same consonant and another vowel, cut from another word. */
L.tail = async (rec, [s, a, w], v, tries, out) => {
  const i = L.at.get(`${s}:${a}:${w}`);
  const c = PL[L.ix.wordForms[i][0].at(-2)] ?? L.ix.wordForms[i][0].at(-2);
  const n = new Map();
  L.ix.words.forEach((x) => n.set(`${x.surah}:${x.ayah}`, x.word));
  const D = L.ix.words.filter((x, j) => L.ix.wordForms[j][0].endsWith(c + v) && x.word < n.get(`${x.surah}:${x.ayah}`) && n.get(`${x.surah}:${x.ayah}`) < 12);
  const span = async (x) => {
    const V = await L.verse(rec, x.surah, x.ayah);
    const r = await L.run(x.surah, x.ayah, x.ayah, V.pcm);
    const y = r.words.find((q) => q.key === `${x.surah}:${x.ayah}:${x.word}`);
    if (!y || !"aiuāīū".includes(y.heard.at(-1)) || !r.sounds[y.to]) return null;
    return [V.pcm, r.sounds[y.to - 2].start * 640 - 320, r.sounds[y.to].start * 640 - 320];
  };
  const t = await span({ surah: s, ayah: a, word: w });
  if (!t) return out.push({ rec, bad: "target" });
  for (let k = 0; k < tries; k++) {
    const d = await span(pick(D));
    if (!d) continue;
    let pcm = L.splice({ pcm: t[0], seg: new Map([[1, [t[1] / 16, t[2] / 16]]]) }, 1, d[0].slice(d[1], d[2]));
    const noisy = k % 2 === 1;
    if (noisy) pcm = L.noisy(pcm);
    const r = await L.run(s, a, a, pcm);
    out.push({ rec, noisy, w: r.words.find((q) => q.key === `${s}:${a}:${w}`), rest: r.words.filter((q) => q.key !== `${s}:${a}:${w}`), heard: r.heard, own: r.own });
  }
};
