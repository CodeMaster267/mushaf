// Home Screen icon, an eight-pointed star of two equal squares, an open book cut out of it, one point left as a blue outline.
import { createRequire } from "node:module"; import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const R = 36, r = (R * Math.SQRT1_2) / Math.cos(Math.PI / 8), at = (deg, d) => [50 + d * Math.cos((deg * Math.PI) / 180), 50 - d * Math.sin((deg * Math.PI) / 180)].map((v) => +v.toFixed(3)).join(" ");
const star = []; for (let k = 0; k < 8; k++) { if (k !== 1) star.push(at(k * 45, R)); star.push(at(k * 45 + 22.5, r)); }
const tip = [at(22.5, r), at(45, R), at(67.5, r)];
const page = (s) => { const x = (v) => +(50 + s * v).toFixed(3); return `M${x(0.8)} 44.6C${x(4.4)} 40.9 ${x(10.6)} 39.7 ${x(15.8)} 41.8V59C${x(10.6)} 56.9 ${x(4.4)} 58.1 ${x(0.8)} 61.8Z`; };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100"/><path fill="#fff" fill-rule="evenodd" d="M${star.join("L")}Z${page(1)}${page(-1)}"/><clipPath id="c"><path d="M${tip.join("L")}Z"/></clipPath><path clip-path="url(#c)" fill="none" stroke="#1f62f5" stroke-width="5" d="M${tip.join("L")}"/></svg>`;
fs.writeFileSync("public/icon.svg", svg);
const b = await chromium.launch();
for (const s of [180, 192, 512, ...(process.argv[2] ? [1024] : [])]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${svg}`); await p.screenshot({ path: s === 1024 ? process.argv[2] : `public/icon-${s}.png` }); }
const p = await b.newPage({ viewport: { width: 700, height: 300 }, deviceScaleFactor: 3 });
await p.setContent(`<body style="margin:0;background:#9db0c8;display:flex;gap:30px;align-items:center;padding:30px;height:240px">${[200, 64, 40, 29].map((s) => `<div style="width:${s}px;height:${s}px;border-radius:22.5%;overflow:hidden">${svg.replaceAll('"c"', `"c${s}"`).replace("url(#c)", `url(#c${s})`)}</div>`).join("")}`); await p.screenshot({ path: "test/shots/icon.png" });
await b.close();
