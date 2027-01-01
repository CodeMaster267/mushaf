import { loadReferenceIndex } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/web";
import { compare, distance, weight } from "./compare.js";
import { net } from "./net.js";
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
  L.net = net;
  L.ix = loadReferenceIndex(asset);
  L.t = await createTilawa({ reference: asset, wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true });
  L.at = new Map(L.ix.words.map((w, i) => [key(w), i]));
  L.len = new Map();
  L.ix.words.forEach((w) => L.len.set(`${w.surah}:${w.ayah}`, w.word));
  L.text = new Map();
  for (const [s, a, l] of asset.packedAyahs) l.forEach((i, k) => L.text.set(`${s}:${a}:${k + 1}`, asset.dict[i][0]));
  L.pairs = { letter: new Map(), end: new Map(), mid: new Map(), long: new Map(), shadda: new Map(), prefix: new Map() };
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
    add(L.pairs.prefix, f.replace(/^[وف]a/, ""), /^[وف]a/.test(f) ? f.slice(0, 2) : "-", w);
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
  const l = new Listener(L.asset.inventory.compact_tokens, L.net);
  l.hear(pcm);
  l.take(q.evidence());
  q.dispose();
  const W = L.words(s, a, b);
  const c = compare(W, l.heard, { done: true });
  markSlips(c, W, l, new Map(own.filter((x) => x[2] === "confirmed" && SLIP_CLASSES.includes(x[1])).map((x) => [x[0], x[1]])));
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
L.KINDS = ["clean", "wrong", "missed", "swapped", "added", "added2", "repeat", "letter", "end", "mid", "prefix", "long", "shadda"];
const near = (w, m) => Math.abs(+w.key.split(":")[2] - m.at) <= (m.kind === "swapped" || m.kind === "missed" || m.kind.startsWith("added") ? 1 : 0);
L.bad = (w) => w.state !== "said" || !!w.slip;
L.judge = (m, r) => {
  const hit = m.kind !== "clean" && m.kind !== "repeat" && (r.words.some((w) => near(w, m) && L.bad(w)) || (/added|swapped|wrong|prefix/.test(m.kind) && r.extras.some((e) => near({ key: e.after }, m))));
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

import { Spectrum, judge, align, SIZE } from "./sound.js";
L.judge1 = judge;
L.Spectrum = Spectrum;
const RECITERS = "Abdul_Basit_Murattal_64kbps Abdullah_Basfar_64kbps Abu_Bakr_Ash-Shaatree_64kbps Ghamadi_40kbps Hani_Rifai_64kbps Hudhaify_64kbps Ibrahim_Akhdar_32kbps MaherAlMuaiqly128kbps Muhammad_Ayyoub_64kbps Muhammad_Jibreel_64kbps Nasser_Alqatami_128kbps Parhizgar_48kbps Salaah_AbdulRahman_Bukhatir_128kbps Muhsin_Al_Qasim_192kbps Yasser_Ad-Dussary_128kbps Fares_Abbad_64kbps Ali_Jaber_64kbps khalefa_al_tunaiji_64kbps mahmoud_ali_al_banna_32kbps aziz_alili_128kbps Ayman_Sowaid_64kbps Akram_AlAlaqimy_128kbps Karim_Mansoori_40kbps Khaalid_Abdullaah_al-Qahtaanee_192kbps Sahl_Yassin_128kbps Yaser_Salamah_128kbps Abdurrahmaan_As-Sudais_64kbps".split(" ");
const CLASS = { a: 0, ā: 0, i: 1, ī: 1, u: 2, ū: 2 };
L.D = { x: [], y: [], v: [], ok: 0, bad: {} };
const warp = (x, r) => Float32Array.from({ length: Math.floor(x.length / r) }, (_, i) => {
  const p = i * r, k = Math.floor(p);
  return x[k] + (p - k) * ((x[k + 1] ?? 0) - x[k]);
});
/** Vowels of a clean ayah, each with the moment the voice model placed it. */
L.sites = (r) => {
  const out = [];
  r.words.forEach((w, i) => {
    if (w.state !== "said") return;
    const h = r.l.sounds.slice(w.from, w.to);
    const f = r.W[i].forms.find((x) => x === w.heard) ?? r.W[i].forms[0];
    align(f, h.map((s) => s.p)).forEach((j, k) => {
      if (j >= 0 && f[k] in CLASS && h[j].p in CLASS) out.push({ w, k, c: f[k], ms: h[j].start * 40, last: k === f.length - 1 });
    });
  });
  return out;
};
L.gather = async (n) => {
  for (let i = 0; i < n; i++) {
    const rec = RECITERS[(L.D.i = (L.D.i ?? Math.floor(rnd() * 27)) + 1) % RECITERS.length];
    const [s, a] = pick(L.verses);
    try {
      const pcm = await L.audio(`https://everyayah.com/data/${rec}/${String(s).padStart(3, 0)}${String(a).padStart(3, 0)}.mp3`);
      const q = L.t.startMemorization({ surah: s, fromAyah: a, toAyah: a }, { pronunciation: false });
      await q.pushAudio(pcm, 16000);
      await q.pushAudio(new Float32Array(8000), 16000);
      await q.end();
      const l = new Listener(L.asset.inventory.compact_tokens);
      l.take(q.evidence());
      q.dispose();
      const W = L.words(s, a);
      const c = compare(W, l.heard, { done: true });
      if (c.words.length < W.length || c.words.some((w) => w.state !== "said")) { L.D.bad[rec] = (L.D.bad[rec] ?? 0) + 1; continue; }
      const st = L.sites({ ...c, l, W });
      for (let v = 0; v < 4; v++) {
        const g = v === 1 || v === 2 ? 0.84 + rnd() * 0.36 : 1, q2 = v > 1 ? 1.2 + rnd() * 0.6 : 1, f = g * q2;
        let x = g === 1 ? pcm : warp(pcm, g);
        if (q2 > 1) x = L.faster(x, q2);
        if (v === 2) x = L.noisy(x);
        const sp = new Spectrum();
        sp.push(x);
        for (const t of st) {
          const y = sp.around(t.ms / f + (v ? (rnd() - 0.5) * 30 : 0));
          if (y) L.D.x.push(y), L.D.y.push(CLASS[t.c]), L.D.v.push("aiu".includes(t.c) ? 1 : 0.5);
        }
      }
      L.D.ok++;
    } catch (e) {
      L.errors.push(rec + " " + e.message);
    }
  }
};
L.train = async (h, epochs, lr = 0.002, net) => {
  const N = L.D.x.length;
  const P = SIZE * h + h + 3 * h + 3;
  const p = new Float32Array(P), m = new Float32Array(P), v = new Float32Array(P), g = new Float32Array(P);
  const B1 = SIZE * h, W2 = B1 + h, B2 = W2 + 3 * h;
  if (net) p.set([...net.w1, ...net.b1, ...net.w2, ...net.b2]);
  else for (let i = 0; i < P; i++) p[i] = i < B1 ? ((rnd() - 0.5) * 2) / Math.sqrt(SIZE) : i >= W2 && i < B2 ? ((rnd() - 0.5) * 2) / Math.sqrt(h) : 0;
  const act = new Float32Array(h);
  let t = 0;
  for (let e = 0; e < epochs; e++) {
    let loss = 0;
    for (let b = 0; b < N / 64; b++) {
      g.fill(0);
      for (let q = 0; q < 64; q++) {
        const n = Math.floor(Math.random() * N), x = L.D.x[n], c = L.D.y[n], wt = L.D.v[n] / 64;
        const y = [p[B2], p[B2 + 1], p[B2 + 2]];
        for (let j = 0; j < h; j++) {
          let a = p[B1 + j];
          const o = j * SIZE;
          for (let i = 0; i < SIZE; i++) a += p[o + i] * x[i];
          act[j] = a > 0 && Math.random() > 0.15 ? a / 0.85 : 0;
          if (act[j]) for (let k = 0; k < 3; k++) y[k] += p[W2 + k * h + j] * act[j];
        }
        const top = Math.max(...y), ex = y.map((z) => Math.exp(z - top)), z = ex[0] + ex[1] + ex[2];
        loss -= Math.log(ex[c] / z);
        const d = ex.map((q2, k) => (q2 / z - (k === c ? 1 : 0)) * wt);
        for (let k = 0; k < 3; k++) g[B2 + k] += d[k];
        for (let j = 0; j < h; j++) {
          if (!act[j]) continue;
          let bk = 0;
          for (let k = 0; k < 3; k++) (g[W2 + k * h + j] += d[k] * act[j]), (bk += d[k] * p[W2 + k * h + j]);
          g[B1 + j] += bk;
          const o = j * SIZE;
          for (let i = 0; i < SIZE; i++) g[o + i] += bk * x[i];
        }
      }
      t++;
      const r = lr * (1 - (0.9 * (e + (b * 64) / N)) / epochs) * (Math.sqrt(1 - 0.999 ** t) / (1 - 0.9 ** t));
      for (let i = 0; i < P; i++) {
        m[i] = 0.9 * m[i] + 0.1 * g[i];
        v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
        p[i] -= r * (m[i] / (Math.sqrt(v[i]) + 1e-8) + 1e-3 * p[i]);
      }
      if (b % 40 === 0) await new Promise((r2) => setTimeout(r2));
    }
    (L.loss ??= []).push((loss / N).toFixed(4));
  }
  return (L.net = { h, w1: p.slice(0, B1), b1: p.slice(B1, W2), w2: p.slice(W2, B2), b2: p.slice(B2) });
};
/** Scores every vowel of a trial made by L.make. */
L.vowels = (m, r) => {
  const sp = new Spectrum();
  sp.push(m.pcm);
  return L.sites(r).map((s) => {
    const x = sp.around(s.ms);
    if (!x) return null;
    const y = judge(L.net, x), c = CLASS[s.c];
    return { ...s, key: s.w.key, llr: Math.max(...y.filter((_, i) => i !== c)) - y[c], as: "aiu"[y.indexOf(Math.max(...y))] };
  }).filter(Boolean);
};

/** Same voice, faster: overlap-add at the best-matching points. */
L.faster = (x, r) => {
  const N = 640, H = N / 2, S = 160;
  const out = new Float32Array(Math.floor(x.length / r) + N);
  let prev = 0;
  for (let o = 0, k = 0; ; o += H, k++) {
    const want = Math.round(o * r);
    if (want + N + S >= x.length) return out.subarray(0, o);
    let best = want, top = -Infinity;
    if (k) {
      const ref = prev + H;
      for (let d = -S; d <= S; d += 2) {
        const p = want + d;
        if (p < 0) continue;
        let c = 0, e = 1e-6;
        for (let i = 0; i < H; i += 4) (c += x[p + i] * x[ref + i]), (e += x[p + i] ** 2);
        c /= Math.sqrt(e);
        if (c > top) (top = c), (best = p);
      }
    }
    for (let i = 0; i < N; i++) out[o + i] += x[best + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    prev = best;
  }
};
/** The battery people actually try: surahs they know by heart, read at normal speed into a phone. */
L.daily = async (kinds, recs, each, speed = 1.5) => {
  const known = (w) => w.surah === 1 || w.surah >= 85 || w.surah === 67 || w.surah === 36 || (w.surah === 2 && w.ayah === 255);
  const verses = L.verses;
  const pairs = L.pairs;
  L.verses = [...L.len].filter(([k, n]) => n >= 4 && n <= 16 && known({ surah: +k.split(":")[0], ayah: +k.split(":")[1] })).map(([k]) => k.split(":").map(Number));
  L.pairs = Object.fromEntries(Object.entries(pairs).map(([k, l]) => [k, l.map(([x, m]) => [x, m, Object.keys(m).filter((c) => m[c].some(known))]).filter((p) => p[2].length)]));
  const make = L.make;
  L.make = async (kind, rec) => {
    if (!L.pairs[kind]) return make(kind, rec);
    const [, m, ks] = pick(L.pairs[kind]);
    const a = pick(ks), b = pick(Object.keys(m).filter((x) => x !== a));
    const t = pick(m[a].filter(known)), dn = pick(m[b]);
    const v = await L.verse(rec, t.surah, t.ayah), d = await L.verse(rec, dn.surah, dn.ayah);
    const [x, y] = v.seg.get(t.word);
    return { s: t.surah, a: t.ayah, at: t.word, what: a + ">" + b, pcm: L.join([v.pcm.subarray(0, x * 16), part(d, dn.word), v.pcm.subarray(y * 16)]) };
  };
  try {
    for (let i = 0; i < each; i++)
      for (const kind of kinds)
        try {
          const rec = pick(recs);
          const m = { kind, rec, ...(await L.make(kind, rec)) };
          m.pcm = L.faster(m.pcm, speed);
          if ((m.noisy = i % 2 === 1)) m.pcm = L.noisy(m.pcm);
          const r = await L.run(m.s, m.a, m.pcm);
          L.R.push({ m: { ...m, pcm: L.keep ? m.pcm : null }, j: L.judge(m, r), own: r.own, heard: r.heard, words: r.words, extras: r.extras, sites: L.sites(r).map(({ w, ...o }) => ({ ...o, key: w.key })) });
        } catch (e) {
          L.errors.push(kind + " " + e.message);
        }
  } finally {
    Object.assign(L, { verses, pairs, make });
  }
};

/** Tries the rules of markSlips with other limits on the trials already run. */
L.sim = ({ m = 8, c = 8, l = 3, p = 0.3, d = 4, v = 0.5, u = 0, al = 0.5, own = true } = {}, R = L.R) => {
  const o = {}, why = { n: 0 };
  for (const r of R) {
    const cl = /clean|repeat/.test(r.m.kind);
    const bad = (w) => {
      const x = w.raw;
      if (x?.margin !== undefined) return x.margin < m ? "" : "wrong";
      if (w.state !== "said") return w.state;
      if (!x) return "";
      const P = "ءنيت", person = x.letter?.at === 0 && P.includes(x.letter.expected) && P.includes(x.letter.heard);
      if (x.letter?.score > (person ? p : l)) return "letter";
      if (x.close?.score > c) return "close";
      if (x.dropped?.score > d || x.prefix?.score > d) return "drop";
      if (x.sites.some((s) => !s.silent && s.a + al * s.e > v)) return "vowel";
      if (x.sites.some((s) => s.silent && s.a + al * s.e > u)) return "silent";
      return own && x.own ? "own" : "";
    };
    const n = (w) => Math.abs(+w.key.split(":")[2] - r.m.at);
    const k = (o[r.m.kind] ??= [0, 0]);
    k[1]++;
    if (!cl && (r.words.some((w) => n(w) <= (/end|mid|letter|prefix/.test(r.m.kind) ? 0 : 1) && bad(w)) || (r.extras.length && /add|swap|wrong|prefix/.test(r.m.kind)))) k[0]++;
    for (const w of r.words) if (cl || n(w) > 1) { why.n++; const b = bad(w); if (b) why[b] = (why[b] ?? 0) + 1; }
    if (cl) why.extra = (why.extra ?? 0) + r.extras.length;
  }
  return Object.entries(o).filter(([k]) => !/clean|repeat/.test(k)).map(([k, x]) => k + x.join("/")).join(" ") + " | " + Object.entries(why).map((x) => x.join(":")).join(" ");
};

/** A whole surah, clean or with the three slips a reader reported in Al-Fatiha. */
L.whole = async (rec, s, n, speed, noisy, slips = []) => {
  const v = [];
  for (let a = 1; a <= n; a++) v.push(await L.verse(rec, s, a));
  const put = (a, w, d) => {
    const x = v[a - 1], [p, q] = x.seg.get(w);
    v[a - 1] = { pcm: L.join([x.pcm.subarray(0, p * 16), d, x.pcm.subarray(q * 16)]), seg: x.seg };
  };
  if (slips.includes("malika")) put(4, 1, part(await L.verse(rec, 3, 26), 3));
  if (slips.includes("yabudu")) put(5, 2, part(await L.verse(rec, 7, 70), 9));
  let pcm = L.join(v.map((x) => x.pcm));
  if (speed !== 1) pcm = L.faster(pcm, speed);
  if (noisy) pcm = L.noisy(pcm);
  const r = await L.run(s, 1, pcm, n);
  return { rec, s, speed, noisy, n: r.words.length, bad: r.words.filter(L.bad).map((w) => w.key + " " + w.state + (w.slip ? " " + w.slip.kind + " " + w.slip.expected + ">" + w.slip.heard : " " + w.heard)), ext: r.extras.map((e) => e.after + "+" + e.heard) };
};

import { Pacer, agree, factorFor, paceOf, secondFactor, slower } from "./pace.js";
Object.assign(L, { Pacer, agree, factorFor, secondFactor, paceOf, slower });
L.nA = (s) => [...L.len.keys()].filter((k) => k.startsWith(s + ":")).length;
L.brief = (r) => ({ n: r.words.length, bad: r.words.filter(L.bad).map((w) => w.key + " " + w.state + " " + (w.slip ? w.slip.kind + " " + w.slip.expected + ">" + w.slip.heard : w.heard)), ext: r.extras.map((e) => e.after + "+" + e.heard) });
/** As the page does it live: small pieces, a look at the pace every 0.6 s. */
L.live = async (s, a, pcm, b = a) => {
  const q = L.t.startMemorization({ surah: s, fromAyah: a, toAyah: b }, { confirm: { after: "next-word" }, pronunciation: { classes: SLIP_CLASSES } });
  const own = [];
  q.subscribe((e) => e.type === "checker" && own.push([key(e.location), e.errorClass, e.state]));
  const l = new Listener(L.asset.inventory.compact_tokens, L.net);
  q.onAudio((x) => l.hear(x));
  const g = new Pacer();
  for (let i = 0; i < pcm.length; i += 9600) {
    const x = g.push(pcm.subarray(i, i + 9600));
    if (x.length) await q.pushAudio(x, 16000);
    l.take(q.evidence());
    g.follow(l.sounds);
  }
  await q.pushAudio(L.join([g.rest(), new Float32Array(8000)]), 16000);
  await q.end();
  l.take(q.evidence());
  q.dispose();
  const W = L.words(s, a, b);
  const c = compare(W, l.heard, { done: true });
  markSlips(c, W, l, new Map(own.filter((x) => x[2] === "confirmed" && SLIP_CLASSES.includes(x[1])).map((x) => [x[0], x[1]])));
  return { l, W, own, pace: g.overall(l.sounds), turns: g.turns, ...c };
};
const HADR = { ameri: "x002_202xxxxxxxxxxx", hanif: "002_2zzzzzz0220501", haram: "00ssssssssssssss726" };
/** Whole surahs of people who really read fast, with the place of every word. */
L.H = [];
L.load = async (rec, surahs, f = 1.8) => {
  for (const s of surahs)
    try {
      const pcm = await L.audio(`https://archive.org/download/${HADR[rec]}/${String(s).padStart(3, 0)}.mp3`);
      if (pcm.length > 16000 * 60) continue;
      const r = await L.run(s, 1, slower(pcm, f), L.nA(s));
      const S = r.l.sounds;
      const quiet = (t) => { // the quietest moment near t
        let best = t, top = Infinity;
        for (let u = t - 480; u <= t + 480; u += 80) {
          let e = 0;
          for (let i = 0; i < 160; i++) e += (pcm[u + i] ?? 0) ** 2;
          if (e < top) (top = e), (best = u + 80);
        }
        return Math.max(0, best);
      };
      const at = r.words.map((w) => (w.heard ? quiet(Math.round(((S[w.from].start * 0.04 - 0.09) / f) * 16000)) : -1));
      L.H.push({ rec, s, pcm, words: r.words.map((w, i) => ({ key: w.key, f: r.W[i].forms[0], ok: w.state === "said" && r.words[i + 1]?.state !== "missed", a: at[i], b: at[i + 1] ?? pcm.length })), slow: L.brief(r) });
    } catch (e) {
      L.errors.push(rec + s + " " + e.message);
    }
};
const ayah = (k) => +k.split(":")[1];
/** One mistake put into real fast recitation. */
L.fastMake = (kind) => {
  const all = L.H.flatMap((h) => h.words.map((w, i) => ({ h, w, i }))).filter((x) => x.w.ok);
  const cut = (x) => x.h.pcm.slice(x.w.a, x.w.b);
  let t, d;
  for (let tries = 0; tries < 3000; tries++) {
    t = pick(all);
    d = pick(all);
    const f = t.w.f, g = d.w.f;
    const n = t.h.words.length;
    if (t.i < 2 || t.i > n - 3 || !t.h.words[t.i + 1].ok || t.w.b - t.w.a < 1600) continue;
    if (/missed|swapped|clean/.test(kind)) break;
    if (/wrong|added/.test(kind)) { if (g.length > 4 && d.w.b - d.w.a > 3200 && distance(f, g) / Math.max(weight(f), weight(g)) > 0.5) break; continue; }
    // One sound apart. Look for a donor for this very word.
    const ds = all.filter((o) => { const y = o.w.f; if (y.length !== f.length || y === f) return false; const k = [...f].findIndex((c, i) => c !== y[i]); if (f.slice(k + 1) !== y.slice(k + 1)) return false; const v = "aiu".includes(f[k]) && "aiu".includes(y[k]); return kind === "end" ? v && k === f.length - 1 : kind === "mid" ? v && k < f.length - 1 : !V.includes(f[k]) && !V.includes(y[k]); });
    if (ds.length) { d = pick(ds); break; }
    t = null;
  }
  if (!t) return null;
  const W = t.h.words, a1 = Math.max(1, ayah(t.w.key) - 1), b1 = Math.min(ayah(W.at(-1).key), ayah(t.w.key) + 1);
  const span = W.filter((w) => ayah(w.key) >= a1 && ayah(w.key) <= b1);
  const p0 = span[0].a < 0 ? 0 : span[0].a, p1 = span.at(-1).b, P = t.h.pcm;
  const parts = { clean: () => [P.subarray(p0, p1)], missed: () => [P.subarray(p0, t.w.a), P.subarray(t.w.b, p1)], swapped: () => [P.subarray(p0, t.w.a), P.subarray(W[t.i + 1].a, W[t.i + 1].b), cut(t), P.subarray(W[t.i + 1].b, p1)], added: () => [P.subarray(p0, t.w.b), cut(d), P.subarray(t.w.b, p1)] };
  return { kind, rec: t.h.rec, s: t.h.s, a: a1, b: b1, key: t.w.key, what: t.w.f + ">" + d.w.f, keys: span.map((w) => w.key), pcm: L.join((parts[kind] ?? (() => [P.subarray(p0, t.w.a), cut(d), P.subarray(t.w.b, p1)]))()) };
};
L.score = (m, r) => {
  const i = r.words.findIndex((w) => w.key === m.key);
  const reach = /missed|swapped|added/.test(m.kind) ? 1 : 0;
  const hit = m.kind !== "clean" && (r.words.some((w, j) => Math.abs(j - i) <= reach && L.bad(w)) || (/added|swapped|wrong/.test(m.kind) && r.extras.length > 0));
  const far = r.words.filter((w, j) => m.kind === "clean" || Math.abs(j - i) > 1);
  return { hit: +hit, off: far.filter(L.bad).length, of: far.length };
};
/** ways: name -> (m, results so far) => result */
L.T = [];
L.fast = async (kinds, each, ways) => {
  for (let i = 0; i < each; i++)
    for (const kind of kinds) {
      const m = L.fastMake(kind);
      if (!m) continue;
      const o = { m: { ...m, pcm: null }, r: {} }, res = {};
      try {
        for (const w in ways) (res[w] = await ways[w](m, res)), (o.r[w] = { ...L.score(m, res[w]), ...L.brief(res[w]), pace: res[w].pace });
        L.T.push(o);
      } catch (e) {
        L.errors.push(kind + " " + e.message);
      }
    }
};
L.tsum = () => {
  const o = {};
  for (const t of L.T) for (const w in t.r) { const x = ((o[w] ??= {})[t.m.kind] ??= [0, 0]); x[0] += t.r[w].hit; x[1]++; const f = (o[w].false ??= [0, 0]); f[0] += t.r[w].off; f[1] += t.r[w].of; }
  return Object.entries(o).map(([w, k]) => w + ": " + Object.entries(k).map(([a, b]) => a + " " + b.join("/")).join(", ")).join("\n");
};
L.hsum = () => L.H.map((h) => h.rec + h.s + " " + (h.pcm.length / 16000).toFixed(0) + "s " + h.slow.bad.length + "/" + h.slow.n).join(", ");

/** The whole new way: live, then again if it was fast. */
L.full = async (s, a, pcm, b, live) => {
  live ??= await L.live(s, a, pcm, b);
  const f = L.secondFactor(live.pace);
  if (f === 1) return { ...live, f };
  const r = await L.run(s, a, L.slower(pcm, f), b);
  return { ...r, ...L.agree(r, live), pace: live.pace, f };
};
L.WAYS = { now: (m) => L.run(m.s, m.a, m.pcm, m.b), live: (m) => L.live(m.s, m.a, m.pcm, m.b), full: (m, r) => L.full(m.s, m.a, m.pcm, m.b, r.live) };
/** Ordinary recitation: the same trials for the current version and the new one. */
L.ordinary = async (kinds, recs, each, speed) => {
  const run = L.run;
  L.run = async (s, a, pcm) => {
    const old = await run(s, a, pcm);
    L.run = run;
    const now = await L.full(s, a, pcm, a);
    L.run = hook;
    L.N.push({ old, now });
    return old;
  };
  const hook = L.run;
  L.N = L.N ?? [];
  const from = L.R.length;
  try {
    await L.daily(kinds, recs, each, speed);
  } finally {
    L.run = run;
  }
  L.R.slice(from).forEach((t, i) => (t.now = L.judge(t.m, L.N[from + i].now), t.f = L.N[from + i].now.f, t.pace = L.N[from + i].now.pace));
};
L.osum = () => {
  const o = {};
  for (const t of L.R) {
    for (const g of [t.m.kind, "slowed " + (t.f > 1)]) {
      const x = (o[g] ??= { n: 0, old: 0, now: 0, oldFalse: 0, nowFalse: 0, words: 0 });
      x.n++; x.old += t.j.hit; x.now += t.now.hit; x.oldFalse += t.j.off + t.j.ext; x.nowFalse += t.now.off + t.now.ext; x.words += t.j.of;
    }
  }
  return Object.entries(o).map(([k, x]) => `${k}: old ${+x.old} now ${+x.now} of ${x.n}, false old ${x.oldFalse} now ${x.nowFalse} of ${x.words}`).join("\n");
};

/** What a room and a laptop microphone do: echo, lost bass and treble, hiss. */
L.room = (x, { rt = 0.5, wet = 0.5, snr = 18, level = 0.1 } = {}) => {
  const n = Math.round(rt * 16000), h = new Float32Array(n);
  for (let k = 0; k < 90; k++) {
    const at = Math.floor(120 + rnd() ** 1.5 * (n - 130));
    h[at] += (rnd() < 0.5 ? -1 : 1) * Math.exp((-6.9 * at) / n) * (0.5 + rnd());
  }
  let e = 0;
  for (const v of h) e += v * v;
  const taps = [...h].map((v, i) => [i, (v * wet) / Math.sqrt(e)]).filter((t) => t[1]);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let v = x[i];
    for (const [d, g] of taps) if (i >= d) v += g * x[i - d];
    y[i] = v;
  }
  let lo = 0, hp = 0, p = 0, r = 0;
  for (let i = 0; i < y.length; i++) {
    hp = 0.94 * (hp + y[i] - p); // about 150 Hz and up
    p = y[i];
    lo += 0.85 * (hp - lo);
    y[i] = lo;
    r += lo * lo;
  }
  r = Math.sqrt(r / y.length);
  const hiss = r * 10 ** (-snr / 20) * Math.sqrt(3);
  for (let i = 0; i < y.length; i++) y[i] = (level / r) * (y[i] + (rnd() * 2 - 1) * hiss);
  return y;
};
/** The app's buzz, as a laptop's own microphone hears it from the speaker. */
const BUZZ = Float32Array.from({ length: 3360 }, (_, i) => {
  const t = (i / 16000) % 0.12;
  const g = t < 0.008 ? t / 0.008 : t < 0.06 ? 1 : t < 0.08 ? (0.08 - t) / 0.02 : 0;
  let v = 0;
  for (let k = 1; k < 40; k += 2) v += Math.sin(2 * Math.PI * 165 * k * (i / 16000)) / k;
  return g * v * (4 / Math.PI);
});
/** Live listening that buzzes at every new mark, loud: the buzz against the voice. Then the second check. */
L.buzzed = async (s, a, pcm, b, loud) => {
  pcm = pcm.slice();
  let e = 0, m = 0;
  for (const v of pcm) if (Math.abs(v) > 0.01) (e += v * v), m++;
  const gain = loud * Math.sqrt(e / m);
  const q = L.t.startMemorization({ surah: s, fromAyah: a, toAyah: b }, { confirm: { after: "next-word" }, pronunciation: { classes: SLIP_CLASSES } });
  const own = new Map();
  q.subscribe((x) => x.type === "checker" && x.state === "confirmed" && SLIP_CLASSES.includes(x.errorClass) && own.set(key(x.location), x.errorClass));
  const l = new Listener(L.asset.inventory.compact_tokens, L.net), g = new Pacer(), W = L.words(s, a, b), told = new Set();
  q.onAudio((x) => l.hear(x));
  let before = new Set(), buzzes = 0;
  const look = (done) => { const c = compare(W, l.heard, { done }); markSlips(c, W, l, own); return c; };
  for (let i = 0; i < pcm.length; i += 9600) {
    const x = g.push(pcm.subarray(i, i + 9600));
    if (x.length) await q.pushAudio(x, 16000);
    l.take(q.evidence());
    g.follow(l.sounds);
    const c = look(false), now = new Set(c.words.filter((w) => w.settled && L.bad(w)).map((w) => w.key));
    const news = [...now].filter((k) => before.has(k) && !told.has(k));
    before = now;
    if (news.length) {
      news.forEach((k) => told.add(k));
      buzzes++;
      if (gain) for (let j = 0; j < BUZZ.length; j++) if (i + 10400 + j < pcm.length) pcm[i + 10400 + j] += gain * BUZZ[j];
    }
  }
  await q.pushAudio(L.join([g.rest(), new Float32Array(8000)]), 16000);
  await q.end();
  l.take(q.evidence());
  q.dispose();
  const live = { l, W, own: [], pace: g.overall(l.sounds), turns: g.turns, ...look(true) };
  return { ...(await L.full(s, a, pcm, b, live)), buzzes, live };
};
const HF = "https://datasets-server.huggingface.co/";
/** Ordinary people on their own phones and computers (RetaSy, CC BY 4.0). */
L.people = async (label, offset, n) => {
  const u = `${HF}filter?dataset=RetaSy%2Fquranic_audio_dataset&config=default&split=train&where=${encodeURIComponent(`"final_label"='${label}'`)}&offset=${offset}&length=${n}`;
  return (await (await fetch(u)).json()).rows.map((r) => r.row);
};
L.marks = (r) => r.words.filter(L.bad).length + r.extras.length;
