// What ChatGPT can do once it's let in: read progress and answers, look up and compare similar ayahs, add a quiz, and mark pages if the owner allows it. Nothing else.
import { data, make, endings, lookalikes, ayahOf, pageSpans, TYPES } from "./quizmaker.js";
import { compare } from "../src/alike.js";
import { challenge } from "./oauth.js";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], KEEP = 20;
const auth = { securitySchemes: [{ type: "oauth2", scopes: ["quizzes"] }] };
export const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const tool = (name, title, description, properties, required, annotations) => ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations, ...auth, _meta: auth });
const where = { surah: { type: "integer", minimum: 1, maximum: 114, description: "Only this surah" }, juz: { type: "integer", minimum: 1, maximum: 30, description: "Only this juz" } }, AYAH = { type: "string", pattern: "^\\d{1,3}:\\d{1,3}$", description: "surah:ayah, for example 2:255" };
export const TOOLS = [
  tool("get_progress", "See progress", "Start here. What the reader has memorised and how it's holding: pages marked smooth, shaky, forgot or known, how they do at each kind of question, the ayahs they miss, the pairs they mix up, their weakest pages, and recent quizzes with scores.", {}, [], read),
  tool("get_answers", "See past answers", "Every answer the reader gave in tests, right and wrong, newest first: the ayah, the kind of question, when, and what they picked or recited wrong instead. The app listens to recitation and marks about 2 right words in 100 by mistake, so treat one marked word as a maybe and a repeated one as real. Use it to go through a quiz with them, or to see whether something they used to miss is now right.", {
    ...where, quiz: { type: "string", maxLength: 40, description: "Only this quiz: an id from get_progress" }, only: { type: "string", enum: ["wrong", "right"], description: "Leave out for both" }, days: { type: "integer", minimum: 1, maximum: 180, description: "Only the last so many days" },
  }, [], read),
  tool("get_page_activity", "See page activity", "Which pages the reader opens most and is tested on most, with how many answers were right on each, plus marked pages they haven't opened or been tested on lately. Good for finding what's being neglected.", {}, [], read),
  tool("find_similar_ayahs", "Find similar ayahs", "Lists ayahs that are easily mixed up, with the ones they're mixed up with, and says which question types each can be used for: similar_ayahs, which_surah or both. With no input it looks through the reader's marked pages.", where, [], read),
  tool("compare_ayahs", "Compare two ayahs", "Lines up two ayahs from the app's own text and returns both, with the words that differ. Use it whenever you explain how two ayahs differ, so the wording is exact.", { first: AYAH, second: AYAH }, ["first", "second"], read),
  tool("save_quiz", "Add a quiz to the app", "Adds a memorisation quiz to the reader's Quran app. You choose only the question types and the ayahs. The app writes the questions, draws the ayahs from the mushaf and checks the answers, so there is nowhere to put question text. Trivia, vocabulary and questions about what surah names mean aren't possible.", {
    title: { type: "string", minLength: 1, maxLength: 60, description: "Short and specific, for example: Shaky pages in juz 1" },
    note: { type: "string", maxLength: 120, description: "One short line on what it covers. Don't give answers away." },
    questions: { type: "array", minItems: 3, maxItems: 20, items: { type: "object", required: ["type", "ayah"], additionalProperties: false, properties: {
      type: { type: "string", enum: TYPES, description: "what_comes_next: sees the ayah, recites the one after it. what_comes_before: recites the one before it, which is harder. carry_on: recites the next few. missing_words: sees the ayah with some words hidden and recites it whole. put_in_order: gets ayahs mixed up, starting from this one, and puts them in order. similar_ayahs: sees how the ayah starts, picks its ending among look-alikes. which_surah: sees an ayah that has a look-alike in another surah, says which surah it's from. which_page: says which page of their mushaf it's on." },
      ayah: AYAH,
      count: { type: "integer", minimum: 1, maximum: 10, description: "carry_on: how many ayahs to recite, 1 to 10, 3 if left out. put_in_order: how many ayahs, 3 to 5, 4 if left out." },
      hide: { type: "integer", minimum: 10, maximum: 100, description: "missing_words only: percent of the words to hide. 50 if left out. 100 means recite it knowing only its number." },
    } } },
  }, ["title", "questions"], { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }),
  tool("mark_pages", "Mark pages", "Marks how well the reader knows some pages, only when they ask for it or tell you. Give one of surah, juz, or from (and to). It works only if they switched it on in the app. The answer lists what each page was before, so it can be put back.", {
    ...where, from: { type: "integer", minimum: 1, maximum: 604, description: "First page" }, to: { type: "integer", minimum: 1, maximum: 604, description: "Last page. Same as from if left out" },
    mark: { type: "string", enum: ["smooth", "shaky", "forgot", "known", "none"], description: "known: memorised, with no word on how well, and it leaves pages that already have a mark alone. none: takes the mark off." },
  }, ["mark"], { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }),
];
const GUIDE = `Helps one reader keep what they've memorised of the Quran, using their own app. Call get_progress first.
Making a quiz: put missed ayahs, mix-ups, forgotten and shaky pages first, and stay inside the pages they marked unless they name another place. Mix the question types and fit them to the problem: similar_ayahs and which_surah for mix-ups, missing_words and carry_on for weak pages, put_in_order and what_comes_before for the flow of a passage. If they don't say how long, make about 10 questions. When they've since got something right, make it harder or leave it. After saving, tell them it's in the app under Test. Don't list the questions, since that gives them away.
Going through results: get_answers says what they got wrong and what they picked instead. Use compare_ayahs to show exactly where two ayahs part, and offer a short quiz on them.
Never quote Quran text from memory, only what compare_ayahs and get_answers return. They choose what to revise, so suggest and don't set schedules. Say plainly when there are too few answers to tell.`;

const LABEL = { 3: "smooth", 2: "shaky", 1: "forgot" };
const ago = (t) => new Date(t).toISOString().slice(0, 10);
const key = ([s, a]) => `${s}:${a}`, share = (x) => ({ right: x.ok, of: x.n });
/** [[page, label]] in page order, with runs of the same label joined. */
const runs = (l) => { const out = []; for (const [p, x] of l) { const v = out.at(-1); if (v && v.to === p - 1 && v.x === x) v.to = p; else out.push({ from: p, to: p, x }); } return out.map((r) => [r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`, r.x]); };
export const stop = (t) => { throw Object.assign(Error(t), { say: true }); };

export class Tutor {
  by = "ChatGPT"; tools = TOOLS; guide = GUIDE;
  constructor(sql, assets) { this.sql = sql; this.assets = assets; }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  value(k) { const r = this.all("SELECT v FROM kv WHERE k=?", k)[0]; return r ? JSON.parse(r.v) : null; }
  layout() { const l = this.value("set:layout"); return ["madani", "uthmani"].includes(l) ? l : "indopak"; }
  /** Marked pages of the mushaf in use: [page, grade] */
  pages(d) {
    const read = (f) => new Map(this.all("SELECT k,v FROM kv WHERE k LIKE ?", f + "%").map((r) => [+r.k.slice(f.length), JSON.parse(r.v)]).filter(([, v]) => v)), now = read("grade:madina:"), was = read("grade:indopak:");
    if (was.size) d.index.moved.main.forEach((p, i) => { if (was.has(p) && !now.has(i + 1)) now.set(i + 1, was.get(p)); }); // marks from before the IndoPak pages moved, until the app is next opened
    return [...now].map(([p, v]) => [p, LABEL[v.g] || "known"]).sort((a, b) => a[0] - b[0]);
  }
  marked(d) { // tests whether an ayah begins on a marked page
    const l = this.layout(), on = new Set(this.pages(d).map((p) => p[0])); return { any: on.size > 0, has: (s, a) => on.has(d.index.pages[l][s - 1][a - 1]) };
  }

  progress(d) {
    const l = this.layout(), spans = pageSpans(d, l), pages = {};
    for (const [p, g] of this.pages(d)) { if (!spans[p]) continue; const list = (pages[g] ??= []), prev = list.at(-1); if (prev?.to === p - 1) { prev.to = p; prev.last = spans[p][1]; } else list.push({ from: p, to: p, first: spans[p][0], last: spans[p][1] }); }
    for (const g in pages) pages[g] = pages[g].map((r) => ({ pages: r.from === r.to ? `${r.from}` : `${r.from}-${r.to}`, ayahs: `${key(r.first)} to ${key(r.last)}` }));
    const answers = this.all("SELECT k,v FROM kv WHERE k LIKE 'quiz:%'").map((r) => ({ ayah: r.k.slice(5), v: JSON.parse(r.v) })).filter((x) => x.v?.miss > 0).sort((a, b) => b.v.miss / (b.v.ok + b.v.miss) - a.v.miss / (a.v.ok + a.v.miss) || b.v.at - a.v.at).slice(0, 40).map(({ ayah, v }) => ({ ayah, missed: v.miss, right: v.ok }));
    const quizzes = this.all("SELECT body, at FROM quizzes ORDER BY at DESC LIMIT 10").map((r) => { const q = JSON.parse(r.body), done = this.value(`quizdone:${q.id}`); return { id: q.id, title: q.title, made: ago(r.at), questions: q.questions.length, result: done?.score ? `${done.score[0]} of ${done.score[1]} right on ${ago(done.at)}` : "not taken yet" }; });
    const log = this.log(), kinds = {}, mixed = new Map(); for (const e of log) { const x = (kinds[e.k || "question"] ??= { ok: 0, n: 0 }); x.n++; if (e.ok) x.ok++; if (e.p) { const k = `${e.s}:${e.a}>${key(e.p)}`, v = mixed.get(k) || { ayah: `${e.s}:${e.a}`, picked_instead: key(e.p), times: 0, last: "" }; v.times++; if (e.day > v.last) v.last = e.day; mixed.set(k, v); } }
    for (const k in kinds) kinds[k] = share(kinds[k]);
    const weak = this.tested(d, l).filter((p) => p.n > p.ok).sort((a, b) => a.ok / a.n - b.ok / b.n || b.n - a.n).slice(0, 15).map((p) => ({ page: p.page, ...share(p) }));
    return { mushaf: l, marked_pages: pages, by_question_type: kinds, missed_ayahs: answers, mixed_up: [...mixed.values()].sort((a, b) => b.times - a.times || (a.last < b.last ? 1 : -1)).slice(0, 25), weakest_pages: weak, recent_quizzes: quizzes, ...(!Object.keys(pages).length && { note: "No pages are marked yet. Ask the reader which surahs or juz they know." }) };
  }
  /** Every answer on record, oldest first. The app writes one row per device and day. */
  log() { return this.all("SELECT k,v FROM kv WHERE k LIKE 'log:%' ORDER BY k").flatMap((r) => { const l = JSON.parse(r.v), day = r.k.slice(4, 14); return Array.isArray(l) ? l.filter((e) => e?.s && e.a).map((e) => ({ ...e, day })) : []; }).sort((a, b) => a.t - b.t); }
  /** How each page did in tests, by the page an ayah begins on. */
  tested(d, l) { const by = new Map(); for (const e of this.log()) { const page = d.index.pages[l][e.s - 1]?.[e.a - 1]; if (!page) continue; const x = by.get(page) || { page, ok: 0, n: 0, last: "" }; x.n++; if (e.ok) x.ok++; if (e.day > x.last) x.last = e.day; by.set(page, x); } return [...by.values()]; }
  inside(d, { surah, juz }) { const j = juz ? d.gid(...d.index.juz[juz - 1]) : 0, end = juz && juz < 30 ? d.gid(...d.index.juz[juz]) : 1e9; return (s, a) => { const g = d.gid(s, a); return (!surah || s === surah) && g >= j && g < end; }; }

  answers(d, a) {
    const l = this.layout(), ok = this.inside(d, a), from = a.days ? Date.now() - a.days * 864e5 : 0, titles = Object.fromEntries(this.all("SELECT id, body FROM quizzes").map((r) => [r.id, JSON.parse(r.body).title]));
    const all = this.log().filter((e) => ok(e.s, e.a) && e.t >= from && (!a.quiz || e.q === a.quiz) && (!a.only || !!e.ok === (a.only === "right"))).reverse();
    const rows = all.slice(0, 120).map((e) => ({ day: e.day, ayah: `${e.s}:${e.a}`, page: d.index.pages[l][e.s - 1]?.[e.a - 1], type: e.k || "question", right: !!e.ok, ...(e.p && { picked_instead: key(e.p) }), ...(e.g && { page_guessed: e.g }), ...(e.w && { recited_wrong: this.said(d, e.w) }), ...(e.n && { ayahs_in_a_row: e.n }), ...(e.q && { quiz: titles[e.q] || "a quiz no longer kept" }), ...(e.again && { second_go: true }) }));
    return { answers: rows, right: all.filter((e) => e.ok).length, of: all.length, ...(all.length > rows.length && { note: `The newest ${rows.length} are listed. Narrow it with surah, juz, quiz, only or days.` }), ...(!all.length && { note: "No answers on record here. The app began listing answers at the end of December 2026. Older ones are only counted, under missed_ayahs in get_progress." }) };
  }
  /** Words the listening check marked, in the app's own text. IndoPak splits two ayahs into words differently, so those are left as numbers. */
  said(d, w) { return w.map(([s, a, i]) => { const k = `${s}:${a}`, text = ["37:130", "72:16"].includes(k) ? null : d.words(s, a)[i]; return { ayah: k, word: i + 1, ...(text && { text }) }; }); }
  activity(d) {
    const l = this.layout(), tested = this.tested(d, l), spans = pageSpans(d, l), at = (p) => (spans[p] ? { ayahs: `${key(spans[p][0])} to ${key(spans[p][1])}` } : {}), marks = this.pages(d), sees = this.value("gpt:sees") === true, open = new Map();
    if (sees) for (const r of this.all("SELECT k,v FROM kv WHERE k LIKE 'seen:%'")) { const p = +r.k.split(":")[2], v = JSON.parse(r.v); if (!v || !p) continue; const x = open.get(p) || { page: p, n: 0, last: "", since: "9" }; x.n += v.n; if (v.day > x.last) x.last = v.day; if (v.since < x.since) x.since = v.since; open.set(p, x); }
    const old = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10), done = new Map(tested.map((p) => [p.page, p.last])), stale = (m) => runs(marks.filter(([p]) => !(m(p) > old)).map(([p, mark]) => [p, `${mark}|${m(p) || "never"}`])).slice(0, 80).map(([pages, x]) => ({ pages, mark: x.split("|")[0], last: x.split("|")[1] }));
    return {
      ...(sees ? { opened_most: [...open.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, 25).map((p) => ({ page: p.page, ...at(p.page), times: p.n, last: p.last })), opened_counted_since: [...open.values()].map((p) => p.since).sort()[0] || "nothing yet", marked_but_not_opened_for_two_weeks: stale((p) => open.get(p)?.last) } : { opened_pages: this.value("gpt:sees") === false ? "The reader switched this off in the app, under More, Connect ChatGPT." : "Not shared yet. The app asks the reader about it the next time they open it." }),
      tested_most: [...tested].sort((a, b) => b.n - a.n).slice(0, 25).map((p) => ({ page: p.page, ...at(p.page), ...share(p), last: p.last })), marked_but_not_tested_for_two_weeks: stale((p) => done.get(p)),
    };
  }
  compare(d, a) {
    const x = ayahOf(d, a.first), y = ayahOf(d, a.second); if (!x || !y) stop("Both must be real ayahs, written like 2:255."); if (key(x) === key(y)) stop("Those are the same ayah.");
    const u = d.words(...x), v = d.words(...y), c = compare(u, v), side = (at, w, s) => ({ ayah: `${d.index.surahs[at[0] - 1][0]} ${key(at)}`, text: w.join(" "), only_here: [...s.diff].sort((p, q) => p - q).map((i) => ({ word: i + 1, text: w[i] })) });
    return { quoting: "Copy the Arabic below character for character. Don't respell it in another script style.", first: side(x, u, c.a), second: side(y, v, c.b), kind: { same: "word for word the same", vowel: "same words, different vowel endings", order: "same words in another order", words: "different, missing or added words", other: "these two don't share a passage, so there's nothing to line up" }[c.kind], ...(c.kind !== "other" && c.kind !== "same" && { note: "only_here covers the stretch they share and the few words around it. Long ayahs may differ further away." }) };
  }
  mark(d, a) {
    if (this.value("gpt:marks") !== true) stop("Marking pages is switched off. The reader can turn it on in the app: More, Connect ChatGPT, Let it mark pages.");
    const G = { smooth: 3, shaky: 2, forgot: 1, known: 0, none: null }, P = d.index.pages[this.layout()], page = ([s, n]) => P[s - 1][n - 1]; if (!Object.hasOwn(G, a.mark)) stop("mark must be smooth, shaky, forgot, known or none.");
    if ([a.surah, a.juz, a.from].filter((x) => x != null).length !== 1) stop("Give one of surah, juz, or from.");
    const next = a.juz && a.juz < 30 ? d.index.juz[a.juz] : null, [from, to] = a.surah ? [P[a.surah - 1][0], P[a.surah - 1].at(-1)] : a.juz ? [page(d.index.juz[a.juz - 1]), next ? P.flat()[d.gid(...next) - 2] : 604] : [a.from, a.to ?? a.from];
    if (![from, to].every((n) => Number.isInteger(n) && n >= 1 && n <= 604) || to < from) stop("Pages run from 1 to 604, and to can't be before from.");
    const was = new Map(this.pages(d)), before = [], now = Date.now(), rev = this.all("SELECT coalesce(max(rev),0) r FROM kv")[0].r + 1; let changed = 0;
    for (let p = from; p <= to; p++) { const old = was.get(p) || "none"; if (old === a.mark || (a.mark === "known" && old !== "none")) continue; before.push([p, old]); changed++; this.sql.exec("INSERT OR REPLACE INTO kv VALUES(?,?,?,?)", `grade:madina:${p}`, JSON.stringify(a.mark === "none" ? null : { g: G[a.mark], at: now }), now, rev); }
    return { marked: a.mark, pages: from === to ? `${from}` : `${from}-${to}`, changed, before: runs(before).map(([pages, mark]) => ({ pages, mark })), note: "It shows in the app the next time it's opened." };
  }
  similar(d, { surah, juz }) {
    const mine = this.marked(d), ok = this.inside(d, { surah, juz });
    if (!surah && !juz && !mine.any) return { ayahs: [], note: "No pages are marked yet, so name a surah or a juz." };
    const out = []; let more = 0;
    for (const k of Object.keys(d.similar)) {
      const [s, a] = ayahOf(d, k); if (!ok(s, a) || (!surah && !juz && !mine.has(s, a))) continue;
      const e = endings(d, s, a), o = lookalikes(d, s, a); if (!e && !o.length) continue; if (out.length >= 80) { more++; continue; } out.push({ ayah: k, mixed_up_with: [...new Set([...(e?.others || []), ...o].map(key))], similar_ayahs: !!e, which_surah: o.length > 0, on_marked_page: mine.has(s, a) });
    }
    return { ayahs: out, ...(more && { note: `${more} more not shown. Narrow it with surah or juz.` }), ...(!out.length && { note: "None here." }) };
  }
  save(d, a) {
    const text = (s, n) => typeof s === "string" && s.trim().length > 0 && s.length <= n;
    if (!text(a.title, 60)) stop("The title must be 1 to 60 characters.");
    if (a.note != null && a.note !== "" && !text(a.note, 120)) stop("The note can be up to 120 characters.");
    if (!Array.isArray(a.questions) || a.questions.length < 3 || a.questions.length > 20) stop("A quiz has 3 to 20 questions.");
    const r = make(d, a.questions); if (r.errors) stop(`Nothing was saved. Fix these and send the whole quiz again:\n${r.errors.join("\n")}`);
    const id = "ai-" + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join(""), mine = this.marked(d);
    this.sql.exec("INSERT INTO quizzes VALUES(?,?,?)", id, JSON.stringify({ id, by: this.by, title: a.title.trim(), note: (a.note || "").trim(), questions: r.questions }), Date.now());
    this.sql.exec("DELETE FROM quizzes WHERE id LIKE 'ai-%' AND id NOT IN (SELECT id FROM quizzes WHERE id LIKE 'ai-%' ORDER BY at DESC, rowid DESC LIMIT ?)", KEEP);
    const outside = mine.any ? r.questions.filter((q) => !mine.has(...q.ayah)).map((q) => key(q.ayah)) : [];
    return { saved: true, title: a.title.trim(), questions: r.questions.length, where: "In the Quran app, under Test. It shows up when the app is next opened.", ...(outside.length && { note: `Not on the reader's marked pages: ${outside.join(", ")}.` }) };
  }

  runs(a) { return { get_progress: (d) => this.progress(d), get_answers: (d) => this.answers(d, a), get_page_activity: (d) => this.activity(d), find_similar_ayahs: (d) => this.similar(d, a), compare_ayahs: (d) => this.compare(d, a), save_quiz: (d) => this.save(d, a), mark_pages: (d) => this.mark(d, a) }; }
  async fetch(req) {
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    const fail = (id, code, message, status = 200) => json({ jsonrpc: "2.0", id, error: { code, message } }, status);
    const raw = await req.text(); if (raw.length > 50000) return fail(null, -32600, "Too large.", 413);
    let m; try { m = JSON.parse(raw); } catch { return fail(null, -32700, "Not JSON.", 400); }
    if (!m || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(null, -32600, "Not a valid request.", 400);
    if (m.id === undefined) return new Response(null, { status: 202 });
    const p = m.params || {}, reply = (result) => json({ jsonrpc: "2.0", id: m.id, result });
    if (m.method === "initialize") return reply({ protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "quran", title: "Quran", version: "2.0.0" }, instructions: this.guide });
    if (m.method === "ping") return reply({});
    if (m.method === "tools/list") return reply({ tools: this.tools });
    if (m.method !== "tools/call") return fail(m.id, -32601, "Method not found.");
    const a = p.arguments || {}, run = Object.hasOwn(this.runs(a), p.name) && this.tools.some((t) => t.name === p.name) ? this.runs(a)[p.name] : null;
    if (!run) return fail(m.id, -32602, "No such tool.");
    if ([[a.surah, 114], [a.juz, 30]].some(([v, n]) => v != null && !(Number.isInteger(v) && v >= 1 && v <= n))) return reply({ content: [{ type: "text", text: "surah is 1 to 114 and juz is 1 to 30." }], isError: true });
    try { const r = await run(await data(this.assets)); return reply({ content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: false }); }
    catch (e) { if (!e.say) console.error(p.name, e?.stack || e); return reply({ content: [{ type: "text", text: e.say ? e.message : "The app couldn't do that just now. Try again." }], isError: true }); }
  }
}
export const refuse = (o, door) => new Response(JSON.stringify({ error: "Connect first." }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": challenge(o, door) } });
