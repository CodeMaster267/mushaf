// Turns "type + ayah number" into quiz questions. Whoever asks for a quiz never writes a question, an answer or any Quran text.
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
const KEYS = new Set(["type", "ayah", "count"]);
export const TYPES = ["what_comes_next", "similar_ayahs", "which_page", "carry_on"];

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
    if (q.count != null && q.type !== "carry_on") return no("count is only for carry_on.");
    if (q.type === "similar_ayahs") {
      const e = endings(d, s, a); if (!e) return no(`${s}:${a} has no similar ayah that makes a fair question. Choose one from find_similar_ayahs.`);
      const options = [[s, a, e.cut], ...e.others].map((o) => [random(), o]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      const others = e.others.map(([x, y]) => name(d, x, y)).join(" and ");
      return questions.push({ q: `${name(d, s, a)} starts like this. How does it go on?`, ayah: [s, a], only: [0, e.cut], options: options.map(([x, y, f]) => ({ ayah: [x, y], only: [f, f + 7] })), answer: options.findIndex(([x, y]) => x === s && y === a), why: `The other ${e.others.length > 1 ? "endings are" : "ending is"} from ${others}.` });
    }
    if (d.repeated(s, a)) return no(`${s}:${a} is word for word the same as another ayah, so there's no single right answer.`);
    if (q.type === "which_page") return questions.push({ type: "page", ayah: [s, a] });
    const count = q.type === "carry_on" ? q.count ?? 3 : 1;
    if (!Number.isInteger(count) || count < 1 || count > 10) return no("count must be 1 to 10.");
    if (a + count > last) return no(`${s}:${a} has only ${last - a} ${last - a === 1 ? "ayah" : "ayahs"} after it in its surah.`);
    questions.push({ type: "recite", ayah: [s, a], count });
  });
  return errors.length ? { errors } : { questions };
}

/** First and last ayah that begin on each page of a mushaf. */
export function pageSpans(d, layout) {
  const out = []; d.index.pages[layout].forEach((l, s) => l.forEach((p, a) => { (out[p] ??= [[s + 1, a + 1]])[1] = [s + 1, a + 1]; })); return out;
}
