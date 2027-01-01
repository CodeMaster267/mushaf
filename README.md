# Recitation test page

A small page for checking a recitation from memory. Pick a passage, recite it, and wrong, missed and extra words are marked, down to one changed harakah or letter. Everything runs in the browser; the voice never leaves the device.

- `npm install && npm run build` writes the site to `dist/`. Cloudflare serves that folder (`wrangler.jsonc`).
- Voice model: the streaming model of [`@tilawa/core`](https://github.com/yazinsai/tilawa) 3.1.0, trained further for this page (see below). It writes down the sounds it hears, 25 times a second. `public/model/follow.onnx` has the weights. `public/model/ahead.onnx` is the same model wired up to hear 1.3 seconds ahead; it reads the weights from the first file. `src/model.json` has their version, sizes and checksums. The files download once.
- `src/ear.js` and `src/ears.js` run the model in two workers. One follows the reader live, the other listens ahead (`src/wide.js`) and answers some seconds later.
- `src/compare.js` lines up the sounds with the passage: which words were said, missed or added.
- `src/verdict.js` decides about mistakes. For every word it asks how much better a version with one thing changed fits the sound than the right word (`src/fit.js`), in both hearings. A mark needs both. How much better it has to fit depends on the kind of change, on whether the changed word exists in the Quran, on how fast and how clear the recitation is, and on whether the same slip seems to be everywhere.
- `src/pace.js` slows fast recitation down to a calm pace before it is judged, without changing the voice.
- Only memorization is judged. Tajweed points, lengths and letters that differ only in how they are made are left alone.
- `src/recording.js` keeps the last recitation on the device, so it can be played at each mark and saved as a file, even after a reload.

## How good it is

Counted with the page's own code on recordings the model never heard in training. The mistakes were put in by cutting other words or sounds of the same reader into the recording.

| Recordings | Right words marked as wrong | Mistakes found |
| --- | --- | --- |
| Two people reciting from memory | 11 of 4,726 | 163 of 180 |
| The same, one sound changed | 2 of 1,131 | 66 of 118 |
| Professional reciters | 4 of 1,371 | 41 of 42 |
| The same, one sound changed | 1 of 738 | 41 of 74 |
| Very fast reciters, 11 to 16 sounds a second | 21 of 5,787 | 52 of 66 |
| The same, one sound changed | 4 of 1,355 | 38 of 140 |
| Ordinary people reciting Al-Ikhlas | 9 of 1,499 | none put in |

Known weak spot: in Al-Fatihah it misses some changed endings ("ihdinu"), because the model knows the surah too well.

## Training

The model was trained further on public recordings, half of them with words or single sounds exchanged and labelled as they were really said, at many paces and through many kinds of microphones:

- [RetaSy/quranic_audio_dataset](https://huggingface.co/datasets/RetaSy/quranic_audio_dataset), quranic-universal-ayahs and Surah_Ikhlas-Labeled_Dataset (CC BY 4.0)
- IqraEval's training and text-to-speech sets (CC BY-NC 4.0), so the trained weights are for non-commercial use only
- full recitations by 13 fast reciters, from archive.org

The original weights are under the MIT licence, see `public/model/LICENSE.txt`.

## Credits

- Quran text: Tanzil Uthmani text (https://tanzil.net, CC BY 3.0), verbatim, from the engine's reference file.
- `public/sample.wav`: Ya-Sin 1 to 5, from the Tilawa repository's example app. The page plays it with ayah 3 cut out.
- Font: Amiri Quran (SIL OFL).
