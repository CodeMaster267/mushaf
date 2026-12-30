import { loadReferenceIndex } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/web";
import { compare } from "./compare.js";
import { Listener, SLIP_CLASSES, markSlips } from "./vowels.js";
const L = (window.L = { errors: [] });
let seed = 11;
L.seed = (n) => (seed = n);
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const V = "aiuāīū";
const key = (w) => `${w.surah}:${w.ayah}:${w.word}`;
L.init = async () => {
  const [asset] = await Promise.all([fetch("ref.json").then((r) => r.json())]);
  L.asset = asset;
  L.ix = loadReferenceIndex(asset);
  L.t = await createTilawa({ reference: asset, wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true });
  L.at = new Map(L.ix.words.map((w, i) => [key(w), i]));
  L.len = new Map();
  L.ix.words.forEach((w) => L.len.set(`${w.surah}:${w.ayah}`, w.word));
  L.text = new Map();
  for (const [s, a, l] of asset.packedAyahs) l.forEach((i, k) => L.text.set(`${s}:${a}:${k + 1}`, asset.dict[i][0]));
  L.pairs = { letter: new Map(), end: new Map(), mid: new Map(), long: new Map(), shadda: new Map() };
  const add = (m, k, c, w) => {
    if (!m.has(k)) m.set(k, {});
    (m.get(k)[c] ??= []).push(w);
  };
  const S = { ā: "a", ī: "i", ū: "u" };
  L.ix.words.forEach((w, i) => {
    const n = L.len.get(`${w.surah}:${w.ayah}`);
    if (w.word === n || n < 4 || n > 16) return;
    const f = L.ix.wordForms[i][0];
    if (f.length < 4) return;
    for (let k = 0; k < f.length; k++) {
      const wild = f.slice(0, k) + "*" + f.slice(k + 1);
      if (!V.includes(f[k])) k < f.length - 1 && add(L.pairs.letter, wild, f[k], w);
      else {
        if ("aiu".includes(f[k])) add(k === f.length - 1 ? L.pairs.end : L.pairs.mid, wild, f[k], w);
        if (k < f.length - 1) add(L.pairs.long, wild + (S[f[k]] ?? f[k]), f[k], w);
      }
    }
    const t = L.text.get(key(w)).replace(/^(.)([\u064b-\u0650\u0652-\u065f]*)\u0651/, "$1$2").replace(/[\u06d6-\u06ed]/g, "");
    add(L.pairs.shadda, t.replace(/\u0651/g, ""), t, w);
  });
  for (const k in L.pairs) L.pairs[k] = [...L.pairs[k]].filter(([, m]) => Object.keys(m).length > 1);
  L.verses = [...L.len].filter(([, n]) => n >= 5 && n <= 14).map(([k]) => k.split(":").map(Number));
};
const cache = new Map();
L.audio = (u) => {
  if (!cache.has(u)) {
    cache.set(u, (async () => (await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(await (await fetch(u)).arrayBuffer())).getChannelData(0))());
    if (cache.size > 60) cache.delete(cache.keys().next().value);
  }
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
const part = (v, a, b = a) => {
  const x = v.pcm.slice(Math.round(v.seg.get(a)[0] * 16), Math.round(v.seg.get(b)[1] * 16));
  for (let i = 0; i < 160 && i < x.length / 2; i++) (x[i] *= i / 160), (x[x.length - 1 - i] *= i / 160);
  return x;
};
L.join = (l) => {
  const o = new Float32Array(l.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of l) o.set(x, p), (p += x.length);
  return o;
};
L.noisy = (x) => {
  let e = 0;
  for (const v of x) e += v * v;
  const n = Math.sqrt(e / x.length) * 0.25;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] + 0.3 * (x[i - 700] ?? 0) + (rnd() * 2 - 1) * n;
  return y;
};
L.words = (s, a, b = a) => L.ix.words.flatMap((w, i) => (w.surah === s && w.ayah >= a && w.ayah <= b ? [{ key: key(w), forms: [...L.ix.wordForms[i]] }] : []));
L.run = async (s, a, pcm, b = a) => {
  const q = L.t.startMemorization({ surah: s, fromAyah: a, toAyah: b }, { confirm: { after: "next-word" }, pronunciation: { classes: [...SLIP_CLASSES, "missing_shadda"] } });
  const own = [];
  q.subscribe((e) => e.type === "checker" && own.push([key(e.location), e.errorClass, e.state]));
  await q.pushAudio(pcm, 16000);
  await q.pushAudio(new Float32Array(8000), 16000);
  await q.end();
  const l = new Listener(L.asset.inventory.compact_tokens);
  l.take(q.evidence());
  q.dispose();
  const W = L.words(s, a, b);
  const c = compare(W, l.heard, { level: "strict", done: true });
  markSlips(c, W, l, new Map(own.filter((x) => x[2] === "confirmed" && SLIP_CLASSES.includes(x[1])).map((x) => [x[0], x[1]])));
  c.words.forEach((w, i) => w.state === "said" && (w.raw = l.slip(W[i].forms, w.from, w.to)));
  return { heard: l.heard, l, W, own, ...c };
};
/** Audio with one mistake: { s, a, pcm, at: word it happens at, kind }. */
L.make = async (kind, rec) => {
  const swap = async (target, donor) => {
    const v = await L.verse(rec, target.surah, target.ayah);
    const d = await L.verse(rec, donor.surah, donor.ayah);
    const [x, y] = v.seg.get(target.word);
    return { s: target.surah, a: target.ayah, at: target.word, pcm: L.join([v.pcm.subarray(0, x * 16), part(d, donor.word), v.pcm.subarray(y * 16)]) };
  };
  if (L.pairs[kind]) {
    const [, m] = pick(L.pairs[kind]);
    const ks = Object.keys(m);
    const a = pick(ks);
    const b = pick(ks.filter((x) => x !== a));
    return { ...(await swap(pick(m[a]), pick(m[b]))), what: a + ">" + b };
  }
  const [s, a] = pick(L.verses);
  const n = L.len.get(`${s}:${a}`);
  const v = await L.verse(rec, s, a);
  const k = 2 + Math.floor(rnd() * (n - 3));
  const cutAt = (i) => v.seg.get(i)[0] * 16;
  const o = { s, a, at: k };
  if (kind === "clean") return { ...o, at: 0, pcm: v.pcm };
  if (kind === "missed") return { ...o, pcm: L.join([v.pcm.subarray(0, cutAt(k)), v.pcm.subarray(cutAt(k + 1))]) };
  if (kind === "swapped") return { ...o, pcm: L.join([v.pcm.subarray(0, cutAt(k)), part(v, k + 1), part(v, k), v.pcm.subarray(k + 2 > n ? v.seg.get(n)[1] * 16 : cutAt(k + 2))]) };
  if (kind === "repeat") return { ...o, pcm: L.join([v.pcm.subarray(0, cutAt(k + 1)), v.pcm.subarray(cutAt(k))]) };
  const [ds, da] = pick(L.verses);
  const d = await L.verse(rec, ds, da);
  const j = 1 + Math.floor(rnd() * (L.len.get(`${ds}:${da}`) - 2));
  if (kind === "wrong") return { ...(await swap({ surah: s, ayah: a, word: k }, { surah: ds, ayah: da, word: j })), what: L.text.get(key({ surah: ds, ayah: da, word: j })) };
  if (kind === "added") return { ...o, pcm: L.join([v.pcm.subarray(0, cutAt(k + 1)), part(d, j), v.pcm.subarray(cutAt(k + 1))]) };
  if (kind === "added2") return { ...o, pcm: L.join([v.pcm.subarray(0, cutAt(k + 1)), part(d, j, j + 1), v.pcm.subarray(cutAt(k + 1))]) };
};
L.KINDS = ["clean", "wrong", "missed", "swapped", "added", "added2", "repeat", "letter", "end", "mid", "long", "shadda"];
const near = (w, m) => Math.abs(+w.key.split(":")[2] - m.at) <= (m.kind === "swapped" || m.kind === "missed" || m.kind.startsWith("added") ? 1 : 0);
L.bad = (w) => w.state !== "said" || !!w.slip;
L.judge = (m, r) => {
  const hit = m.kind !== "clean" && m.kind !== "repeat" && (r.words.some((w) => near(w, m) && L.bad(w)) || (/added|swapped|wrong/.test(m.kind) && r.extras.some((e) => near({ key: e.after }, m))));
  const off = m.kind === "clean" || m.kind === "repeat" ? r.words : r.words.filter((w) => Math.abs(+w.key.split(":")[2] - m.at) > 1);
  return { hit, off: off.filter(L.bad).length, of: off.length, ext: hit || /added/.test(m.kind) ? 0 : r.extras.length };
};
L.R = [];
L.battery = async (kinds, recs, each) => {
  for (let i = 0; i < each; i++)
    for (const kind of kinds) {
      try {
        const rec = pick(recs);
        const m = { kind, rec, ...(await L.make(kind, rec)) };
        if ((m.noisy = i % 2 === 1)) m.pcm = L.noisy(m.pcm);
        const r = await L.run(m.s, m.a, m.pcm);
        L.R.push({ m: { ...m, pcm: null }, j: L.judge(m, r), own: r.own, heard: r.heard, words: r.words, extras: r.extras });
      } catch (e) {
        L.errors.push(kind + " " + e.message);
      }
    }
};
L.sum = () =>
  L.KINDS.map((k) => {
    const x = L.R.filter((r) => r.m.kind === k);
    const t = (f) => x.reduce((n, r) => n + +f(r), 0);
    return x.length ? `${k}: caught ${t((r) => r.j.hit)}/${x.length} false ${t((r) => r.j.off)}/${t((r) => r.j.of)} ext ${t((r) => r.j.ext)}` : "";
  })
    .filter(Boolean)
    .join("\n");
