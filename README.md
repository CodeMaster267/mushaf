# Recitation test page

A small page for checking whether live recitation testing works on an iPhone. Pick a passage, recite it from memory, and wrong, missed and extra words are marked.

- `npm install && npm run build` writes the site to `dist/`. Cloudflare serves that folder (`wrangler.jsonc`).
- Recitation engine: [`@tilawa/core`](https://github.com/yazinsai/tilawa) (MIT). It runs in the browser. The two voice models download once from tilawa.dev. Its usage telemetry is turned off.
- Mistakes are judged by `src/compare.js`, which compares the sounds Tilawa hears with each expected word. Tilawa's own checker missed many wrong words, so it is not used.
- In Strict mode `src/vowels.js` also looks for a single changed vowel or letter inside a word. It weighs how well the audio fits the changed word against the correct one, and adds what Tilawa's second model notices.
- `src/recording.js` keeps the last recitation on the device, so it can be saved as a file even after a reload.
- Quran text: Tanzil Uthmani text (https://tanzil.net, CC BY 3.0), verbatim, from the engine's reference file.
- `public/sample.wav`: Ya-Sin 1 to 5, from the Tilawa repository's example app. The page plays it with ayah 3 cut out.
- Font: Amiri Quran (SIL OFL).
