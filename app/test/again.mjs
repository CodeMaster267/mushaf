// Which parts of a fast recitation are listened to again.
import { build } from "esbuild"; import { pathToFileURL } from "node:url"; import fs from "node:fs";
const out = fs.mkdtempSync("/tmp/again-") + "/l.mjs"; await build({ entryPoints: ["src/recite/listen.js"], bundle: true, format: "esm", platform: "node", outfile: out, external: ["onnxruntime-web*", "@tilawa/core/web"], alias: {}, logLevel: "error" , plugins: [{ name: "web", setup(b) { b.onResolve({ filter: /core\/web$/ }, () => ({ path: "web", namespace: "x" })); b.onLoad({ filter: /.*/, namespace: "x" }, () => ({ contents: "export const createTilawa=0,prepareMicrophone=0" })); } }] });
const { stretches } = await import(pathToFileURL(out)); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, v ? "" : JSON.stringify(x)); };
const make = (n, marks) => Array.from({ length: n }, (_, i) => ({ word: { i }, said: true, kind: marks.includes(i) ? "wrong" : null, from: i * 5, to: i * 5 + 5 })), time = (s) => s * 0.1; // half a second a word
let r = stretches(make(30, []), 29, time); ok("nothing marked, nothing heard again", !r.length, r);
r = stretches(make(30, [4]), 29, time); ok("a short one is heard again whole", r.length === 1 && r[0].a === 0 && r[0].z === 29 && r[0].to === Infinity && isFinite(r[0].long), r);
r = stretches(make(400, [100, 104, 300]), 399, time); ok("a long one only around the marks, joined when close", r.length === 2 && r[0].a <= 93 && r[0].z >= 109 && r[1].a <= 293 && r.every((x) => x.long < 20 && isFinite(x.long)), r);
r = stretches(make(2000, Array.from({ length: 200 }, (_, i) => i * 10)), 1999, time); ok("never more than a minute", r.reduce((n, x) => n + x.long, 0) <= 60 && r.length, r);
r = stretches(make(400, [0, 399]), 399, time); ok("marks at both ends", r.length === 2 && r[0].from === 0 && r[1].z === 399 && isFinite(r[1].to), r);
console.log(bad ? `${bad} FAILED` : "all passed"); process.exit(bad ? 1 : 0);
