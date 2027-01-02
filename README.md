# Recitation test page

A small page for checking a recitation from memory. Pick a passage, recite it, and wrong, missed and extra words are marked, down to one changed harakah or letter. Everything runs in the browser; the voice never leaves the device.

- `npm install && npm run build` writes the site to `dist/`. Cloudflare serves that folder (`wrangler.jsonc`).
- Voice model: the streaming model of [`@tilawa/core`](https://github.com/yazinsai/tilawa) 3.1.0, trained further for this page (see below). It writes down the sounds it hears, 25 times a second. `public/model/follow.onnx` has the weights. `public/model/ahead.onnx` is the same model wired up to hear 1.3 seconds ahead; it reads the weights from the first file. `src/model.json` has their version, sizes and checksums. The files download once.
- `src/ear.js` and `src/ears.js` run the model in two workers. One follows the reader live, so that words light up as they are said. The other listens ahead (`src/wide.js`), which makes it surer, and answers some seconds later. Before a mark is shown, the other one hears the seconds around it twice more: once a little slower and with a lower voice, once with a higher voice.
- `src/compare.js` lines up the sounds with the passage: which words were said, missed or added. It follows the reader back as well, when they stop and start again some words earlier, and keeps the last time each word was said.
- `src/verdict.js` decides about mistakes. For every word it asks how much better a version with one thing changed fits the sound than the right word (`src/fit.js`), and a mark needs all hearings: where one of them mishears a word, another mostly hears it right, while a real mistake is there in all of them. So the seconds around every mark are heard again (`doubts`), and only what is still there is shown. The changes are another harakah, another long vowel (`mu'minūn` / `mu'minīn`), singular for plural and the like (`qāla` / `qālū`), a letter changed, left out or put in, `wa` or `fa` added, left out or swapped, another ending (`min` / `minhu`), and another word of the Quran altogether. Two neighbouring words the other way round are one question about both. How much better a change has to fit depends on its kind, on whether the changed word exists in the Quran, on whether every hearing wrote it down, on how fast and how clear the recitation is, on whether the same slip seems to be everywhere, and on the list of hard words. Al-Fatihah needs less, because the model knows it by heart and tends to hear the right word there whatever was said.
- `src/hard.js` reads that list, `public/model/hard.bin`. Some words trip the voice model even when a master reciter says them, always in the same way. A slip there needs that much more evidence. The list was made by letting the model hear three reciters from everyayah.com say the whole Quran (as-Sudais, Maher al-Muaiqly and Fares Abbad).
- What isn't a mistake isn't marked: taking a breath in the middle of an ayah and going on with the hamza of `al-`, beginning a word, breaking off and beginning it again, going straight on from one ayah to the next, going back to correct a word, starting over, beginning with a later ayah, beginning before the microphone is on (what was cut off isn't judged, and the page says so), stopping inside a word, closing with "ṣadaqa llāhu l-ʿaẓīm", and talking after the recitation is over.
- `src/pace.js` slows fast recitation down to a calm pace for the hearings that decide, without changing the voice. Following along happens at full speed. It also says how the seconds around a mark are heard again.
- Only memorization is judged. Tajweed points, lengths and letters that differ only in how they are made are left alone.
- `src/recording.js` keeps the last recitation on the device, so it can be played at each mark and saved as a file, even after a reload.

## How good it is

Counted with the page's own code on recordings the model never heard in training. The mistakes were put in by cutting other words or sounds of the same reader into the recording.

| Recordings | Right words marked as wrong | Mistakes found |
| --- | --- | --- |
| Two people reciting from memory | 0 of 4,685 | 162 of 180 |
| The same, slips that the Quran invites: a word that stands there in a similar ayah | 0 of 946 | 71 of 72 |
| The same, played about twice as fast | 4 of 4,783 | 150 of 180 |
| The same, as a headset, a phone call, a voice message and a cheap microphone would record it | 2 of 1,633 | 45 of 60 |
| The same, with a fan, somebody else reciting, an echoing room, or from far away | 10 of 1,563 | 43 of 60 |
| Professional reciters | 0 of 2,746 | 82 of 84 |
| 29 other reciters, 19 of them in the training with other ayahs | 0 of 4,971 | 172 of 180 |
| Very fast reciters, 11 to 16 sounds a second | 4 of 11,308 | 98 of 132 |
| The same, slips that the Quran invites | 1 of 2,047 | 45 of 49 |
| Ordinary people, one ayah each, 172 voices | 2 of 1,280 | 130 of 173 |
| Ordinary people, 81 voices | 0 of 1,405 | |
| Ordinary people, Al-Ikhlas | 0 of 1,499 | |
| Another long vowel, all of them | 0 of 1,546 | 136 of 156 |
| Singular for plural and the like, all of them | 0 of 1,516 | 136 of 156 |
| Al-Fatihah, the last surahs and Ayat al-Kursi, ten reciters who aren't in the training, one sound changed | 0 of 1,367 | 130 of 150 |
| The same, all right | 2 of 1,610 | |
| One sound changed so that no word of the Quran comes out, all of them | 1 of 3,757 | 103 of 392 |

The limits were set on these recordings, so they flatter a little. And by oversight six of the 160 ayahs of the "29 other reciters" were in the training after all; without them it is still no wrong mark, and 160 of 168 mistakes.

80 recitations from memory were kept aside until the end: 15 marks in 4,153 words nobody had noted a mistake at. Going by what the hearings wrote down, at least eight of them are slips that weren't noted (`yā qawmi` added in 2:67, `ittabaʿū` and `ittubiʿū` swapped in 2:166, `waqtulūhum` for `wa-qātilūhum` in 2:193). The collection with Al-Ikhlas calls 277 of its 451 recordings faulty without saying where, and the page marks nothing in them, so small faults of pronunciation go unnoticed.

In 767 recordings of ordinary people from [Tarteel's open collection](https://huggingface.co/datasets/ashraf-ali/quran-data) it marks 112 of 7,583 words. Nobody has noted the slips in them, so that isn't a count of wrong marks. Going by what the hearings wrote down, most are slips or another ayah (`yubʿathu` for `ubʿathu` in 19:33). Other recordings of that collection were in the training, some perhaps by the same people.

120 recitations were checked against a passage that wasn't the one recited: for 111 the page says that it can't match them, eight others get marks, and one gets none.

Known weak spots: single endings and letters in very fast recitation, a changed sound that makes no word, and somebody else reciting in the background, which still gives a wrong mark about every fifty words.

## Training

The model was trained further on 78 hours of public recordings, half of them with words or single sounds exchanged and labelled as they were really said, at many paces, through many kinds of microphones, and some with somebody else in the background:

- [RetaSy/quranic_audio_dataset](https://huggingface.co/datasets/RetaSy/quranic_audio_dataset), quranic-universal-ayahs and Surah_Ikhlas-Labeled_Dataset (CC BY 4.0)
- IqraEval's training and text-to-speech sets (CC BY-NC 4.0), so the trained weights are for non-commercial use only
- full recitations by 13 fast reciters, from archive.org, and ayahs by 21 reciters from everyayah.com
- 30 hours of ordinary people from Tarteel's open collection, see above

The original weights are under the MIT licence, see `public/model/LICENSE.txt`.

## Credits

- Quran text: Tanzil Uthmani text (https://tanzil.net, CC BY 3.0), verbatim, from the engine's reference file.
- `public/sample.wav`: Ya-Sin 1 to 5, from the Tilawa repository's example app. The page plays it with ayah 3 cut out.
- Font: Amiri Quran (SIL OFL).
