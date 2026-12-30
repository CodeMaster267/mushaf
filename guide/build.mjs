// Builds the guide and its practice app from the real app's source, so the two can't drift apart.
import { createRequire } from "node:module";
import { cp, mkdir, rm, copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const root = new URL(".", import.meta.url).pathname; process.chdir(root);
const { build } = createRequire(new URL("../app/package.json", import.meta.url))("esbuild");
const A = "../app/", nm = A + "node_modules/";
await rm("dist", { recursive: true, force: true }); await mkdir("dist/f", { recursive: true }); await mkdir("dist/ort");
await cp(A + "public", "dist", { recursive: true, filter: (f) => !/_headers$|manifest\.webmanifest$/.test(f) });
await cp("public", "dist", { recursive: true });
for (const w of [400, 500, 600]) for (const [k, x] of [["latin", ""], ["latin-ext", "x"]]) await copyFile(`${nm}@fontsource/spectral/files/spectral-${k}-${w}-normal.woff2`, `dist/f/spectral-${w}${x}.woff2`);
await copyFile(A + "src/style.css", "dist/app.css"); await copyFile("src/guide.css", "dist/guide.css");
await copyFile(nm + "@tilawa/core/assets/ref-v6-45.json", "dist/ref.json");
for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) await copyFile(`${nm}onnxruntime-web/dist/${f}`, `dist/ort/${f}`);

const once = (text, from, to, where) => { if (text.split(from).length !== 2) throw Error(`${where} no longer has exactly one ${JSON.stringify(from)}. Update guide/build.mjs.`); return text.replace(from, () => to); };
const edit = (edits, sync) => ({ name: "edit", setup(b) {
  if (sync) b.onResolve({ filter: /^\.\/sync\.js$/ }, () => ({ path: path.resolve(sync) }));
  b.onLoad({ filter: /app\/src\/\w+\.js$/ }, async ({ path: p }) => { let t = await readFile(p, "utf8"); const n = path.basename(p); for (const [from, to] of edits[n] || []) t = once(t, from, to, n); return { contents: t, loader: "js" }; });
} });
const common = { bundle: true, splitting: true, format: "esm", minify: true, target: "safari16", outdir: "dist", alias: { "onnxruntime-web/all": "onnxruntime-web/wasm" }, chunkNames: "c/[name]-[hash]", nodePaths: [path.resolve(nm)] };
await build({ ...common, entryPoints: { practice: A + "src/main.js" }, plugins: [edit({ "main.js": [['location.hostname === "localhost"', "true"]], "state.js": [['"quran.v1"', '"practice.v1"']] }, "src/sync-demo.js")] });
await build({ ...common, entryPoints: { guide: "src/main.js" }, plugins: [edit({ "state.js": [['"quran.v1"', '"guide.v1"']] })] });

let html = await readFile(A + "src/index.html", "utf8");
html = once(html, '"quran.v1"', '"practice.v1"', "index.html"); html = once(html, 'href="style.css"', 'href="app.css"', "index.html");
html = once(html, 'src="main.js"', 'src="practice.js"', "index.html"); html = once(html, "<script type", '<script>window.VERSION="dev"</script>\n<script type', "index.html");
html = once(html, '<link rel="manifest" href="manifest.webmanifest">', "", "index.html"); html = once(html, "<title>Quran</title>", "<title>Practice copy of Quran</title>", "index.html");
await writeFile("dist/practice.html", html);
await copyFile("src/index.html", "dist/index.html");

// Sample quizzes, made by the same code that makes ChatGPT's, so they are real questions about real ayahs.
const J = async (n) => JSON.parse(await readFile(`${A}public/data/${n}.json`, "utf8"));
const { prepare, make } = await import("../app/worker/quizmaker.js");
const d = prepare(await J("text/hafs"), await J("similar"), await J("index"));
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const quiz = (id, title, note, asked) => { const r = make(d, asked, rnd); if (r.errors) throw Error(r.errors.join("\n")); return { id, title, note, questions: r.questions }; };
await writeFile("dist/data/quizzes.json", JSON.stringify([
  quiz("shaky", "Your shaky pages", "", [{ type: "similar_ayahs", ayah: "2:13" }, { type: "what_comes_next", ayah: "2:9" }, { type: "carry_on", ayah: "2:11", count: 3 }, { type: "which_page", ayah: "2:26" }]),
  quiz("mulk", "Al-Mulk, what comes next", "", [{ type: "what_comes_next", ayah: "67:2" }, { type: "what_comes_next", ayah: "67:6" }, { type: "carry_on", ayah: "67:8", count: 2 }]),
  quiz("endings", "Endings that get mixed up", "", [{ type: "similar_ayahs", ayah: "2:8" }, { type: "similar_ayahs", ayah: "2:13" }]),
]));
console.log("built the guide");
