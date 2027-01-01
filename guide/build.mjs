// Builds the guide and its practice app from the real app's source, so the two can't drift apart.
// On its own (node build.mjs) it writes a complete copy to dist/. The app's build calls guide() to put it at /guide/, sharing the app's data.
import { createRequire } from "node:module";
import { cp, mkdir, rm, copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, "../app"), nm = path.join(app, "node_modules"), src = (f) => path.join(here, "src", f);
const once = (text, from, to, where) => { if (text.split(from).length !== 2) throw Error(`${where} no longer has exactly one ${JSON.stringify(from)}. Update guide/build.mjs.`); return text.replace(from, () => to); };

/** out: folder to write. data: where the pages fetch the app's data from. */
export async function guide({ out, data }) {
  const { build } = createRequire(path.join(app, "package.json"))("esbuild"), O = (f) => path.join(out, f);
  await mkdir(O("f"), { recursive: true });
  for (const w of [400, 500, 600]) for (const [k, x] of [["latin", ""], ["latin-ext", "x"]]) await copyFile(path.join(nm, `@fontsource/spectral/files/spectral-${k}-${w}-normal.woff2`), O(`f/spectral-${w}${x}.woff2`));
  await copyFile(path.join(app, "src/style.css"), O("app.css")); await copyFile(src("guide.css"), O("guide.css"));
  for (const n of [180, 192]) await copyFile(path.join(app, `public/icon-${n}.png`), O(`icon-${n}.png`));

  const book = ["fetch(`data/${path}.json`)", "fetch(`" + data + "${path}.json`)"];
  const edit = (edits, stand = {}) => ({ name: "edit", setup(b) {
    for (const [name, file] of Object.entries(stand)) b.onResolve({ filter: new RegExp(`(^|/)${name}$`) }, (a) => (/(app|guide)\/src/.test(a.importer) ? { path: src(file) } : null));
    b.onLoad({ filter: /app\/src\/\w+\.js$/ }, async ({ path: p }) => { let t = await readFile(p, "utf8"); const n = path.basename(p); for (const [from, to] of edits[n] || []) t = once(t, from, to, n); return { contents: t, loader: "js" }; });
  } });
  const people = { "who\\.js": "who-demo.js", "readers\\.js": "readers-demo.js" }; // made-up readers, since anyone with the link can open these
  const common = { bundle: true, splitting: true, format: "esm", minify: true, target: "safari16", outdir: out, chunkNames: "c/[name]-[hash]", nodePaths: [nm] };
  await build({ ...common, entryPoints: { practice: path.join(app, "src/main.js") }, plugins: [edit({
    "main.js": [['if (location.hostname === "localhost") window.__t', "window.__t"], ["iphone = /iPhone/.test(navigator.userAgent)", "iphone = false"]],
    "state.js": [['"quran.v1"', '"practice.v1"']], "book.js": [book],
  }, { "sync\\.js": "sync-demo.js", "listen\\.js": "listen-demo.js", "voice\\.js": "voice-demo.js", "mic\\.js": "mic-demo.js", ...people })] });
  await build({ ...common, entryPoints: { guide: src("main.js") }, plugins: [edit({ "state.js": [['"quran.v1"', '"guide.v1"']], "book.js": [book] }, { "recite\\.js": "recite-demo.js", "mic\\.js": "mic-demo.js", ...people })] });

  let html = await readFile(path.join(app, "src/index.html"), "utf8");
  for (const [from, to] of [['"quran.v1"', '"practice.v1"'], ['"quran."+localStorage.getItem("quran.who")', '"practice."+localStorage.getItem("practice.who")'], ['href="style.css"', 'href="app.css"'], ['src="main.js"', 'src="practice.js"'], ["<script type", '<script>window.VERSION="dev"</script>\n<script type'], ['<link rel="manifest" href="manifest.webmanifest">', ""], ["<title>Quran</title>", "<title>Practice copy of Quran</title>"]]) html = once(html, from, to, "index.html");
  await writeFile(O("practice.html"), html);
  await writeFile(O("index.html"), (await readFile(src("index.html"), "utf8")).replaceAll("data/", data));

  // Sample quizzes, made by the same code that makes ChatGPT's, so they are real questions about real ayahs.
  const J = async (n) => JSON.parse(await readFile(path.join(app, `public/data/${n}.json`), "utf8")), text = await J("text/hafs"), alike = await J("alike");
  const { prepare, make } = await import("../app/worker/quizmaker.js"), d = prepare(text, await J("similar"), await J("index"));
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const quiz = (id, title, asked) => { const r = make(d, asked, rnd); if (r.errors) throw Error(r.errors.join("\n")); return { id, title, note: "", questions: r.questions }; };
  await writeFile(O("quizzes.json"), JSON.stringify([
    quiz("juz1", "Juz 1, mostly endings", [{ type: "similar_ayahs", ayah: "2:16" }, { type: "scrambled_words", ayah: "2:42" }, { type: "match_endings", ayah: "2:43" }, { type: "finish_the_ayah", ayah: "2:25" }, { type: "which_page", ayah: "2:34" }]),
    quiz("mulk", "Al-Mulk, what comes next", [{ type: "what_comes_next", ayah: "67:2" }, { type: "what_comes_next", ayah: "67:6" }, { type: "carry_on", ayah: "67:8", count: 2 }]),
    quiz("week", "What you missed this week", [{ type: "which_surah", ayah: "2:62" }, { type: "what_comes_before", ayah: "2:23" }, { type: "missing_words", ayah: "2:21", hide: 50 }, { type: "which_word", ayah: "2:9" }, { type: "put_in_order", ayah: "67:15", count: 4 }]),
    quiz("endings", "Endings that get mixed up", ["2:48", "2:47", "2:58"].map((ayah) => ({ type: "similar_ayahs", ayah }))),
  ]));
  await writeFile(O("kinds.json"), JSON.stringify(Object.fromEntries(Object.entries({
    scramble: ["67:2", "67:16", "67:22"].map((ayah) => ({ type: "scrambled_words", ayah })), match: ["67:13", "67:1", "2:2"].map((ayah) => ({ type: "match_endings", ayah })), word: ["2:42", "2:9", "2:22"].map((ayah) => ({ type: "which_word", ayah })),
  }).map(([id, asked]) => [id, quiz(id, id, asked).questions]))));
  // Pairs for the similar-ayahs chapter: the words come from the app's text, and each pair has to be in the app's own list.
  const pairs = [["2:48", "2:123"], ["17:31", "6:151"], ["23:83", "27:68"]].map((p) => { if (!alike.ayahs[p[0]]?.some(([k]) => k === p[1])) throw Error(`${p} is no longer in alike.json`); return p.map((k) => { const [s, a] = k.split(":").map(Number); return { s, a, words: text[s - 1][a - 1].split(" ") }; }); });
  await writeFile(O("pairs.json"), JSON.stringify(pairs));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = path.join(here, "dist"); await rm(out, { recursive: true, force: true });
  await guide({ out, data: "data/" }); await cp(path.join(app, "public/data"), path.join(out, "data"), { recursive: true });
  console.log("built the guide");
}
