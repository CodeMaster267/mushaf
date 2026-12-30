// Surah names, juz starts and the page each ayah begins on, for every layout.
import fs from 'node:fs';
import { getSurahMeta, getJuzMeta } from '/tmp/npm/quran-meta/package/dist/hafs.js';
import * as i18n from '/tmp/npm/quran-meta/package/dist/i18n/index.js';
const OUT = process.argv[2], S = JSON.parse(fs.readFileSync('/tmp/npm/open-quran-view/package/dist/data/metadata/surahs.json'));
const surahs = S.map((s, i) => [s.nameSimple, i18n.surahNamesEn[i + 1][1], s.nameArabic, s.versesCount]), juz = Array.from({ length: 30 }, (_, i) => getJuzMeta(i + 1).first), pages = {}, count = {};
for (const L of ['indopak', 'uthmani', 'madani']) { const P = pages[L] = surahs.map(() => []); let n = 0;
  for (let c = 0; c < 31; c++) for (const pg of JSON.parse(fs.readFileSync(`${OUT}/${L}/${c}.json`))) { n++; for (const l of pg) for (const w of l[2]) if (w[1] > 0) P[w[0] - 1][w[1] - 1] ??= n; }
  count[L] = n; P.forEach((p, i) => { if (p.length !== surahs[i][3] || p.includes(undefined)) throw Error(L + i); if (getSurahMeta(i + 1).ayahCount !== p.length) throw Error('count ' + i); }); }
fs.writeFileSync(OUT + '/index.json', JSON.stringify({ surahs, juz, pages, count }));
let diff = 0; pages.uthmani.forEach((p, s) => p.forEach((x, a) => { if (x !== pages.madani[s][a]) diff++; })); console.log(count, 'uthmani/madani page differences', diff, JSON.stringify(surahs.slice(0, 2)), fs.statSync(OUT + '/index.json').size);
