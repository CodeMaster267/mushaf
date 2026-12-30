// Word meanings (kmaslesa word-by-word data), roots and lemmas (Quranic Arabic Corpus via quran-search-engine), similar ayahs (computed), surah list.
import fs from 'node:fs';
import { loadWordMap, loadMorphology } from '/tmp/npm/quran-search-engine/package/dist/index.mjs';
const OUT = process.argv[2], TJ = JSON.parse(fs.readFileSync('/tmp/build/tajweed.json')), W = TJ.words;
const src = JSON.parse(fs.readFileSync('/tmp/npm/_kmaslesa_holy-quran-word-by-word-full-data/package/data.json')), en = {}, tl = {};
for (const p of src) for (const a of p.ayahs) for (const w of a.words) if (w.char_type_name === 'word') { (en[w.parentAyahVerseKey] ??= [])[w.position - 1] = w.translation.text; (tl[w.parentAyahVerseKey] ??= [])[w.position - 1] = w.transliteration.text; }
const strip = s => s.replace(/[\u0670]/g, '').replace(/[^\u0621-\u063A\u0641-\u064A\u0671]/g, '').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
const withA = s => strip(s.replace(/\u0670/g, 'ا'));
const M = new Map(); for (const [k, v] of await loadWordMap()) { if (!M.has(strip(k))) M.set(strip(k), v); }
const mo = await loadMorphology(), gidOf = {}, G = Object.keys(W); G.forEach((k, i) => gidOf[k] = i + 1); const morph = g => mo instanceof Map ? mo.get(g) : mo[g]; const occ = {}; const hz = x => x.replace(/[أإآؤئء]/g, 'ا').replace(/ى/g, 'ي').replace(/-/g, ' ');
G.forEach((k, i) => { for (const r of new Set(morph(i + 1)?.roots ?? [])) (occ[hz(r)] ??= []).push(k); });
let dropped = 0, hit = 0, tot = 0, off = []; const by = {};
for (const [k, ws] of Object.entries(W)) { const [s, a] = k.split(':').map(Number), e = en[k] ?? [];
  if (e.length !== ws.length) off.push([k, ws.length, e.length]);
  (by[s] ??= [])[a - 1] = ws.map((w, i) => { let r = M.get(strip(w)) ?? M.get(withA(w)); tot++; const m = morph(gidOf[k]); if (r?.root && !m?.roots?.some(x => hz(x) === hz(r.root))) { r = null; dropped++; } if (r) hit++; return [e.length === ws.length ? e[i] : '', e.length === ws.length ? tl[k][i] : '', hz(r?.root ?? ''), r?.lemma ?? '']; }); }
fs.mkdirSync(OUT + '/words', { recursive: true }); for (const s in by) fs.writeFileSync(`${OUT}/words/${s}.json`, JSON.stringify(by[s]));
fs.writeFileSync(OUT + '/roots.json', JSON.stringify(occ));
console.log('roots not in that ayah, left out', dropped, 'root/lemma found', hit, 'of', tot, 'word count differs', off);
// similar ayahs: the longest run of words two ayahs share. Runs of 4+ words found in at most 12 places count, or 3+ covering most of a short ayah.
const keys = Object.keys(W), N = keys.map(k => W[k].map(withA)), idx = new Map();
const n0 = 4; N.forEach((ws, i) => { for (let j = 0; j + n0 <= ws.length; j++) { const g = ws.slice(j, j + n0).join(' '); (idx.get(g) ?? idx.set(g, []).get(g)).push([i, j]); } });
const sim = {}; let pairs = 0;
N.forEach((ws, i) => { const best = new Map();
  for (let j = 0; j + n0 <= ws.length; j++) { const L = idx.get(ws.slice(j, j + n0).join(' ')); if (L.length > 12) continue;
    for (const [i2, j2] of L) { if (i2 === i) continue; let n = n0; while (j + n < ws.length && j2 + n < N[i2].length && ws[j + n] === N[i2][j2 + n]) n++; if ((best.get(i2)?.[2] ?? 0) < n) best.set(i2, [j, j2, n]); } }
  const r = [...best].sort((a, b) => b[1][2] - a[1][2]).slice(0, 12).map(([i2, [j, j2, n]]) => [keys[i2], j, j2, n]); if (r.length) { sim[keys[i]] = r; pairs += r.length; } });
fs.writeFileSync(OUT + '/similar.json', JSON.stringify(sim)); console.log('ayahs with similar ayahs', Object.keys(sim).length, 'links', pairs, JSON.stringify(sim['2:5']), JSON.stringify(sim['55:13'] ?? null));
fs.mkdirSync(OUT + '/text', { recursive: true }); fs.writeFileSync(OUT + '/text/hafs.json', JSON.stringify(Object.entries(W).reduce((o, [k, w]) => { const [s, a] = k.split(':'); (o[s - 1] ??= [])[a - 1] = w.join(' '); return o; }, [])));
