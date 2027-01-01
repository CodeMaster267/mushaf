# Quran

A private mushaf for the iPhone: IndoPak, Madani and Uthmani pages, tajweed colours, and a slider that hides any share of the words on a page.

- `npm install && npm run build` writes `dist/`. `npx wrangler deploy` puts it on Cloudflare.
- `src/` is the app, `worker/` the backup service, `tools/` rebuilds `public/data/`.
- `node test/walk.mjs` opens every screen at iPhone Pro Max size and saves pictures to `test/shots/`.

## Recite

Recite hides the page, shows each word as it's said, marks mistakes, beeps (a switch turns that off) and turns the page. Tests that ask for the next ayahs use it too. Everything runs on the phone; the listener downloads once (about 42 MB) and nothing is sent.

- `src/recite.js` is the screen. `src/recite/listen.js` joins the microphone, the listener and `passage.js`, which keeps track of a long recitation.
- `follow.js` finds the word someone is reading aloud, and judges nothing. Recite uses it while `checks.on` in `src/recite.js` is false, which it is since 31 December 2026 at the reader's wish. Everything below is still used for questions answered aloud, and for Recite once that is true again.
- `caller.js` hears "help" and then "one", "two" or "three", and `recite.js` plays that many of the next words from a reciter. `ears.js` is the small network behind it (141,572 numbers, `public/help.bin`), which runs on the phone beside the listener. It was trained in a browser on recordings of those words, computer voices with many accents, other words, and about 13 hours of recitation by reciters and ordinary readers. Sources: MLCommons Multilingual Spoken Words, Speech Commands v2, Piper voices, EveryAyah, and RetaSy's quranic_audio_dataset. On computer voices kept out of training, after a few seconds of recitation and over room noise, it got "help two" right 98 times in 100, in one go or with a pause between. On real recordings of the single words, many of them cut from fast speech, it was 94. Almost every miss is a number it didn't hear, not a wrong one (3 wrong in 864), and the question with its buttons stays on the screen. Asked back is only a "help" that stands on its own, with quiet before and after it (`apart`): in an hour and a half of fast reciters and ordinary Arabic speakers that took the questions nobody had asked for from 22 to 7, and lost none of 326 real ones. Such a question goes away after a few seconds or when he reads on. Of 160 readers who said "help", remembered, and recited on, one was given a number they hadn't said.
- Cloudflare's speech model (`whisper-large-v3-turbo`) was tried behind it on the same recordings and left out. Given a hint about the four words, it caught every number the phone had missed after "help", but it also heard one in half of the recordings where someone says "help", remembers, and recites on. Without the hint it found few of them. An answer usually took 1.3 seconds and sometimes 5; the phone takes 0.3.
- `pace.js` slows a fast reader (above 9.5 sounds a second) down for the listener. After Finish, `listen.js` hears it again, slower still: all of it up to 25 seconds, otherwise only the parts around marks, at most a minute. Only what both hear stays marked. Slower recitation passes through untouched.
- `compare.js`, `vowels.js`, `sound.js` and `net.js` judge the words. They come from the recitation test page at the root of this repository, where they were measured.
- `node test/recite.mjs`, `test/follow.mjs` and `test/help.mjs` test the screen with a stand-in listener. The real one needs a browser that can reach tilawa.dev. On correct recitations it marks about 2 words in 100, so a guess about one letter or harakah is shown as "May be" and never costs a test answer.

## IndoPak pages

`tools/layout.py` sets the IndoPak text on the pages of the 1441 Madani mushaf: all 604 pages start and end on the same word, with headings on the same lines. Lines are rebalanced inside each page, because IndoPak letters have other widths. `tools/moved.py` records where the marks of the earlier 610-page setting go; `carryOver` in `src/state.js` moves them.

To rebuild: `tools/pages.py`, `tools/index.mjs`, then `tools/moved.py` with the chunks of commit c7bbe57.

## Sources

Page layouts and fonts: [quran-madina-html](https://www.npmjs.com/package/quran-madina-html) (Waqf GPL 2.0; DigitalKhatt fonts, OFL; Tanzil text). Tajweed: [@quran.ws/tajweed](https://www.npmjs.com/package/@quran.ws/tajweed) (MIT, annotations CC BY 4.0). Word meanings: @kmaslesa/holy-quran-word-by-word-full-data. Roots: Quranic Arabic Corpus through quran-search-engine. Surah names: open-quran-view, quran-meta. Similar ayahs: found by `tools/alike.mjs` and checked against [quran_mutashabihat_data](https://github.com/Waqar144/quran_mutashabihat_data) (CC0), a list for huffaz based on the work of Qari Idrees Al Asim. Voice: [Tilawa](https://github.com/yazinsai/tilawa) (MIT). Translations and recitations load from Quran.com, fawazahmed0/quran-api and EveryAyah when the app runs.
