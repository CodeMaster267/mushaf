// Tajweed colours per letter: {scheme: {"s:a": [[word, letter, class], ...]}} from the Uthmani Hafs text.
import { Mushaf } from '@quran.ws/text';
import corpus from '@quran.ws/tajweed-rules' with { type: 'json' };
import indopak from '@quran.ws/tajweed-schemes/tajweed-quran-16-line' with { type: 'json' };
import madina from '@quran.ws/tajweed-schemes/dar-al-maarifa' with { type: 'json' };
import { Tajweed, applyScheme, schemeLegend } from '@quran.ws/tajweed';
import fs from 'node:fs';
import wc from '/tmp/build/wordcount.json' with { type: 'json' };
const isLetter = c => /[\u0621-\u063A\u0641-\u064A\u0671\u066E\u066F\u0671-\u06D3]/.test(c);
const m = await Mushaf.hafs(), T = new Tajweed(corpus), out = { indopak: {}, madina: {} }, words = {};
let bad = 0;
for (const key of Object.keys(wc)) {
  const [s, a] = key.split(':').map(Number), text = [...m.ayah(s, a).text], sp = T.analyze(text.join(''));
  // position of every code point: word index and letter index in the word
  let w = 0, l = -1; const pos = text.map(c => { if (/\s/.test(c)) { w++; l = -1; return null; } const b = isLetter(c); if (b) l++; return [w, Math.max(l, 0), b ? '' : c]; });
  words[key] = text.join('').split(/\s+/);
  if (words[key].length !== wc[key]) { bad++; if (bad < 9) console.log('words', key, words[key].length, wc[key]); }
  for (const [n, sch] of [['indopak', indopak], ['madina', madina]]) {
    const seen = new Map(), g = [...new Set(sch.classes.map(c => c.color))];
    for (const x of applyScheme(text.join(''), sp, sch)) for (let i = x.start; i < x.end; i++) if (pos[i]) seen.set(pos[i].join(), g.indexOf(x.color));
    out[n][key] = [...seen].map(([k, c]) => { const [w, l, ch] = k.split(','); return [+w, +l, ch, c]; });
  }
}
console.log('ayahs with differing word counts', bad);
fs.writeFileSync('/tmp/build/tajweed.json', JSON.stringify({ out, words, legend: { indopak: schemeLegend(indopak), madina: schemeLegend(madina) }, colors: { indopak: [...new Set(indopak.classes.map(c => c.color))], madina: [...new Set(madina.classes.map(c => c.color))] } }));
