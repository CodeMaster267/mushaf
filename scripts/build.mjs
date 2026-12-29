import { build } from "esbuild";
import { cp, mkdir, rm, copyFile } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/ort", { recursive: true });
await cp("public", "dist", { recursive: true });
await copyFile("src/index.html", "dist/index.html");
await copyFile("src/lab.html", "dist/lab.html");
await copyFile("src/style.css", "dist/style.css");
await copyFile("node_modules/@fontsource/amiri-quran/files/amiri-quran-arabic-400-normal.woff2", "dist/amiri-quran.woff2");
await copyFile("node_modules/@tilawa/core/assets/ref-v6-45.json", "dist/ref.json");
for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"])
  await copyFile(`node_modules/onnxruntime-web/dist/${f}`, `dist/ort/${f}`);
await build({ entryPoints: ["src/main.js", "src/lab.js"], bundle: true, alias: { "onnxruntime-web/all": "onnxruntime-web/wasm" }, format: "esm", minify: true, sourcemap: true, target: "safari16", outdir: "dist" });
