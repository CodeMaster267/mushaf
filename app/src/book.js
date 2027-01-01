// Page data and drawing. Pages are glyph outlines with exact positions, so lines break as printed on every phone.
import { get } from "./state.js";
export let index;
const cache = new Map();
export function json(path) {
  if (!cache.has(path)) cache.set(path, fetch(`data/${path}.json`).then((r) => { if (!r.ok) throw Error(`${path}: ${r.status}`); return r.json(); }).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
}
const starts = [];
export async function loadIndex() {
  index = await json("index");
  let n = 0;
  for (const s of index.surahs) { starts.push(n); n += s[3]; }
}
export const count = (layout = get("set:layout")) => index.count[layout];
export const gid = (s, a) => starts[s - 1] + a; // 1-based
export function fromGid(g) { let s = 114; while (starts[s - 1] >= g) s--; return [s, g - starts[s - 1]]; }
export const surah = (s) => ({ name: index.surahs[s - 1][0], meaning: index.surahs[s - 1][1], ar: index.surahs[s - 1][2], ayahs: index.surahs[s - 1][3] });
export const pageOf = (s, a, layout = get("set:layout")) => index.pages[layout][s - 1][a - 1];
export const juzOf = (s, a) => { let j = 30; const g = gid(s, a); while (gid(...index.juz[j - 1]) > g) j--; return j; };
export const ref = (s, a) => `${surah(s).name} ${s}:${a}`;

const glyphs = {};
async function loadGlyphs(layout) {
  if (!glyphs[layout]) { const src = await json(`${layout}/glyphs`); glyphs[layout] = { src, made: {} }; }
  return glyphs[layout];
}
const path = (set, id) => (set.made[id] ??= new Path2D(set.src[id]));

/** One page as a flat list of words in reading order: {i, s, a, w, line, left, adv, g, sx, z, kind} in font units. */
const parsed = new Map();
export async function loadPage(n, layout = get("set:layout")) {
  const key = layout + n;
  if (parsed.has(key)) return parsed.get(key);
  const [chunk, set] = await Promise.all([json(`${layout}/${Math.floor((n - 1) / 20)}`), loadGlyphs(layout)]);
  const words = [], lines = chunk[(n - 1) % 20];
  lines.forEach(([kind, z, ws, lx = 1], line) => ws.forEach(([s, a, w, left, adv, g, sx = 1, shift = 0]) =>
    words.push({ i: words.length, s, a, w, line, kind, z, g, left: (left + shift) * lx, box: left * lx, adv: adv * lx, sx: sx * lx, own: [adv, shift, sx] })));
  const page = { n, layout, set, words, lines: lines.map((l) => l[0]), first: words.find((w) => w.a > 0) };
  page.last = words.findLast((w) => w.a > 0);
  // tail: how many words of its ayah come after a word, also when they're on the next page
  const end = page.last, more = new Map(); if (end && !words.some((w) => w.a === end.a && w.s === end.s && w.w < 0)) { const next = await json(`${layout}/${Math.floor(n / 20)}`).catch(() => null); for (const [, , ws] of next?.[n % 20] || []) for (const [s, a, w] of ws) if (s === end.s && a === end.a && w >= 0) more.set(`${s}:${a}`, (more.get(`${s}:${a}`) || 0) + 1); }
  for (let i = words.length - 1; i >= 0; i--) { const w = words[i]; if (w.a > 0 && w.w >= 0) { const k = `${w.s}:${w.a}`, t = more.get(k) || 0; w.tail = t; more.set(k, t + 1); } }
  parsed.set(key, page);
  if (parsed.size > 80) parsed.delete(parsed.keys().next().value);
  return page;
}

// Black on white by day, white on black by night, and one main colour (lapis) for everything that isn't the text.
export const THEMES = {
  day: { bg: "#ffffff", ink: "#000000", gold: "#1f45a8", soft: "#5b6070", band: "#f1f4fb", mark: "#1f45a8", hl: "rgba(31,69,168,.17)", flash: "rgba(31,69,168,.09)", bad: "#c0200f", maybe: "#a86200" },
  night: { bg: "#000000", ink: "#ffffff", gold: "#86a8ff", soft: "#9aa0b0", band: "#0e1320", mark: "#86a8ff", hl: "rgba(134,168,255,.34)", flash: "rgba(134,168,255,.18)", bad: "#ff9a86", maybe: "#ffd06b" },
};
export const TAJWEED = {
  day: { indopak: ["#0b8a43", "#0378c3", "#dc1420", "#a52c89"], madina: ["#9a1040", "#e8112d", "#d65a00", "#a87800", "#7b7a80", "#3f8450", "#264f86", "#0088c2"] },
  night: { indopak: ["#6fe09a", "#6cc6ff", "#ff8576", "#e79bf7"], madina: ["#ff6f9f", "#ff8278", "#ffa04d", "#ffd42e", "#8d92a6", "#74d98e", "#9db9ff", "#4fdcff"] },
};
export const theme = () => document.documentElement.dataset.theme || "day";
export const tajweedColours = (layout, t = theme()) => TAJWEED[t][layout === "indopak" ? "indopak" : "madina"];

const HALF = { indopak: 7.815, uthmani: 7.72, madani: 7.815 };
/** How a page sits on the screen. size: how big the letters are, 1 for the page as it's printed. Above that the same words run on over more lines, and the page is taller than the screen (h is its height).
 * wide: the phone on its side, which keeps the printed lines and makes them as wide as the screen. side: room to leave for the camera there. */
export function geometry(page, { W, H, sat, sab, bar, size = 1, wide = false, side = 0 }) {
  const fx = 9 + side, y0 = Math.max(sat, 16) + 8, foot = Math.max(sab, 14) + (bar || 0) + 6, y1 = H - foot;
  const em = (W - 2 * (fx + 8)) / 2 / HALF[page.layout], rows = page.lines.length;
  const top = y0 + 15, room = y1 - 15 - top, full = Math.min(room / Math.max(rows, 15), em * 2.35);
  if (size <= 1 && !wide) { const pitch = full * (rows < 15 ? 1.06 : 1); return { W, H, h: H, fx, y0, y1, em, k: em / 1000, pitch, rows, top: top + (room - pitch * rows) / 2, cx: W / 2 }; }
  const f = wide ? null : flow(page, size), e = f ? em * size : em, pitch = e * (wide ? 2.15 : Math.max(2.1, full / em)), n = f ? f.rows : rows, end = Math.max(y1, top + pitch * n + 15);
  return { W, H, h: end + foot, fx, y0, y1: end, em: e, k: e / 1000, pitch, rows: n, top: top + (end - 15 - top - pitch * n) / 2, cx: W / 2, flow: f };
}
/** The words of a page set again in bigger letters. Lines are chosen for the whole run of text at once, so that the gaps come out even. */
function flow(page, size) {
  const made = (page.flows ??= new Map()); if (made.has(size)) return made.get(size);
  const L = (2000 * HALF[page.layout]) / size, at = [], heads = []; let row = 0, run = [];
  const GAP = 200, LEAST = 110, MOST = 1100;
  const line = (ws, mid) => {
    const sum = ws.reduce((n, w) => n + w.own[0], 0), n = ws.length - 1; let f = 1, gap = n ? (L - sum) / n : 0;
    if (!n) f = Math.min(1, L / sum); else if (gap < LEAST) { gap = LEAST; f = (L - n * LEAST) / sum; } else if (mid || gap > MOST) { if (!mid) f = Math.min(1.07, (L - n * MOST) / sum); gap = Math.min(gap, mid ? GAP : MOST); }
    let x = (sum * f + n * gap) / 2; // from the right, and in the middle when it isn't full
    for (const w of ws) { x -= w.own[0] * f; at[w.i] = { line: row, z: 1, box: x, left: x + w.own[1] * f, adv: w.own[0] * f, sx: w.own[2] * f }; x -= gap; }
    row++;
  };
  /** last: a surah ends here, or it's a line that stands in the middle anyway. */
  const set = (last) => {
    const n = run.length, best = [0], from = [0]; if (!n) return;
    for (let j = 1; j <= n; j++) {
      best[j] = Infinity; let sum = 0;
      for (let i = j - 1; i >= 0; i--) {
        sum += run[i].own[0]; const m = j - i - 1; if (m && sum * (m === 1 && run[j - 1].w === -1 ? 0.76 : 0.9) + m * LEAST > L) break;
        const end = j === n, gap = m ? (L - sum) / m : 0;
        let c = !m ? (sum > L * 0.8 ? 1 : 30 + 40 * (1 - sum / L)) : gap < GAP ? ((GAP - gap) / 90) ** 2 : ((gap - GAP) / 220) ** 2;
        if (m === 1 && run[j - 1].w === -1) c = Math.min(c, 20);
        if (end && last) c = m && gap < GAP ? c : m ? 0.2 : 4;
        if (run[i].w === -1 && i) c += 60; // the number that ends an ayah stays with its last word
        if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; }
      }
    }
    const cuts = [n]; while (cuts[0] > 0) cuts.unshift(from[cuts[0]]);
    for (let c = 1; c < cuts.length; c++) { const ws = run.slice(cuts[c - 1], cuts[c]), sum = ws.reduce((k, w) => k + w.own[0], 0); line(ws, c === cuts.length - 1 && last && (ws.length < 2 || (L - sum) / (ws.length - 1) > GAP)); }
    run = [];
  };
  page.lines.forEach((kind, l) => {
    const ws = page.words.filter((w) => w.line === l);
    if (kind === 2) { run.push(...ws); return; }
    set(true);
    if (kind === 0) { heads.push(row); const wide = Math.max(...ws.map((w) => w.box + w.adv)) - Math.min(...ws.map((w) => w.box)), f = Math.min(1, (L * 0.82) / wide); for (const w of ws) at[w.i] = { line: row, z: f, box: w.box, left: w.left, adv: w.adv, sx: w.sx }; row++; }
    else { run.push(...ws); set(true); }
  });
  set(page.n === count(page.layout) || page.lines.length < 15);
  const f = { rows: row, at, heads }; if (made.size > 3) made.delete(made.keys().next().value); made.set(size, f); return f;
}
const placed = (g, w) => (g.flow ? g.flow.at[w.i] : w);
export const boxOf = (g, w) => {
  const p = placed(g, w), k = g.k * p.z;
  return { x: g.cx + k * p.box, y: g.top + g.pitch * p.line, w: k * p.adv, h: g.pitch, line: p.line };
};
export function wordAt(page, g, x, y) {
  const line = Math.floor((y - g.top) / g.pitch);
  let best = null, d = 14;
  for (const w of page.words) {
    if (w.a <= 0) continue; const b = boxOf(g, w); if (b.line !== line) continue;
    const off = x < b.x ? b.x - x : x > b.x + b.w ? x - b.x - b.w : 0;
    if (off < d) { d = off; best = w; }
  }
  return best;
}

export function drawWord(ctx, set, w, x, y, k, base, colour, colours, sx = w.sx) {
  // base: [scale, tx, ty] in device pixels
  const [S, tx, ty] = base, kx = k * sx;
  let last = null;
  for (let j = 0; j < w.g.length; j += 4) {
    const c = colours && w.g[j + 3] >= 0 ? colours[w.g[j + 3]] : colour;
    if (c !== last) ctx.fillStyle = last = c;
    ctx.setTransform(S * kx, 0, 0, -S * k, S * (x + kx * w.g[j + 1]) + tx, S * (y - k * w.g[j + 2]) + ty);
    ctx.fill(path(set, w.g[j]));
  }
}

function palmette(ctx, x, y, r, dir, t) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x + dir * r * 0.5, y - r * 0.95, x + dir * r * 1.5, y - r * 0.8, x + dir * r * 2.1, y);
  ctx.bezierCurveTo(x + dir * r * 1.5, y + r * 0.8, x + dir * r * 0.5, y + r * 0.95, x, y);
  ctx.moveTo(x + dir * r * 0.5, y);
  ctx.bezierCurveTo(x + dir * r * 0.8, y + r * 0.42, x + dir * r * 1.25, y + r * 0.4, x + dir * r * 1.55, y);
  ctx.bezierCurveTo(x + dir * r * 1.25, y - r * 0.4, x + dir * r * 0.8, y - r * 0.42, x + dir * r * 0.5, y);
  ctx.fillStyle = t.gold;
  ctx.fill();
}
function frame(ctx, page, g, t) {
  const { fx, y0, y1, W, H } = g, f = page.first;
  const labels = [[surah(f.s).name, W - fx - 22, y0 + 1, 1, 13], [`Juz ${juzOf(f.s, f.a)}`, fx + 22, y0 + 1, 0, 13], [String(page.n), W / 2, y1 - 1, 0.5, 14]].map(([s, x, y, at, size]) => {
    ctx.font = `500 ${size}px Spectral, Georgia, serif`; const w = ctx.measureText(s).width; return { s, x: x - w * at, y, w, font: ctx.font };
  });
  ctx.save(); // the rules stop short of the words that sit on them
  ctx.beginPath(); ctx.rect(0, 0, W, Math.max(H, y1 + 20)); for (const l of labels) ctx.rect(l.x - 7, l.y - 9, l.w + 14, 18); ctx.clip("evenodd");
  ctx.strokeStyle = t.gold;
  for (const [o, lw, al] of [[0, 1.1, 1], [3.5, 0.6, 0.55]]) { ctx.lineWidth = lw; ctx.globalAlpha = al; ctx.strokeRect(fx + o, y0 + o, W - 2 * (fx + o), y1 - y0 - 2 * o); }
  ctx.restore();
  ctx.strokeStyle = t.gold;
  for (const [x, y] of [[fx, y0], [W - fx, y0], [fx, y1], [W - fx, y1]]) {
    ctx.save(); ctx.translate(x + (x < W / 2 ? 1.75 : -1.75), y + (y === y0 ? 1.75 : -1.75)); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = t.bg; ctx.fillRect(-5, -5, 10, 10); ctx.lineWidth = 1; ctx.strokeRect(-4, -4, 8, 8); ctx.fillStyle = t.gold; ctx.fillRect(-1.6, -1.6, 3.2, 3.2); ctx.restore();
  }
  ctx.fillStyle = t.soft; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  for (const l of labels) { ctx.font = l.font; ctx.fillText(l.s, l.x, l.y + 5.4); }
}
function banner(ctx, g, line, t) {
  const h = Math.min(g.pitch * 0.86, g.em * 1.75), y = g.top + g.pitch * line + (g.pitch - h) / 2, x = g.fx + 9, w = g.W - 2 * x;
  ctx.fillStyle = t.band; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = t.gold;
  for (const [o, lw] of [[0, 1.2], [3, 0.6]]) { ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x, y + o); ctx.lineTo(x + w, y + o); ctx.moveTo(x, y + h - o); ctx.lineTo(x + w, y + h - o); ctx.stroke(); }
  palmette(ctx, x + 8, y + h / 2, h * 0.3, 1, t);
  palmette(ctx, x + w - 8, y + h / 2, h * 0.3, -1, t);
}

/** look: {theme, tajweed, hidden(word)->0..1 (1 = fully hidden), hl:{s,a,w}, flash:{s,a}, marked:Set("s:a"), alike:Set("s:a"), mistake(word)->kind}; view: {S, tx, ty} */
export function drawPage(ctx, page, g, look, view) {
  const t = THEMES[look.theme], { S, tx, ty } = view, base = [S, tx, ty];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = t.bg; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(S, 0, 0, S, tx, ty);
  frame(ctx, page, g, t);
  if (g.flow) g.flow.heads.forEach((i) => banner(ctx, g, i, t)); else page.lines.forEach((kind, i) => kind === 0 && banner(ctx, g, i, t));
  const l0 = Math.floor((-ty / S - g.top) / g.pitch) - 1, l1 = Math.ceil(((ctx.canvas.height - ty) / S - g.top) / g.pitch) + 1, off = (w) => { const l = placed(g, w).line; return l < l0 || l > l1; }; // lines that can't be seen aren't drawn
  const wash = (w, c) => { const b = boxOf(g, w), p = g.em * 0.1; ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(b.x - p, b.y + b.h * 0.06, b.w + p * 2, b.h * 0.9, 6); ctx.fill(); };
  if (look.flash) { // one even band per line
    const rows = new Map();
    for (const w of page.words) if (w.s === look.flash.s && w.a === look.flash.a) { const b = boxOf(g, w), r = rows.get(b.line); rows.set(b.line, r ? [Math.min(r[0], b.x), Math.max(r[1], b.x + b.w)] : [b.x, b.x + b.w]); }
    ctx.fillStyle = t.flash;
    for (const [i, [a, b]] of rows) { const p = g.em * 0.1; ctx.beginPath(); ctx.roundRect(a - p, g.top + g.pitch * (i + 0.05), b - a + 2 * p, g.pitch * 0.9, 6); ctx.fill(); }
  }
  for (const w of page.words) {
    if (off(w)) continue;
    if (look.hl && w.s === look.hl.s && w.a === look.hl.a && (look.hl.w == null || look.hl.w === w.w)) wash(w, t.hl);
    if (w.w === -1 && look.alike?.has(`${w.s}:${w.a}`)) { const b = boxOf(g, w), r = g.em * 0.13, x = b.x + b.w / 2, y = b.y + b.h * 0.93; ctx.fillStyle = t.mark; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.fill(); }
    if (w.w === -1 && look.marked?.has(`${w.s}:${w.a}`)) { const b = boxOf(g, w); ctx.fillStyle = t.mark; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h * 0.5, b.w * 0.62, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
  }
  const colours = look.tajweed ? tajweedColours(page.layout, look.theme) : null;
  for (const w of page.words) {
    if (off(w)) continue;
    const gone = w.a > 0 && w.w >= 0 ? look.hidden?.(w) || 0 : 0;
    if (gone >= 1) continue;
    const p = placed(g, w), k = g.k * p.z, y = g.top + g.pitch * (p.line + 0.5) + g.em * (w.kind === 0 ? 0.3 : 0.26);
    ctx.globalAlpha = 1 - gone;
    drawWord(ctx, page.set, w, g.cx + k * p.left, y, k, base, w.kind === 0 || w.w === -1 ? t.mark : t.ink, colours, p.sx);
  }
  ctx.globalAlpha = 1;
  if (look.mistake) { // each kind has its own shape, so colour isn't the only clue
    ctx.setTransform(S, 0, 0, S, tx, ty); ctx.lineCap = "round";
    for (const w of page.words) {
      const kind = w.a > 0 && w.w >= 0 && look.mistake(w); if (!kind) continue;
      const b = boxOf(g, w), y = b.y + b.h * 0.93; ctx.strokeStyle = ctx.fillStyle = kind === "maybe" ? t.maybe : t.bad; ctx.lineWidth = 2.6; ctx.setLineDash([]);
      if (kind === "missed") { ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.roundRect(b.x - 2, b.y + b.h * 0.08, b.w + 4, b.h * 0.86, 5); ctx.stroke(); continue; }
      if (kind === "added") { const x = b.x - 1; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x - 5, y + 1); ctx.lineTo(x + 5, y + 1); ctx.fill(); continue; }
      if (kind === "maybe") ctx.setLineDash([0.1, 5.2]);
      ctx.beginPath(); ctx.moveTo(b.x + 1, y); ctx.lineTo(b.x + b.w - 1, y); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
}

/** All the words of an ayah (it can run over two or more pages). */
export async function ayahWords(s, a, layout) {
  const out = []; let n = pageOf(s, a, layout), set;
  for (;;) {
    const p = await loadPage(n++, layout); set = p.set;
    const ws = p.words.filter((w) => w.s === s && w.a === a);
    if (!ws.length) break;
    out.push(...ws);
    if (ws.some((w) => w.w === -1) || n > count(layout)) break;
  }
  return { set, words: out };
}
/** An ayah on its own, flowed to a width, for cards and quizzes. opts: em, lines, mark:[from,to), only:[from,to), one (word index), hide (words left as gaps), rule (a line under each gap), lit (words to light), and to compare two ayahs: diff (words to light), gaps (a line where a word is missing) */
/** One ayah, or part of it, as a picture. width is what it gets on the widest iPhone, 440 points; a narrower one takes that much off, so the lines break sooner and the letters keep their shape. */
export async function ayahCanvas(s, a, width, opts = {}) {
  width -= Math.max(0, 440 - (document.getElementById("phone")?.clientWidth || 440));
  const layout = get("set:layout"), { set, words } = await ayahWords(s, a, layout), em = opts.em || 25, k = em / 1000, gap = em * 0.27, pitch = em * (opts.pitch || 2);
  const t = THEMES[theme()];
  const list = words.filter((w) => (opts.one != null ? w.w === opts.one : !opts.only || (w.w >= opts.only[0] && w.w < opts.only[1])));
  if (opts.diff) { const n = words.filter((w) => w.w >= 0).length, dots = { dots: true, adv: 620 }; if (opts.only[0] > 0) list.unshift(dots); if (opts.only[1] < n) list.push(dots); else list.push(...words.filter((w) => w.w === -1)); }
  if (opts.gaps) for (const g of opts.gaps) { const i = list.findIndex((w) => (g === opts.only[1] ? w.w === -1 : w.w === g)); if (i >= 0) list.splice(i, 0, { bar: true, adv: 90 }); }
  const rows = [[]]; let x = 0;
  for (const w of list) {
    const natural = w.adv * k;
    if (x + natural > width && rows.at(-1).length) {
      const row = rows.at(-1), carry = opts.diff && w.w === -1 && row.length > 1 ? row.pop()[0] : null; // the ayah's number never sits on a line alone
      rows.push([]); x = 0; if (carry) { rows.at(-1).push([carry, 0]); x = carry.adv * k + gap; }
    }
    rows.at(-1).push([w, x]); x += natural + gap;
  }
  const shown = opts.lines ? rows.slice(0, opts.lines) : rows;
  const wide = opts.one != null ? Math.ceil(x - gap + 8) : width, c = document.createElement("canvas"), dpr = Math.min(3, devicePixelRatio || 1);
  c.width = wide * dpr; c.height = Math.ceil(shown.length * pitch) * dpr;
  c.style.cssText = `width:${wide}px;height:${Math.ceil(shown.length * pitch)}px`;
  c.className = "ayah"; c.setAttribute("role", "img"); c.setAttribute("aria-label", ref(s, a));
  const ctx = c.getContext("2d"), colours = get("set:tajweed") ? tajweedColours(layout) : null;
  shown.forEach((r, i) => r.forEach(([w, off]) => {
    const left = wide - (opts.one != null ? 4 : 0) - off - w.adv * k, marked = opts.diff?.has(w.w) || opts.lit?.has(w.w) || (opts.mark && w.w >= opts.mark[0] && w.w < opts.mark[1]);
    if (marked) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = t.hl; ctx.fillRect(left - gap / 2, pitch * i + pitch * 0.08, w.adv * k + gap, pitch * 0.88); }
    if (w.dots) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = t.soft; for (const d of [0.2, 0.5, 0.8]) { ctx.beginPath(); ctx.arc(left + w.adv * k * d, pitch * (i + 0.5) + em * 0.2, 1.3, 0, 7); ctx.fill(); } return; }
    if (w.bar) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = t.mark; ctx.fillRect(left, pitch * i + pitch * 0.2, 2, pitch * 0.64); return; }
    if (opts.hide?.has(w.w)) { if (opts.rule) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = t.mark; ctx.fillRect(left, pitch * (i + 0.5) + em * 0.62, w.adv * k, 2); } return; }
    drawWord(ctx, set, w, left + (w.left - w.box) * k, pitch * (i + 0.5) + em * 0.26, k, [dpr, 0, 0], w.w === -1 ? t.mark : t.ink, colours);
  }));
  return c;
}

/** What a word means, from words/<surah>.json. n: how many words this mushaf writes the ayah with. In two ayahs it splits the first word in two. */
export const meaningAt = (d, a, w, n) => { const l = d[a - 1]; return n > l.length ? Math.max(0, w - 1) : w; };
/** The meanings under the n words of an ayah: [[text, how many words it stands under]]. */
export function meanings(d, a, n) {
  const out = []; let was = -1;
  for (let w = 0; w < n; w++) { const i = meaningAt(d, a, w, n), m = d[a - 1][i]; if (out.length && (i === was || m?.[4])) out.at(-1)[1]++; else out.push([m?.[0] || "", 1]); was = i; }
  return out;
}
