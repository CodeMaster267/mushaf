// Where ash-Shuraim's words are (public/data/shuraim): every word of the Quran is there, in an order he could have said it. Run with: node test/shuraim.mjs
import fs from "node:fs";
Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {} }, Audio: class { addEventListener() {} }, addEventListener() {}, document: { addEventListener() {}, documentElement: {} } });
const { between } = await import("../src/audio.js");
let bad = 0, words = 0, back = 0, joined = 0, short = []; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, v ? "" : JSON.stringify(x).slice(0, 600)); };
const read = (f) => JSON.parse(fs.readFileSync(`public/data/${f}.json`)), miss = [], order = [], over = [], skip = [], none = [];
for (let s = 1; s <= 114; s++) {
  const W = read(`words/${s}`), T = read(`shuraim/${s}`); if (W.length !== T.length) miss.push(s);
  W.forEach((w, a) => {
    const t = T[a] || [], l = Array.from({ length: t.length / 3 }, (_, i) => t.slice(3 * i, 3 * i + 3)), at = `${s}:${a + 1}`, n = w.length; words += n;
    for (let k = 1; k <= n; k++) if (!l.some((x) => x[0] === k)) miss.push(`${at}:${k}`);
    if (l.some((x) => x[0] < 1 || x[0] > n || !x.every(Number.isInteger))) over.push(at);
    l.forEach(([k, from, to], i) => { const p = l[i - 1]; if (to - from < 60) short.push(`${at}:${k} ${to - from}`); if (!p) return; if (from < p[1]) order.push(at); if (k > p[0] + 1) skip.push(`${at}:${p[0]}>${k}`); if (k <= p[0]) back++; if (from < p[2]) joined++; if (from < p[2] - 60) over.push(`${at}:${k} overlaps ${p[2] - from}`); });
    for (const [m, e] of [[2, n - 1], [1, 2], [n - 1, n], [Math.ceil(n / 2), Math.ceil(n / 2)]]) if (m >= 1 && e >= m && e <= n) { const x = between(l.map((y) => [0, ...y]), m, e, true); if (!(x.to > x.from) || (m > 1 && x.segments[0][1] !== m) || (e < n && x.segments.at(-1)[1] !== e)) none.push(`${at} ${m}-${e}`); }
  });
}
ok("77,432 words", words === 77432, words); ok("every one has its place", !miss.length, miss.slice(0, 20)); ok("none that isn't there", !over.length, over.slice(0, 20)); ok("in the order they're said", !order.length, order.slice(0, 20)); ok("he never skips ahead", !skip.length, skip.slice(0, 20)); ok("none too short to hear", !short.length, short.slice(0, 30)); ok("every part can be cut", !none.length, none.slice(0, 20));
console.log(`he goes back ${back} times; ${joined} words run into the one before`); console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
