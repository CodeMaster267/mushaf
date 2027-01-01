// Backup, reports and quizzes. Each reader has a Durable Object with its own SQLite database, so one never sees or overwrites the other's.
// Muhammad came first: his is called "main" and his calls are /api/…. Anyone else's are /api/<id>/…, for example /api/samina/me.
import { DurableObject } from "cloudflare:workers";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { Access, metadata, DOORS } from "./oauth.js";
import { Tutor, refuse } from "./mcp.js";
import { Keeper } from "./claude.js";
import { READERS, nameOf } from "../src/readers.js";
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const bad = (error, status = 400) => json({ error }, status);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const b64 = { to: (u) => btoa(String.fromCharCode(...u)), from: (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) };
const YEAR = 400 * 864e5, FIRST = READERS[0].id;
/** Whose call this is, and what it asks for: ["samina", "sync"]. */
const split = (path) => { const m = /^\/api\/(?:([a-z]+)\/)?(.*)$/.exec(path); return m?.[1] && m[1] !== FIRST && nameOf(m[1]) ? [m[1], m[2]] : [FIRST, path.slice(5)]; };
/** One reader's own store. */
export const storeOf = (env, id) => env.STORE.get(env.STORE.idFromName(id === FIRST ? "main" : id));

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    // ChatGPT's way in. It never looks at the cookie: a token, or a code the owner typed, decides.
    if (u.pathname.startsWith("/.well-known/")) return metadata(u.origin, u.pathname);
    const tools = u.pathname === "/mcp" || u.pathname === "/claude"; if (tools || u.pathname.startsWith("/api/oauth/")) {
      if (tools && req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
      const parts = []; let size = 0; if (req.body) for await (const c of req.body) { if ((size += c.byteLength) > 1e5) return bad("Too large.", 413); parts.push(c); } // counted, since content-length can be left out
      return storeOf(env, FIRST).fetch(new Request(req.url, { method: req.method, headers: req.headers, redirect: "manual", ...(parts.length && { body: new Blob(parts) }) }));
    }
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (req.method === "POST") {
      if (req.headers.get("origin") !== u.origin || !(req.headers.get("content-type") || "").startsWith("application/json")) return bad("Not allowed.", 403);
      if (+req.headers.get("content-length") > 2e6) return bad("Too large.", 413);
    } else if (req.method !== "GET") return bad("Not allowed.", 405);
    return storeOf(env, split(u.pathname)[0]).fetch(req);
  },
};

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    for (const t of ["kv(k TEXT PRIMARY KEY, v TEXT, t INTEGER, rev INTEGER)", "creds(id TEXT PRIMARY KEY, key TEXT, counter INTEGER, transports TEXT)", "sessions(h TEXT PRIMARY KEY, until INTEGER)", "pairs(id TEXT PRIMARY KEY, code TEXT, until INTEGER, ok INTEGER)", "challenges(c TEXT PRIMARY KEY, until INTEGER)", "reports(id TEXT PRIMARY KEY, kind TEXT, text TEXT, context TEXT, at INTEGER, status TEXT, reply TEXT)", "quizzes(id TEXT PRIMARY KEY, body TEXT, at INTEGER)", "clips(id TEXT PRIMARY KEY, about TEXT, pcm BLOB, at INTEGER)"]) this.sql.exec("CREATE TABLE IF NOT EXISTS " + t);
    this.access = new Access(this.sql); const over = (by) => (id, name, args) => storeOf(env, id).tool(by, name, args);
    this.tutor = new Tutor(this.sql, env.ASSETS, over("chatgpt")); this.claude = new Access(this.sql, DOORS.claude); this.keeper = new Keeper(this.sql, env.ASSETS, over("claude"));
  }
  /* Called by the other reader's store, never from outside: ChatGPT and Claude arrive at the first one, and run their tools where that reader's data is. */
  tool(by, name, args) { return (by === "claude" ? this.keeper : this.tutor).call(name, args); }
  /** The one ChatGPT both share. what: state, code or disconnect. */
  chatgpt(what) { return ["state", "code", "disconnect"].includes(what) ? this.access[what]() : null; }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  /** Each reader has a cookie of their own, so both can be signed in on one phone. */
  cookie = (who) => "__Host-q" + (who === FIRST ? "" : "-" + who);
  async signedIn(req, who) {
    const c = new RegExp(`(?:^|;\\s*)${this.cookie(who)}=([0-9a-f]{64})`).exec(req.headers.get("cookie") || ""); if (!c) return false;
    return this.all("SELECT 1 x FROM sessions WHERE h=? AND until>?", await sha(c[1]), Date.now()).length > 0;
  }
  async session(who) {
    const t = token(); this.sql.exec("INSERT INTO sessions VALUES(?,?)", await sha(t), Date.now() + YEAR);
    return { "set-cookie": `${this.cookie(who)}=${t}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${YEAR / 1000}` };
  }
  challenge(c) { this.sql.exec("DELETE FROM challenges WHERE until<?", Date.now()); if (this.all("SELECT count(*) n FROM challenges")[0].n > 200) throw Error("busy"); this.sql.exec("INSERT INTO challenges VALUES(?,?)", c, Date.now() + 3e5); }
  spend = (c) => { const ok = this.all("SELECT 1 x FROM challenges WHERE c=? AND until>?", c, Date.now()).length > 0; this.sql.exec("DELETE FROM challenges WHERE c=?", c); return ok; };
  async fetch(req) {
    const u = new URL(req.url), [who, path] = split(u.pathname), rp = { expectedOrigin: u.origin, expectedRPID: u.hostname, expectedChallenge: this.spend };
    if (u.pathname === "/mcp") return (await this.access.allowed(req)) ? this.tutor.fetch(req) : refuse(u.origin);
    if (u.pathname === "/claude") return (await this.claude.allowed(req)) ? this.keeper.fetch(req) : refuse(u.origin, DOORS.claude);
    if (who !== FIRST && path.startsWith("oauth/")) return bad("No such thing.", 404); // ChatGPT and Claude sign in at one place for everyone
    if (path.startsWith("oauth/claude/")) return this.claude.fetch(req, path.slice(13), u.origin);
    if (path.startsWith("oauth/")) return this.access.fetch(req, path.slice(6), u.origin);
    try {
      const gpt = (what) => (who === FIRST ? this : storeOf(this.env, FIRST)).chatgpt(what), body = req.method === "POST" ? await req.json() : null, me = await this.signedIn(req, who), creds = this.all("SELECT * FROM creds"), is = (m, p) => req.method === m && path === p;
      if (is("GET", "me")) return json({ signedIn: me, claimed: creds.length > 0, chatgpt: me && (await gpt("state")).on });

      if (path.startsWith("passkey/register") && creds.length && !me) return bad(`${nameOf(who)}'s backup already has a Face ID.`, 403);
      if (is("POST", "passkey/register/options")) {
        const o = await generateRegistrationOptions({ rpName: "Quran", rpID: u.hostname, userName: nameOf(who), userDisplayName: `Quran, ${nameOf(who)}`, attestationType: "none", excludeCredentials: creds.map((c) => ({ id: c.id, transports: JSON.parse(c.transports) })), authenticatorSelection: { residentKey: "required", userVerification: "required" } });
        this.challenge(o.challenge); return json(o);
      }
      if (is("POST", "passkey/register/verify")) {
        const v = await verifyRegistrationResponse({ response: body.response, ...rp, requireUserVerification: true }); if (!v.verified) return bad("Face ID didn't check out. Try again.");
        if (!me && this.all("SELECT 1 x FROM creds").length) return bad(`${nameOf(who)}'s backup already has a Face ID.`, 403);
        const c = v.registrationInfo.credential; this.sql.exec("INSERT INTO creds VALUES(?,?,?,?)", c.id, b64.to(c.publicKey), c.counter, JSON.stringify(c.transports || []));
        return json({ ok: true }, 200, await this.session(who));
      }
      if (is("POST", "passkey/login/options")) { const o = await generateAuthenticationOptions({ rpID: u.hostname, userVerification: "required" }); this.challenge(o.challenge); return json(o); }
      if (is("POST", "passkey/login/verify")) {
        const c = creds.find((x) => x.id === body.response?.id); if (!c) return bad(`That isn't the Face ID that ${nameOf(who)}'s backup knows.`, 403);
        const v = await verifyAuthenticationResponse({ response: body.response, ...rp, requireUserVerification: true, credential: { id: c.id, publicKey: b64.from(c.key), counter: c.counter, transports: JSON.parse(c.transports) } });
        if (!v.verified) return bad("Face ID didn't check out. Try again.", 403);
        this.sql.exec("UPDATE creds SET counter=? WHERE id=?", v.authenticationInfo.newCounter, c.id); return json({ ok: true }, 200, await this.session(who));
      }

      // Another device shows a code; a signed-in device types it in.
      if (is("POST", "pair/new")) {
        this.sql.exec("DELETE FROM pairs WHERE until<?", Date.now()); if (this.all("SELECT count(*) n FROM pairs")[0].n >= 20) return bad("Too many codes. Try again in ten minutes.", 429);
        let code; do code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0"); while (this.all("SELECT 1 x FROM pairs WHERE code=?", code).length);
        const id = token(); this.sql.exec("INSERT INTO pairs VALUES(?,?,?,0)", await sha(id), code, Date.now() + 6e5); return json({ id, code });
      }
      if (is("POST", "pair/poll")) {
        const h = await sha(String(body.id)), p = this.all("SELECT ok FROM pairs WHERE id=? AND until>?", h, Date.now())[0]; if (!p) return bad("That code ran out. Ask for a new one.", 410);
        if (!p.ok) return json({ ok: false }); this.sql.exec("DELETE FROM pairs WHERE id=?", h); return json({ ok: true }, 200, await this.session(who));
      }

      if (!me) return bad("Sign in first.", 401);
      if (is("POST", "pair/approve")) { const p = this.all("SELECT id FROM pairs WHERE code=? AND until>?", String(body.code), Date.now())[0]; if (!p) return bad("That code isn't right, or it ran out."); this.sql.exec("UPDATE pairs SET ok=1 WHERE id=?", p.id); return json({ ok: true }); }
      if (is("GET", "claude")) return json(this.claude.state());
      if (is("POST", "claude/code")) return json(await this.claude.code());
      if (is("POST", "claude/disconnect")) { this.claude.disconnect(); return json({ ok: true }); }
      if (is("GET", "chatgpt")) return json({ ...(await gpt("state")), url: `${u.origin}/mcp` });
      if (is("POST", "chatgpt/code")) return who === FIRST ? json(await gpt("code")) : bad(`${nameOf(FIRST)}'s app connects it, for both of you.`, 403); // a code opens both readers' pages
      if (is("POST", "chatgpt/disconnect")) { await gpt("disconnect"); return json({ ok: true }); }
      if (is("POST", "sync")) {
        let rev = this.all("SELECT coalesce(max(rev),0) r FROM kv")[0].r; const now = Date.now(), mine = new Set();
        if (body.changes?.length) { rev++; for (const [k, v, t] of body.changes) { if (typeof k !== "string" || k.length > 200 || k.startsWith("outbox:")) continue; const at = Math.min(+t || 0, now + 6e4), old = this.all("SELECT t FROM kv WHERE k=?", k)[0]; if (old && old.t >= at) continue; this.sql.exec("INSERT OR REPLACE INTO kv VALUES(?,?,?,?)", k, JSON.stringify(v ?? null), at, rev); mine.add(k); } }
        return json({ rev, changes: this.all("SELECT k,v,t FROM kv WHERE rev>?", +body.rev || 0).filter((r) => !mine.has(r.k)).map((r) => [r.k, JSON.parse(r.v), r.t]) });
      }
      if (is("POST", "reports")) { if (typeof body.text !== "string" || !body.text.trim()) return bad("Write something first."); this.sql.exec("INSERT OR IGNORE INTO reports VALUES(?,?,?,?,?,'new','')", String(body.id).slice(0, 40), String(body.kind).slice(0, 20), body.text.slice(0, 8000), JSON.stringify(body.context || {}).slice(0, 2000), Date.now()); return json({ ok: true }); }
      if (is("POST", "reports/answer")) { this.sql.exec("UPDATE reports SET status=?, reply=? WHERE id=?", String(body.status || "done"), String(body.reply || ""), String(body.id)); return json({ ok: true }); }
      // A mark the reader says is wrong, with the few seconds of their voice around it. Only sent when they tap Send, and only the newest 80 are kept.
      if (is("POST", "clips")) {
        const pcm = typeof body.pcm === "string" && body.pcm.length < 1.2e6 && /^[\w+/]*=*$/.test(body.pcm) ? Uint8Array.from(atob(body.pcm), (c) => c.charCodeAt(0)) : null, about = JSON.stringify(body.about || {});
        if (!pcm?.length || about.length > 4000) return bad("That recording didn't come through."); this.sql.exec("INSERT OR IGNORE INTO clips VALUES(?,?,?,?)", String(body.id).slice(0, 40), about, pcm, Date.now());
        this.sql.exec("DELETE FROM clips WHERE id NOT IN (SELECT id FROM clips ORDER BY at DESC LIMIT 80)"); return json({ ok: true });
      }
      if (is("GET", "clips")) return json({ clips: this.all("SELECT id, about, at, length(pcm) bytes FROM clips ORDER BY at").map((c) => ({ ...c, about: JSON.parse(c.about) })) });
      if (is("GET", "clips/audio")) { const c = this.all("SELECT pcm FROM clips WHERE id=?", u.searchParams.get("id") || "")[0]; return c ? new Response(c.pcm, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } }) : bad("No such recording.", 404); }
      if (is("POST", "clips/remove")) { this.sql.exec("DELETE FROM clips WHERE id=?", String(body.id)); return json({ ok: true }); }
      if (is("POST", "quizzes")) { if (!Array.isArray(body.questions) || !body.questions.length || !body.title || body.questions.some((q) => (q.type ? !["recite", "page", "before", "gaps", "order", "finish", "scramble", "match"].includes(q.type) || !Array.isArray(q.ayah) : !Array.isArray(q.options) || !(q.answer in q.options)))) return bad("A quiz needs a title, and questions with options and an answer."); const id = String(body.id || token().slice(0, 10)); this.sql.exec("INSERT OR REPLACE INTO quizzes VALUES(?,?,?)", id, JSON.stringify({ ...body, id }), Date.now()); return json({ ok: true, id }); }
      if (is("POST", "quizzes/remove")) { this.sql.exec("DELETE FROM quizzes WHERE id=?", String(body.id)); return json({ ok: true }); }
      if (is("GET", "inbox")) return json({ reports: this.all("SELECT * FROM reports ORDER BY at DESC LIMIT 100"), quizzes: this.all("SELECT body FROM quizzes ORDER BY at DESC LIMIT 30").map((q) => JSON.parse(q.body)) });
      if (is("GET", "progress")) return json({ pages: this.all("SELECT k,v,t FROM kv WHERE k LIKE 'grade:%' OR k LIKE 'quiz%' ORDER BY k").map((r) => [r.k, JSON.parse(r.v), r.t]) });
      if (is("POST", "reset")) { // hand the app over: forget the owner and everything they backed up
        if (body.confirm !== "erase") return bad("Not confirmed."); for (const t of ["kv", "creds", "sessions", "pairs", "challenges", "reports", "quizzes", "clips"]) this.sql.exec("DELETE FROM " + t); this.access.disconnect(); this.claude.disconnect();
        return json({ ok: true }, 200, { "set-cookie": `${this.cookie(who)}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0` });
      }
      return bad("No such thing.", 404);
    } catch (e) { console.error(path, e?.stack || e); return bad("That didn't work. Try again."); }
  }
}
