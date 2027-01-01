// Turns "type + ayah number" into quiz questions. Whoever asks for a quiz never writes a question, an answer or any Quran text.
import { align, plain } from "../src/alike.js";
import { ends } from "../src/ends.js";
let D;
/** Ayah text, similar ayahs and page starts, read once from the app's own files. */
export async function data(assets) {
  if (D) return D;
  const get = async (n) => { const r = await assets.fetch(`https://assets.local/data/${n}.json`); if (!r.ok) throw Error(`${n} didn't load`); return r.json(); };
  const [text, similar, index] = await Promise.all([get("text/hafs"), get("similar"), get("index")]);
  return (D = prepare(text, similar, index));
}
export function prepare(text, similar, index) {
  const seen = new Map(); for (const s of text) for (const a of s) seen.set(a, (seen.get(a) || 0) + 1);
  const starts = []; let n = 0; for (const s of index.surahs) { starts.push(n); n += s[3]; }
  return { words: (s, a) => text[s - 1][a - 1].split(" "), repeated: (s, a) => seen.get(text[s - 1][a - 1]) > 1, similar, index, gid: (s, a) => starts[s - 1] + a };
}
const name = (d, s, a) => `${d.index.surahs[s - 1][0]} ${s}:${a}`;
export const ayahOf = (d, k) => { const m = /^(\d{1,3}):(\d{1,3})$/.exec(String(k)); if (!m) return null; const s = +m[1], a = +m[2]; return d.index.surahs[s - 1]?.[3] >= a && a > 0 ? [s, a] : null; };

/** Endings that can be told apart: the ayah's own, and up to two from ayahs that share the words before it. Null when there's no fair question. */
export function endings(d, s, a) {
  const here = d.words(s, a), part = (w, i) => w.slice(i, i + 5).join(" ");
  const cand = (d.similar[`${s}:${a}`] || []).map(([k, i, j, n]) => { const [x, y] = k.split(":").map(Number), w = d.words(x, y); return { x, y, w, cut: i + n, from: j + n }; }).filter((c) => c.cut < here.length && c.from < c.w.length && here[c.cut] !== c.w[c.from]);
  for (const cut of new Set(cand.map((c) => c.cut))) {
    const used = new Set([part(here, cut)]), others = [];
    for (const c of cand) if (c.cut === cut && others.length < 2 && !used.has(part(c.w, c.from))) { used.add(part(c.w, c.from)); others.push([c.x, c.y, c.from]); }
    if (others.length) return { cut, others };
  }
  return null;
}
/** Other surahs with an ayah like this one, closest first: [surah, ayah], one per surah, up to two. A shared phrase isn't enough: at least 4 words and half of the ayah line up. */
export function lookalikes(d, s, a) {
  const used = new Set([s]), out = []; if (d.repeated(s, a)) return out;
  const here = plain(d.words(s, a)), least = Math.max(4, here.length / 2);
  for (const [k] of d.similar[`${s}:${a}`] || []) { const [x, y] = k.split(":").map(Number); if (out.length < 2 && !used.has(x) && align(here, plain(d.words(x, y))).length >= least) { used.add(x); out.push([x, y]); } }
  return out;
}
const ODD = new Set(["37:130", "72:16"]); // IndoPak splits these into words differently, so single words in them can't be named
/** A place where an ayah like this one has another word, with the same words around it: {at, others: [[surah, ayah, word]]}. Null when there's none. */
export function swaps(d, s, a) {
  if (ODD.has(`${s}:${a}`)) return null; const here = plain(d.words(s, a)), at = new Map();
  for (const [k] of (d.similar[`${s}:${a}`] || []).slice(0, 12)) {
    if (ODD.has(k)) continue; const [x, y] = k.split(":").map(Number), there = plain(d.words(x, y)), p = align(here, there);
    for (let n = 1; n < p.length; n++) { const [i, j] = p[n - 1]; if (p[n][0] !== i + 2 || p[n][1] !== j + 2) continue; const l = at.get(i + 1) ?? at.set(i + 1, []).get(i + 1); if (l.length < 2 && !l.some((o) => o[3] === there[j + 1])) l.push([x, y, j + 1, there[j + 1]]); }
  }
  const best = [...at].sort((m, n) => n[1].length - m[1].length)[0]; return best ? { at: best[0], others: best[1].map((o) => o.slice(0, 3)) } : null;
}
/** The start of the next ayah among starts that could be taken for it: look-alikes first, then its neighbours. */
function nexts(d, s, a) {
  const start = (x, y) => plain(d.words(x, y).slice(0, 6)).join(" "), last = d.index.surahs[s - 1][3], used = new Set([start(s, a + 1), start(s, a)]), out = [];
  const near = [a + 2, a + 3, a - 1, a + 4, a - 2, a + 5, a - 3].filter((y) => y > 0 && y <= last).map((y) => [s, y]), like = (d.similar[`${s}:${a + 1}`] || []).slice(0, 6).map(([k]) => k.split(":").map(Number));
  for (const [x, y] of [...like.slice(0, 1), ...near, ...like.slice(1)]) { const t = start(x, y); if (out.length < 2 && !used.has(t)) { used.add(t); out.push([x, y]); } } return out.length === 2 ? out : null;
}
const KEYS = new Set(["type", "ayah", "count", "hide"]), COUNTS = { carry_on: [1, 10, 3], put_in_order: [3, 5, 4], match_endings: [3, 4, 3] };
export const TYPES = ["what_comes_next", "pick_what_comes_next", "what_comes_before", "carry_on", "finish_the_ayah", "missing_words", "scrambled_words", "which_word", "put_in_order", "match_endings", "similar_ayahs", "which_surah", "which_page"];

/** {questions} ready for the app, or {errors}: one line for each question that isn't fair, so all can be fixed in one go. */
export function make(d, asked, random = Math.random) {
  const errors = [], questions = [], seen = new Set();
  asked.forEach((q, i) => {
    const no = (t) => { errors.push(`Question ${i + 1}: ${t}`); };
    if (!q || typeof q !== "object") return no("needs a type and an ayah.");
    const extra = Object.keys(q).filter((k) => !KEYS.has(k)); if (extra.length) return no(`remove ${extra.map((k) => JSON.stringify(k.slice(0, 30))).join(", ")}. The app writes the question, the options and the answer itself.`);
    if (!TYPES.includes(q.type)) return no(`type must be one of ${TYPES.join(", ")}. Other kinds of question aren't allowed.`);
    const at = ayahOf(d, q.ayah); if (!at) return no("ayah must be a real one, written like 2:255.");
    const [s, a] = at, last = d.index.surahs[s - 1][3], key = `${q.type} ${s}:${a}`;
    if (seen.has(key)) return no("is already in this quiz."); seen.add(key);
    if (q.count != null && !COUNTS[q.type]) return no("count is only for carry_on, put_in_order and match_endings.");
    if (q.hide != null && q.type !== "missing_words") return no("hide is only for missing_words.");
    if (q.type === "missing_words") {
      const hide = q.hide ?? 50, n = d.words(s, a).length; if (!Number.isInteger(hide) || hide < 10 || hide > 100) return no("hide must be 10 to 100.");
      if (n < 4) return no(`${s}:${a} has only ${n} ${n === 1 ? "word" : "words"}, too few to hide some.`);
      return questions.push({ type: "gaps", ayah: [s, a], hide });
    }
    if (q.type === "scrambled_words") {
      const n = d.words(s, a).length; if (n < 4 || n > 40) return no(`${s}:${a} has ${n} ${n === 1 ? "word" : "words"}. Scrambled words needs 4 to 40.`);
      return questions.push({ type: "scramble", ayah: [s, a] });
    }
    if (q.type === "finish_the_ayah") {
      const n = d.words(s, a).length; if (n < 6) return no(`${s}:${a} has only ${n} ${n === 1 ? "word" : "words"}, too few to finish.`);
      return questions.push({ type: "finish", ayah: [s, a], only: [0, Math.min(6, Math.max(2, Math.round(n / 3)))] });
    }
    if (q.type === "which_word") {
      const w = swaps(d, s, a); if (!w) return no(`${s}:${a} has no look-alike that changes a single word. Choose one that find_similar_ayahs lists with which_word true.`);
      const n = d.words(s, a).length, from = [[s, a, w.at], ...w.others].map((o) => [random(), o]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      return questions.push({ kind: "which_word", q: `Which word belongs here in ${name(d, s, a)}?`, ayah: [s, a], ...(n > 30 && { only: [Math.max(0, w.at - 12), Math.min(n, w.at + 13)] }), gap: w.at, options: from.map(([x, y, i]) => ({ ayah: [x, y], one: i })), answer: from.findIndex(([x, y]) => x === s && y === a), why: `The other ${w.others.length > 1 ? "words are" : "word is"} from ${w.others.map(([x, y]) => name(d, x, y)).join(" and ")}.` });
    }
    if (q.type === "which_surah") {
      const like = lookalikes(d, s, a); if (!like.length) return no(`${s}:${a} has no look-alike in another surah. Choose one that find_similar_ayahs lists with which_surah true.`);
      const from = [[s, a], ...like].map((o) => [random(), o]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      return questions.push({ kind: "which_surah", q: "Which surah is this ayah from?", ayah: [s, a], only: [0, d.words(s, a).length], options: from.map(([x]) => d.index.surahs[x - 1][0]), from, answer: from.findIndex(([x]) => x === s), why: `It's ${name(d, s, a)}. ${like.length > 1 ? "The ones like it are" : "The one like it is"} ${like.map(([x, y]) => name(d, x, y)).join(" and ")}.` });
    }
    if (q.type === "similar_ayahs") {
      const e = endings(d, s, a); if (!e) return no(`${s}:${a} has no similar ayah that makes a fair question. Choose one from find_similar_ayahs.`);
      const options = [[s, a, e.cut], ...e.others].map((o) => [random(), o]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      const others = e.others.map(([x, y]) => name(d, x, y)).join(" and ");
      return questions.push({ q: `${name(d, s, a)} starts like this. How does it go on?`, ayah: [s, a], only: [0, e.cut], options: options.map(([x, y, f]) => ({ ayah: [x, y], only: [f, f + 7] })), answer: options.findIndex(([x, y]) => x === s && y === a), why: `The other ${e.others.length > 1 ? "endings are" : "ending is"} from ${others}.` });
    }
    if (d.repeated(s, a)) return no(`${s}:${a} is word for word the same as another ayah, so there's no single right answer.`);
    if (q.type === "which_page") return questions.push({ type: "page", ayah: [s, a] });
    if (q.type === "pick_what_comes_next") {
      if (a === last) return no(`${s}:${a} is the last ayah of its surah, so nothing comes after it.`); const l = nexts(d, s, a); if (!l) return no(`${s}:${a} has too few other ayahs to choose from.`);
      const from = [[s, a + 1], ...l].map((o) => [random(), o]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      return questions.push({ kind: "pick_what_comes_next", q: "How does the next ayah start?", ayah: [s, a], of: [s, a + 1], options: from.map(([x, y]) => ({ ayah: [x, y], only: [0, 6] })), answer: from.findIndex(([x, y]) => x === s && y === a + 1), why: `It's ${name(d, s, a + 1)}. The others are from ${l.map(([x, y]) => name(d, x, y)).join(" and ")}.` });
    }
    if (q.type === "what_comes_before") return a > 1 ? questions.push({ type: "before", ayah: [s, a] }) : no(`${s}:${a} is the first ayah of its surah, so nothing comes before it.`);
    const [min, max, usual] = COUNTS[q.type] || [1, 1, 1], count = q.count ?? usual;
    if (!Number.isInteger(count) || count < min || count > max) return no(`count must be ${min} to ${max}.`);
    if (q.type === "put_in_order") {
      if (a + count - 1 > last) return no(`only ${last - a + 1} ${last === a ? "ayah is" : "ayahs are"} left from ${s}:${a} to the end of its surah.`);
      const l = Array.from({ length: count }, (_, i) => d.words(s, a + i).slice(0, 8).join(" ")); if (new Set(l).size < count) return no(`two of the ${count} ayahs from ${s}:${a} start the same, so their order can't be told.`);
      return questions.push({ type: "order", ayah: [s, a], count });
    }
    if (q.type === "match_endings") {
      if (a + count - 1 > last) return no(`only ${last - a + 1} ${last === a ? "ayah is" : "ayahs are"} left from ${s}:${a} to the end of its surah.`);
      const l = Array.from({ length: count }, (_, i) => d.words(s, a + i)), cut = l.map((w) => ends(w.length)); if (l.some((w) => w.length < 4)) return no(`the ayahs from ${s}:${a} are too short to split.`);
      const text = (k) => new Set(l.map((w, i) => plain(k ? w.slice(cut[i][1]) : w.slice(0, cut[i][0])).join(" "))).size; if (text(0) < count || text(1) < count) return no(`two of the ${count} ayahs from ${s}:${a} begin or end the same, so they can't be told apart.`);
      return questions.push({ type: "match", ayah: [s, a], count });
    }
    if (a + count > last) return no(`${s}:${a} has only ${last - a} ${last - a === 1 ? "ayah" : "ayahs"} after it in its surah.`);
    questions.push({ type: "recite", ayah: [s, a], count });
  });
  return errors.length ? { errors } : { questions };
}

/** First and last ayah that begin on each page of a mushaf. */
export function pageSpans(d, layout) {
  const out = []; d.index.pages[layout].forEach((l, s) => l.forEach((p, a) => { (out[p] ??= [[s + 1, a + 1]])[1] = [s + 1, a + 1]; })); return out;
}
