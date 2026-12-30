// What ChatGPT can do once it's let in: read progress, look up similar ayahs, and add a quiz. Nothing else.
import { data, make, endings, ayahOf, pageSpans, TYPES } from "./quizmaker.js";
import { challenge } from "./oauth.js";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], KEEP = 20;
const auth = { securitySchemes: [{ type: "oauth2", scopes: ["quizzes"] }] };
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const tool = (name, title, description, properties, required, annotations) => ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations, ...auth, _meta: auth });
const TOOLS = [
  tool("get_progress", "See progress", "What the reader has memorised: their pages marked smooth, shaky, forgot or known, the ayahs they missed in tests, and recent quizzes with scores. Call this before making a quiz.", {}, [], read),
  tool("find_similar_ayahs", "Find similar ayahs", "Lists ayahs that begin like another ayah and then go on differently, with the ayahs they get mixed up with. Only these work for similar_ayahs questions. With no input it looks through the reader's marked pages.", {
    surah: { type: "integer", minimum: 1, maximum: 114, description: "Only this surah" }, juz: { type: "integer", minimum: 1, maximum: 30, description: "Only this juz" },
  }, [], read),
  tool("save_quiz", "Add a quiz to the app", "Adds a memorisation quiz to the reader's Quran app. You choose only the question types and the ayahs. The app writes the questions, draws the ayahs from the mushaf and checks the answers, so there is nowhere to put question text. Trivia, vocabulary and questions about surah names aren't possible.", {
    title: { type: "string", minLength: 1, maxLength: 60, description: "Short and specific, for example: Shaky pages in juz 1" },
    note: { type: "string", maxLength: 120, description: "One short line on what it covers. Don't give answers away." },
    questions: { type: "array", minItems: 3, maxItems: 20, items: { type: "object", required: ["type", "ayah"], additionalProperties: false, properties: {
      type: { type: "string", enum: TYPES, description: "what_comes_next: sees the ayah, recites the one after it. carry_on: sees the ayah, recites the next few. similar_ayahs: sees how the ayah starts, picks its ending among look-alikes. which_page: says which page of their mushaf it's on." },
      ayah: { type: "string", pattern: "^\\d{1,3}:\\d{1,3}$", description: "surah:ayah, for example 2:255" },
      count: { type: "integer", minimum: 1, maximum: 10, description: "carry_on only: how many ayahs to recite. 3 if left out." },
    } } },
  }, ["title", "questions"], { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }),
];
const GUIDE = "Makes memorisation quizzes for one reader's Quran app. Call get_progress first. Put forgotten and shaky pages and missed ayahs first, and stay inside the pages the reader has marked unless they name another place. Mix the question types, and use find_similar_ayahs for similar_ayahs questions. If they don't say how long, make about 10 questions. After saving, tell them it's in the app under Test. Don't list the questions, since that gives them away, and don't quote Quran text from memory.";

const LABEL = { 3: "smooth", 2: "shaky", 1: "forgot" };
const ago = (t) => new Date(t).toISOString().slice(0, 10);
const key = ([s, a]) => `${s}:${a}`;

export class Tutor {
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
    const quizzes = this.all("SELECT body, at FROM quizzes ORDER BY at DESC LIMIT 10").map((r) => { const q = JSON.parse(r.body), done = this.value(`quizdone:${q.id}`); return { title: q.title, made: ago(r.at), questions: q.questions.length, result: done?.score ? `${done.score[0]} of ${done.score[1]} right on ${ago(done.at)}` : "not taken yet" }; });
    return { mushaf: l, marked_pages: pages, missed_ayahs: answers, recent_quizzes: quizzes, ...(!Object.keys(pages).length && { note: "No pages are marked yet. Ask the reader which surahs or juz they know." }) };
  }
  similar(d, { surah, juz }) {
    const mine = this.marked(d), j = juz ? d.gid(...d.index.juz[juz - 1]) : 0, end = juz && juz < 30 ? d.gid(...d.index.juz[juz]) : 1e9;
    if (!surah && !juz && !mine.any) return { ayahs: [], note: "No pages are marked yet, so name a surah or a juz." };
    const out = []; let more = 0;
    for (const k of Object.keys(d.similar)) {
      const [s, a] = ayahOf(d, k), g = d.gid(s, a); if ((surah && s !== surah) || (juz && (g < j || g >= end)) || (!surah && !juz && !mine.has(s, a))) continue;
      const e = endings(d, s, a); if (!e) continue; if (out.length >= 80) { more++; continue; } out.push({ ayah: k, mixed_up_with: e.others.map(([x, y]) => `${x}:${y}`), on_marked_page: mine.has(s, a) });
    }
    return { ayahs: out, ...(more && { note: `${more} more not shown. Narrow it with surah or juz.` }), ...(!out.length && { note: "None here." }) };
  }
  save(d, a) {
    const text = (s, n) => typeof s === "string" && s.trim().length > 0 && s.length <= n, stop = (t) => { throw Object.assign(Error(t), { say: true }); };
    if (!text(a.title, 60)) stop("The title must be 1 to 60 characters.");
    if (a.note != null && a.note !== "" && !text(a.note, 120)) stop("The note can be up to 120 characters.");
    if (!Array.isArray(a.questions) || a.questions.length < 3 || a.questions.length > 20) stop("A quiz has 3 to 20 questions.");
    const r = make(d, a.questions); if (r.errors) stop(`Nothing was saved. Fix these and send the whole quiz again:\n${r.errors.join("\n")}`);
    const id = "ai-" + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, "0")).join(""), mine = this.marked(d);
    this.sql.exec("INSERT INTO quizzes VALUES(?,?,?)", id, JSON.stringify({ id, by: "ChatGPT", title: a.title.trim(), note: (a.note || "").trim(), questions: r.questions }), Date.now());
    this.sql.exec("DELETE FROM quizzes WHERE id LIKE 'ai-%' AND id NOT IN (SELECT id FROM quizzes WHERE id LIKE 'ai-%' ORDER BY at DESC, rowid DESC LIMIT ?)", KEEP);
    const outside = mine.any ? r.questions.filter((q) => !mine.has(...q.ayah)).map((q) => key(q.ayah)) : [];
    return { saved: true, title: a.title.trim(), questions: r.questions.length, where: "In the Quran app, under Test. It shows up when the app is next opened.", ...(outside.length && { note: `Not on the reader's marked pages: ${outside.join(", ")}.` }) };
  }

  async fetch(req) {
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    const fail = (id, code, message, status = 200) => json({ jsonrpc: "2.0", id, error: { code, message } }, status);
    const raw = await req.text(); if (raw.length > 50000) return fail(null, -32600, "Too large.", 413);
    let m; try { m = JSON.parse(raw); } catch { return fail(null, -32700, "Not JSON.", 400); }
    if (!m || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(null, -32600, "Not a valid request.", 400);
    if (m.id === undefined) return new Response(null, { status: 202 });
    const p = m.params || {}, reply = (result) => json({ jsonrpc: "2.0", id: m.id, result });
    if (m.method === "initialize") return reply({ protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "quran", title: "Quran", version: "1.0.0" }, instructions: GUIDE });
    if (m.method === "ping") return reply({});
    if (m.method === "tools/list") return reply({ tools: TOOLS });
    if (m.method !== "tools/call") return fail(m.id, -32601, "Method not found.");
    const a = p.arguments || {}, run = { get_progress: (d) => this.progress(d), find_similar_ayahs: (d) => this.similar(d, a), save_quiz: (d) => this.save(d, a) }[p.name];
    if (!run) return fail(m.id, -32602, "No such tool.");
    if (p.name === "find_similar_ayahs" && [[a.surah, 114], [a.juz, 30]].some(([v, n]) => v != null && !(Number.isInteger(v) && v >= 1 && v <= n))) return reply({ content: [{ type: "text", text: "surah is 1 to 114 and juz is 1 to 30." }], isError: true });
    try { const r = run(await data(this.assets)); return reply({ content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: false }); }
    catch (e) { if (!e.say) console.error(p.name, e?.stack || e); return reply({ content: [{ type: "text", text: e.say ? e.message : "The app couldn't do that just now. Try again." }], isError: true }); }
  }
}
export const refuse = (o) => new Response(JSON.stringify({ error: "Connect first." }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": challenge(o) } });
