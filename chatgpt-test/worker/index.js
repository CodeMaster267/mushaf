// Throwaway MCP server: can ChatGPT read from it, and can it save to it?
import { DurableObject } from "cloudflare:workers";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id" };
const MAX_BODY = 50_000;

const str = (maxLength, description) => ({ type: "string", minLength: 1, maxLength, description });
const TOOLS = [
  {
    name: "get_sample_question", title: "Get a sample question",
    description: "Returns one sample quiz question. Use it to check that reading works.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "save_quiz", title: "Save a quiz",
    description: "Saves one short multiple-choice quiz to the test page. Use it when the user asks to save a quiz.",
    inputSchema: {
      type: "object", required: ["title", "questions"], additionalProperties: false,
      properties: {
        title: str(100, "Short quiz title"),
        questions: {
          type: "array", minItems: 1, maxItems: 10,
          items: {
            type: "object", required: ["question", "options", "answer"], additionalProperties: false,
            properties: {
              question: str(300, "The question"),
              options: { type: "array", minItems: 2, maxItems: 5, items: str(150, "One option") },
              answer: { type: "integer", minimum: 0, maximum: 4, description: "Position of the right option, counted from 0" },
            },
          },
        },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];
const SAMPLE = { question: "How many surahs are in the Quran?", options: ["110", "114", "120"], answer: 1 };

const isText = (s, max) => typeof s === "string" && s.trim() !== "" && s.length <= max;
function problem(a) {
  if (!isText(a?.title, 100)) return "title must be 1 to 100 characters.";
  if (!Array.isArray(a.questions) || !a.questions.length || a.questions.length > 10) return "questions must hold 1 to 10 items.";
  for (const [i, q] of a.questions.entries()) {
    if (!isText(q?.question, 300)) return `Question ${i + 1} needs text, up to 300 characters.`;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5 || !q.options.every((o) => isText(o, 150))) return `Question ${i + 1} needs 2 to 5 options.`;
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) return `Question ${i + 1}: answer must be an option's position, from 0.`;
  }
}

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
const fail = (id, code, message, status = 200) => json({ jsonrpc: "2.0", id, error: { code, message } }, status);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function mcp(req, store, origin) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(null, -32600, "Too large.", 413);
  let m; try { m = JSON.parse(raw); } catch { return fail(null, -32700, "Not JSON.", 400); }
  if (!m || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(null, -32600, "Not a valid request.", 400);
  if (m.id === undefined) return new Response(null, { status: 202, headers: CORS });

  const reply = (result) => json({ jsonrpc: "2.0", id: m.id, result });
  const p = m.params || {};
  const agent = String(p._meta?.["openai/userAgent"] || p.clientInfo?.name || req.headers.get("user-agent") || "unknown").slice(0, 200);
  const log = (what) => store.log(what, agent);

  switch (m.method) {
    case "initialize":
      await log("connected");
      return reply({
        protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0],
        capabilities: { tools: {} }, serverInfo: { name: "quiz-connection-test", version: "1.0.0" },
        instructions: "A test connection. Read a sample question with get_sample_question, and save a quiz with save_quiz.",
      });
    case "ping": return reply({});
    case "tools/list": await log("listed tools"); return reply({ tools: TOOLS });
    case "tools/call": {
      const say = (text, isError = false) => reply({ content: [{ type: "text", text }], isError });
      if (p.name === "get_sample_question") { await log("READ the sample question"); return say(JSON.stringify(SAMPLE)); }
      if (p.name === "save_quiz") {
        const wrong = problem(p.arguments);
        if (wrong) { await log("tried to save, but the quiz was rejected"); return say(`Not saved. ${wrong}`, true); }
        const { title, questions } = p.arguments;
        await store.save(title, questions.map(({ question, options, answer }) => ({ question, options, answer })));
        await log("SAVED a quiz");
        return say(`Saved "${title}". It is on ${origin}/`);
      }
      return fail(m.id, -32602, "No such tool.");
    }
    default: return fail(m.id, -32601, "Method not found.");
  }
}

function page({ quizzes, calls }) {
  const time = (t) => `<time datetime="${new Date(t).toISOString()}">${new Date(t).toISOString()}</time>`;
  const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>ChatGPT connection test</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:24px 16px}li{margin:4px 0}small{opacity:.7;overflow-wrap:anywhere}section{border-top:1px solid #8886;margin-top:24px}.ok{font-weight:600}.ok::after{content:" (answer)"}</style>
<h1>ChatGPT connection test</h1><p>${quizzes.length ? `Saving works. Quizzes saved: ${quizzes.length}.` : "No quiz saved yet."}</p>
<section><h2>Saved quizzes</h2>${quizzes.map((q) => `<h3>${esc(q.title)}</h3><small>${time(q.at)}</small><ol>${q.questions.map((x) => `<li>${esc(x.question)}<ul>${x.options.map((o, i) => `<li${i === x.answer ? ' class="ok"' : ""}>${esc(o)}</li>`).join("")}</ul></li>`).join("")}</ol>`).join("") || "<p>None.</p>"}</section>
<section><h2>Latest calls</h2><ul>${calls.map((c) => `<li>${esc(c.what)}<br><small>${time(c.at)} · ${esc(c.agent)}</small></li>`).join("") || "<li>None.</li>"}</ul></section>
<script>for(const t of document.querySelectorAll("time"))t.textContent=new Date(t.dateTime).toLocaleString()</script></html>`;
  return new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" } });
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const store = env.STORE.get(env.STORE.idFromName("main"));
    if (u.pathname === "/mcp") {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
      return mcp(req, store, u.origin);
    }
    if (u.pathname === "/" && req.method === "GET") return page(await store.read());
    return new Response("Not found", { status: 404 });
  },
};

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS quizzes(id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT, at INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS calls(id INTEGER PRIMARY KEY AUTOINCREMENT, what TEXT, agent TEXT, at INTEGER)");
  }
  save(title, questions) {
    this.sql.exec("INSERT INTO quizzes(body, at) VALUES(?,?)", JSON.stringify({ title, questions }), Date.now());
    this.sql.exec("DELETE FROM quizzes WHERE id NOT IN (SELECT id FROM quizzes ORDER BY id DESC LIMIT 20)");
  }
  log(what, agent) {
    this.sql.exec("INSERT INTO calls(what, agent, at) VALUES(?,?,?)", what, agent, Date.now());
    this.sql.exec("DELETE FROM calls WHERE id NOT IN (SELECT id FROM calls ORDER BY id DESC LIMIT 40)");
  }
  read() {
    return {
      quizzes: this.sql.exec("SELECT body, at FROM quizzes ORDER BY id DESC").toArray().map((r) => ({ ...JSON.parse(r.body), at: r.at })),
      calls: this.sql.exec("SELECT what, agent, at FROM calls ORDER BY id DESC").toArray(),
    };
  }
}
