// Home Screen icon: the opening letters of Ta-Ha drawn in gold on the folio's indigo, from the mushaf's own glyphs.
import { createRequire } from "node:module"; import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const g = JSON.parse(fs.readFileSync("public/data/indopak/glyphs.json")), I = JSON.parse(fs.readFileSync("public/data/index.json"));
const n = I.pages.indopak[1][1], ch = JSON.parse(fs.readFileSync(`public/data/indopak/${Math.floor((n - 1) / 20)}.json`))[(n - 1) % 20];
const w = ch.flatMap((l) => l[2]).find((w) => w[0] === 2 && w[1] === 2 && w[2] === 1);
let d = ""; for (let j = 0; j < w[5].length; j += 4) d += `<path transform="translate(${w[5][j + 1]} ${w[5][j + 2]})" d="${g[w[5][j]]}"/>`;
const b = await chromium.launch();
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 100 100"><defs><radialGradient id="a" cx=".5" cy="0" r="1.1"><stop offset="0" stop-color="#2a4f94"/><stop offset="1" stop-color="#122554"/></radialGradient></defs><rect width="100" height="100" fill="url(#a)"/><g fill="none" stroke="#dcb765"><rect x="9" y="9" width="82" height="82" stroke-width="1.3"/><rect x="11.800" y="11.800" width="76.400" height="76.400" stroke-width=".6" opacity=".6"/></g><g id="t" fill="#f8e6b9">${d}</g></svg>`);
  await p.evaluate(() => { const t = document.getElementById("t"), b = t.getBBox(), k = Math.min(60 / b.width, 52 / b.height); t.setAttribute("transform", `translate(${50 - (b.x + b.width / 2) * k} ${50 + (b.y + b.height / 2) * k}) scale(${k} ${-k})`); });
  await p.screenshot({ path: `public/icon-${s}.png` }); }
await b.close();
