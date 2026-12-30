// Similar ayahs, from public/data/text/hafs.json and a published list for huffaz (github.com/Waqar144/quran_mutashabihat_data, CC0, after Qari Idrees Al Asim).
// node tools/alike.mjs path/to/mutashabiha_data.json   writes data/alike.json (what the reader sees) and data/similar.json (what quizzes are made from)
import fs from "node:fs"; import { align, plain } from "../src/alike.js";
const D = new URL("../public/data/", import.meta.url), text = JSON.parse(fs.readFileSync(new URL("text/hafs.json", D))), list = JSON.parse(fs.readFileSync(process.argv[2]));
const keys = [], N = []; text.forEach((s, i) => s.forEach((t, j) => { keys.push(`${i + 1}:${j + 1}`); N.push(plain(t.split(" "))); }));
const inAyahs = new Map(); N.forEach((w) => new Set(w).forEach((x) => inAyahs.set(x, (inAyahs.get(x) || 0) + 1)));
const rare = (x) => Math.log(N.length / inAyahs.get(x)); // a shared rare word says more than a shared common one
const score = (i, j) => { const p = align(N[i], N[j]); return { n: p.reduce((t, [x]) => t + rare(N[i][x]), 0), len: p.length, part: p.length / Math.max(N[i].length, N[j].length) }; };
const id = (i, j) => Math.min(i, j) * 10000 + Math.max(i, j), runs = (n) => { const m = new Map(); N.forEach((w, i) => { for (let j = 0; j + n <= w.length; j++) { const k = w.slice(j, j + n).join(" "); (m.get(k) ?? m.set(k, new Map()).get(k)).set(i, j); } }); return m; };

// 1. Near matches: pairs that share a few words in a row anywhere, lined up in full.
const found = new Map(), tried = new Set();
for (const [n, most] of [[3, 120], [2, 25], [1, 6]]) for (const s of runs(n).values()) { if (s.size < 2 || s.size > most) continue; const l = [...s.keys()]; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
  const k = id(l[i], l[j]); if (tried.has(k)) continue; tried.add(k); const r = score(l[i], l[j]); if (r.n >= 16 || (r.part >= 0.6 && r.len >= 3 && r.n >= 8)) found.set(k, r); } }
// 2. The published list. Its passages of several ayahs are matched ayah by ayah, each to the closest one. It counts ayahs from 0.
const listed = new Map(); let rows = 0, unmatched = [];
for (const e of Object.values(list).flat()) for (const m of e.muts) { rows++; const A = [e.src.ayah].flat(), B = [m.ayah].flat(); let any = false;
  for (const [X, Y] of [[A, B], [B, A]]) for (const x of X) { const [r, y] = Y.map((y) => [score(x, y), y]).sort((p, q) => q[0].n - p[0].n)[0]; if (x === y || (A.length + B.length > 2 && r.n < 5)) continue; any = true; const k = id(x, y); if (!listed.has(k)) listed.set(k, r); }
  if (!any) unmatched.push(`${A.map((x) => keys[x])} | ${B.map((x) => keys[x])}`); }
const had = [...listed.keys()].filter((k) => found.has(k)).length; for (const [k, r] of listed) found.set(k, r);
// 3. Every ayah with its closest first: from the list, then by how much they share.
const of = new Map(), put = (i, j, k, r) => (of.get(i) ?? of.set(i, []).get(i)).push([j, listed.has(k) ? 2 : r.n >= 24 || (r.part >= 0.7 && r.n >= 12) ? 1 : 0, r.n * (0.5 + r.part)]);
for (const [k, r] of found) { const i = Math.floor(k / 10000), j = k % 10000; put(i, j, k, r); put(j, i, k, r); }
const ayahs = {}; for (const i of [...of.keys()].sort((a, b) => a - b)) { const l = of.get(i).sort((a, b) => (b[1] === 2) - (a[1] === 2) || b[2] - a[2]); ayahs[keys[i]] = l.filter((x, n) => x[1] === 2 || n < 14 || N[i].join() === N[x[0]].join()).map(([j, f]) => [keys[j], f]); }
// 4. Phrases of four or more words that come back in many ayahs. One that mostly sits on top of a phrase already kept is left out.
const phrases = [], covered = new Set(), all = []; for (let n = 4; n <= 12; n++) for (const s of runs(n).values()) if (s.size >= 8) all.push([n, s]);
all.sort((a, b) => b[1].size * b[0] ** 1.5 - a[1].size * a[0] ** 1.5);
for (const [n, s] of all) { const at = [...s], over = at.filter(([i, j]) => { let c = 0; for (let k = j; k < j + n; k++) if (covered.has(i * 1000 + k)) c++; return c >= 2; }).length; if (over > at.length * 0.4) continue;
  for (const [i, j] of at) for (let k = j; k < j + n; k++) covered.add(i * 1000 + k); phrases.push([n, at.map(([i, j]) => [keys[i], j])]); }
phrases.sort((a, b) => b[1].length - a[1].length);
fs.writeFileSync(new URL("alike.json", D), JSON.stringify({ ayahs, phrases }));

// Quizzes need one thing more: the same words up to a point, then different ones. [other ayah, where the run starts here, where it starts there, its length]
const quiz = {}; let pairs = 0;
for (const k in ayahs) { const i = keys.indexOf(k), out = []; for (const [o] of ayahs[k]) { const j = keys.indexOf(o), p = align(N[i], N[j]); let best = null, run = null; for (const [x, y] of p) { run = run && run[0] + run[2] === x && run[1] + run[2] === y ? [run[0], run[1], run[2] + 1] : [x, y, 1]; if (!best || run[2] > best[2]) best = run; } if (best && best[2] >= 3) out.push([o, ...best]); } if (out.length) { quiz[k] = out; pairs += out.length; } }
fs.writeFileSync(new URL("similar.json", D), JSON.stringify(quiz));
const pages = JSON.parse(fs.readFileSync(new URL("index.json", D))).pages.indopak, per = {}; let strong = 0; for (const k in ayahs) if (ayahs[k].some((x) => x[1])) { strong++; const [s, a] = k.split(":"), p = pages[s - 1][a - 1]; per[p] = (per[p] || 0) + 1; }
console.log({ ayahs: Object.keys(ayahs).length, strong, perPage: strong / 610, busiest: Math.max(...Object.values(per)), pairs: found.size, listedRows: rows, listedPairs: listed.size, alsoFoundHere: had, unmatched, phrases: phrases.length, quizAyahs: Object.keys(quiz).length, kb: fs.statSync(new URL("alike.json", D)).size >> 10, quizKb: fs.statSync(new URL("similar.json", D)).size >> 10 });
for (const [n, l] of phrases) console.log(l.length, N[keys.indexOf(l[0][0])].slice(l[0][1], l[0][1] + n).join(" "));
