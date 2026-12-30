# Quran

A private mushaf for the iPhone: IndoPak, Madani and Uthmani pages, tajweed colours, and a slider that hides any share of the words on a page.

- `npm install && npm run build` writes `dist/`. `npx wrangler deploy` puts it on Cloudflare.
- `src/` is the app, `worker/` the backup service, `tools/` rebuilds `public/data/`.
- `node test/walk.mjs` opens every screen at iPhone Pro Max size and saves pictures to `test/shots/`.

## Sources

Page layouts and fonts: [quran-madina-html](https://www.npmjs.com/package/quran-madina-html) (Waqf GPL 2.0; DigitalKhatt fonts, OFL; Tanzil text). Tajweed: [@quran.ws/tajweed](https://www.npmjs.com/package/@quran.ws/tajweed) (MIT, annotations CC BY 4.0). Word meanings: @kmaslesa/holy-quran-word-by-word-full-data. Roots: Quranic Arabic Corpus through quran-search-engine. Surah names: open-quran-view, quran-meta. Voice: [Tilawa](https://github.com/yazinsai/tilawa) (MIT). Translations and recitations load from Quran.com, fawazahmed0/quran-api and EveryAyah when the app runs.
