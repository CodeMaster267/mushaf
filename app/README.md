# Quran

A private mushaf for the iPhone: IndoPak, Madani and Uthmani pages, tajweed colours, and a slider that hides any share of the words on a page.

- `npm install && npm run build` writes `dist/`. `npx wrangler deploy` puts it on Cloudflare.
- `src/` is the app, `worker/` the backup service, `tools/` rebuilds `public/data/`.
- `node test/walk.mjs` opens every screen at iPhone Pro Max size and saves pictures to `test/shots/`.

## Two readers

Muhammad and Samina use the same app at the same address, and share nothing in it but one ChatGPT. `src/readers.js` has their names.

- `src/start.js` runs first. It asks who is reading, once on each phone, and only then loads the app. `src/who.js` remembers the answer and gives each person their own names for what's kept on the phone: Muhammad, who came first, has the plain ones (`quran.v1`), Samina has `quran.samina.v1` and so on. More, "Reading as" switches.
- On the server each has a store of their own, with their own Face ID. Muhammad's calls go to `/api/...`, Samina's to `/api/samina/...`.
- `node test/who.mjs` tests the question and the switch, `test/two.mjs` (with a fresh `wrangler dev`) that neither can reach the other's backup, and `test/upgrade.mjs` that a phone with an earlier version keeps everything.

## Bigger text, and ayah by ayah

- `set:size` is the size of the mushaf page. At 1 a page is drawn from its printed positions. Above that `flow` in `src/book.js` sets the page's words again on longer lines of the same width: it picks the line breaks for the whole run of text at once, so the gaps come out even, and keeps an ayah's number with its last word. Headings and the basmalah keep lines of their own. On its side, the phone shows the printed lines at the width of the screen.
- A page can then be taller than the screen. `src/pager.js` scrolls it by moving a canvas that reaches past the screen at both ends, and draws it again when it runs out.
- `src/ayahs.js` is the ayah by ayah view (`set:view`), and `arabic` in it sets Arabic words with their meanings (`set:gloss`), also for "Word by word" in the menu. The page behind it follows along, so marking, hiding and reciting know where the reader is. `arrange` in `src/main.js` picks the view: whatever needs the page (`Q.active`, `R.active`) gets it.
- In `data/words`, a 1 at the end of a word means that it shares the meaning of the word before it. `meanings` in `src/book.js` also evens out the two ayahs that the mushafs split differently. Roots and dictionary forms in there are sometimes wrong, so `trusted` in `src/main.js` only shows the ones whose letters fit the word.
- `node test/view.mjs` tests all of this, with every page of every mushaf set at four sizes. `set`, `page` or `ayah` after it runs one part.

## Listen

One `<audio>` element plays the ayahs, so it carries on with the phone locked. It can start and stop at any word. An ayah that isn't wanted whole is fetched, cut with the reciter's word timings and played as a short recording of its own, because nothing in a page can stop a recording on time while the phone is locked (`between` and `cut` in `src/audio.js`). Ash-Shuraim's timings come with the app (`public/data/shuraim`, made with `tools/shuraim`): every word, also where he goes back over a phrase. The other reciters use Quran.com's, and where those miss a word the one beside it is played too. He also steps in for reciters without timings. Phones don't all start an MP3 at the same place, so `src/tick.js` measures it once with a click. A phone that can't cut a recording plays it from the right place and stops it as near to the end as it can. `node test/parts.mjs` checks by pitch which words are heard.

## Recite

Recite follows someone who reads aloud: it lights up the word, shows hidden ones as they're said, and turns the page. Answers recited in a test use it too: what the question showed stays on the page, help works, and the reader says how it went. Looking for mistakes, with the beep and its switch, is built and tested but switched off in both places (`checks` in `src/recite.js`). Everything runs on the phone; the listener downloads once (about 42 MB) and nothing is sent.

- `src/mic.js` opens the microphone. An iPhone wants that in the tap itself, so it happens before the listener is loaded, and after the app was in the background it can hand over a microphone that stays silent. So the app only says "Listening" once real sound comes in, starts a silent microphone again by itself, and otherwise says so with a button. `node test/mic.mjs` checks all of that.
- `src/recite.js` is the screen. `src/recite/listen.js` joins the microphone, the listener and `passage.js`, which keeps track of a long recitation.
- `follow.js` finds the word someone is reading aloud, and judges nothing. Recite uses it while `checks.on` in `src/recite.js` is false, since 31 December 2026 at the reader's wish, and answers in a test while `checks.test` is false, since 1 January 2027. Given the last ayah of an answer, it starts at the first word and looks no further than that ayah. What's below about judging is only used once one of them is true again.
- `caller.js` hears "help" and then "one", "two" or "three", and `recite.js` plays that many of the next words from a reciter. `ears.js` is the small network behind it (141,572 numbers, `public/help.bin`), which runs on the phone beside the listener. It was trained in a browser on recordings of those words, computer voices with many accents, other words, and about 13 hours of recitation by reciters and ordinary readers. Sources: MLCommons Multilingual Spoken Words, Speech Commands v2, Piper voices, EveryAyah, and RetaSy's quranic_audio_dataset. On computer voices kept out of training, after a few seconds of recitation and over room noise, it got "help two" right 98 times in 100, in one go or with a pause between. On real recordings of the single words, many of them cut from fast speech, it was 94. Almost every miss is a number it didn't hear, not a wrong one (3 wrong in 864), and the question with its buttons stays on the screen. Asked back is only a "help" that stands on its own, with quiet before and after it (`apart`): in an hour and a half of fast reciters and ordinary Arabic speakers that took the questions nobody had asked for from 22 to 7, and lost none of 326 real ones. Such a question goes away after a few seconds or when he reads on. Of 160 readers who said "help", remembered, and recited on, one was given a number they hadn't said.
- Cloudflare's speech model (`whisper-large-v3-turbo`) was tried behind it on the same recordings and left out. Given a hint about the four words, it caught every number the phone had missed after "help", but it also heard one in half of the recordings where someone says "help", remembers, and recites on. Without the hint it found few of them. An answer usually took 1.3 seconds and sometimes 5; the phone takes 0.3.
- `pace.js` slows a fast reader (above 9.5 sounds a second) down for the listener. After Finish, `listen.js` hears it again, slower still: all of it up to 25 seconds, otherwise only the parts around marks, at most a minute. Only what both hear stays marked. Slower recitation passes through untouched.
- `compare.js`, `vowels.js`, `sound.js` and `net.js` judge the words. They come from the recitation test page at the root of this repository, where they were measured.
- `node test/recite.mjs`, `test/follow.mjs`, `test/answers.mjs` and `test/help.mjs` test the screen with a stand-in listener. `test/recite.mjs` and `test/puzzle.mjs` switch the looking for mistakes on first. `test/fits.mjs` checks that nothing in a question spills out of its button or can be dragged sideways, on every width an iPhone has. The real one needs a browser that can reach tilawa.dev. On correct recitations it marks about 2 words in 100, so a guess about one letter or harakah is shown as "May be" and never costs a test answer.

## IndoPak pages

`tools/layout.py` sets the IndoPak text on the pages of the 1441 Madani mushaf: all 604 pages start and end on the same word, with headings on the same lines. Lines are rebalanced inside each page, because IndoPak letters have other widths. `tools/moved.py` records where the marks of the earlier 610-page setting go; `carryOver` in `src/state.js` moves them.

To rebuild: `tools/pages.py`, `tools/index.mjs`, then `tools/moved.py` with the chunks of commit c7bbe57.

## Sources

Page layouts and fonts: [quran-madina-html](https://www.npmjs.com/package/quran-madina-html) (Waqf GPL 2.0; DigitalKhatt fonts, OFL; Tanzil text). Tajweed: [@quran.ws/tajweed](https://www.npmjs.com/package/@quran.ws/tajweed) (MIT, annotations CC BY 4.0). Word meanings: @kmaslesa/holy-quran-word-by-word-full-data. Roots: Quranic Arabic Corpus through quran-search-engine. Surah names: open-quran-view, quran-meta. Similar ayahs: found by `tools/alike.mjs` and checked against [quran_mutashabihat_data](https://github.com/Waqar144/quran_mutashabihat_data) (CC0), a list for huffaz based on the work of Qari Idrees Al Asim. Voice: [Tilawa](https://github.com/yazinsai/tilawa) (MIT). Translations and recitations load from Quran.com, fawazahmed0/quran-api and EveryAyah when the app runs.
