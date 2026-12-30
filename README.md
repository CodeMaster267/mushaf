# Recitation test page

A small page for checking whether live recitation testing works on an iPhone. Pick a passage, recite it from memory, and wrong, missed and extra words are marked.

- `npm install && npm run build` writes the site to `dist/`. Cloudflare serves that folder (`wrangler.jsonc`).
- Recitation engine: [`@tilawa/core`](https://github.com/yazinsai/tilawa) (MIT). It runs in the browser. The two voice models download once from tilawa.dev. Its usage telemetry is turned off.
- `src/compare.js` lines up the sounds Tilawa hears with the passage and finds wrong, missed and extra words. Tilawa's own checker missed many wrong words, so it is not used.
- `src/vowels.js` looks inside each word for one changed letter or harakah. The voice model tends to write the vowel that belongs there, so `src/sound.js` also judges every short vowel by its bare sound, with a small network (`src/net.js`) that doesn't know the word.
- `src/pace.js` handles fast recitation. The voice model mishears it, so above 9.5 sounds a second the audio is slowed down before it reaches the model, and the whole recording is heard a second time after Stop. A mistake counts only if both hearings mark it. Slower recitation passes through untouched.
- Only memorization is judged. Tajweed points and easily misheard letter pairs are left alone.
- `src/recording.js` keeps the last recitation on the device, so it can be saved as a file even after a reload.
- Quran text: Tanzil Uthmani text (https://tanzil.net, CC BY 3.0), verbatim, from the engine's reference file.
- `public/sample.wav`: Ya-Sin 1 to 5, from the Tilawa repository's example app. The page plays it with ayah 3 cut out.
- Font: Amiri Quran (SIL OFL).
