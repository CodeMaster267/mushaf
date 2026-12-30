// Lets one ChatGPT in, and nobody else. The owner makes a one-time code in the app and types it on this service's own page.
// Standard OAuth 2.1 with PKCE. Codes and tokens are only stored hashed, and only ChatGPT's own addresses can receive them.
const DAY = 864e5, SCOPE = "quizzes", TRIES = 8;
export const TABLES = ["ai_links(h TEXT PRIMARY KEY, until INTEGER, tries INTEGER)", "ai_codes(h TEXT PRIMARY KEY, client TEXT, redirect TEXT, challenge TEXT, until INTEGER)", "ai_grants(id TEXT PRIMARY KEY, client TEXT, at INTEGER, used INTEGER)", "ai_tokens(h TEXT PRIMARY KEY, grant_id TEXT, kind TEXT, until INTEGER)"];
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
const sha = async (s) => hex(await digest(s));
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = (d, status = 200, h = {}) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...h } });

const chatgpt = (s) => { try { const u = new URL(s); return u.origin === "https://chatgpt.com" && !u.username && !u.password && !u.hash && (u.pathname === "/connector_platform_oauth_redirect" || /^\/connector\/oauth\/[\w-]+$/.test(u.pathname)); } catch { return false; } };
// A client is either ChatGPT's published identity or a registration, which is just its return addresses written into the id.
const clientOk = (id, redirect) => {
  if (!chatgpt(redirect) || typeof id !== "string" || id.length > 3000) return false;
  if (/^https:\/\/chatgpt\.com\/oauth\/(?:[\w-]+\/)?client\.json$/.test(id)) return true;
  try { return id.startsWith("r.") && JSON.parse(atob(id.slice(2))).includes(redirect); } catch { return false; }
};

export const metadata = (o, path) => {
  if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(path)) return json({ resource: `${o}/mcp`, authorization_servers: [o], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "Quran" });
  if (/^\/\.well-known\/oauth-authorization-server(\/mcp)?$/.test(path)) return json({ issuer: o, authorization_endpoint: `${o}/api/oauth/authorize`, token_endpoint: `${o}/api/oauth/token`, registration_endpoint: `${o}/api/oauth/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"], scopes_supported: [SCOPE], client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true });
  return json({ error: "Not found" }, 404);
};
export const challenge = (o) => `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource", scope="${SCOPE}"`;

const FIELDS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"];
function page(p, msg = "", status = 200) {
  const form = p ? `<p>ChatGPT is asking to connect to your Quran app. It will be able to:</p><ul><li>see which pages you marked, which pages you open, and your test answers, right and wrong</li><li>add quizzes to the app</li><li>mark pages when you ask, if you switch that on in the app</li></ul><p>It can't change or delete anything else.</p>
<form method="post" action="/api/oauth/authorize">${FIELDS.map((f) => (p[f] == null ? "" : `<input type="hidden" name="${f}" value="${esc(p[f])}">`)).join("")}
<label for="c">Code from your iPhone</label><small>In the app: More, Connect ChatGPT.</small>
<input id="c" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="8 digits" autofocus>${msg ? `<p class="bad" role="alert">${esc(msg)}</p>` : ""}
<div><button class="main" name="go" value="yes">Connect</button><button name="go" value="no">Cancel</button></div></form>` : `<p>${esc(msg)}</p>`;
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect ChatGPT to Quran</title><style>
@font-face{font-family:Spectral;font-weight:400;src:url(/f/spectral-400.woff2)}@font-face{font-family:Spectral;font-weight:600;src:url(/f/spectral-600.woff2)}
:root{color-scheme:light dark;--ink:#000;--soft:#5b6070;--main:#1f45a8;--on:#fff;--bad:#c0200f;--page:#fff}@media(prefers-color-scheme:dark){:root{--ink:#fff;--soft:#a2a8b8;--main:#86a8ff;--on:#000;--bad:#ff9a86;--page:#000}}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:18px/1.45 Spectral,Georgia,serif}main{max-width:460px;margin:0 auto;padding:12vh 24px 40px}h1{font-size:30px;line-height:1.2;margin:0 0 18px}ul{padding-left:20px}li{margin:6px 0}
label{display:block;font-weight:600;margin-top:26px}small{display:block;color:var(--soft);font-size:15px}input{font:inherit;color:inherit;font-size:26px;letter-spacing:.1em;width:100%;min-height:58px;padding:0 14px;margin-top:10px;background:none;border:1px solid var(--main);border-radius:0;font-variant-numeric:lining-nums tabular-nums}
form div{display:flex;gap:10px;margin-top:16px}button{flex:1;font:inherit;min-height:52px;color:inherit;background:none;border:1px solid var(--main);cursor:pointer}.main{background:var(--main);color:var(--on);font-weight:600;order:2}:focus-visible{outline:2px solid var(--main);outline-offset:3px}.bad{color:var(--bad)}</style><main><h1>Connect ChatGPT to Quran</h1>${form}</main></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self' https://chatgpt.com; frame-ancestors 'none'; base-uri 'none'" } });
}
const fields = (q) => { const p = {}; for (const f of FIELDS) if (q.has(f)) p[f] = String(q.get(f)).slice(0, 4000); return p; };
const back = (p, o, more) => { const u = new URL(p.redirect_uri); for (const [k, v] of Object.entries({ ...more, ...(p.state != null && { state: p.state }), iss: o })) u.searchParams.set(k, v); return new Response(null, { status: 302, headers: { location: u.href, "cache-control": "no-store", "referrer-policy": "no-referrer" } }); };

export class Access {
  constructor(sql) { this.sql = sql; for (const t of TABLES) sql.exec("CREATE TABLE IF NOT EXISTS " + t); }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  /* For the signed-in owner. */
  async code() {
    const n = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, "0"), until = Date.now() + 6e5;
    this.sql.exec("DELETE FROM ai_links"); this.sql.exec("INSERT INTO ai_links VALUES(?,?,0)", await sha(n), until); return { code: n, until };
  }
  state() { const g = this.one("SELECT at, used FROM ai_grants ORDER BY at DESC"); return g ? { on: true, at: g.at, used: g.used } : { on: false }; }
  disconnect() { for (const t of ["ai_links", "ai_codes", "ai_grants", "ai_tokens"]) this.sql.exec("DELETE FROM " + t); }

  /* For ChatGPT. */
  async fetch(req, path, o) {
    const is = (m, p) => req.method === m && path === p;
    if (is("POST", "register")) {
      const b = await req.json().catch(() => null), r = b?.redirect_uris;
      if (!Array.isArray(r) || !r.length || r.length > 5 || !r.every((x) => typeof x === "string" && x.length < 300 && chatgpt(x))) return json({ error: "invalid_redirect_uri", error_description: "Only ChatGPT can connect to this app." }, 400);
      return json({ client_id: "r." + btoa(JSON.stringify(r)), client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: r, client_name: "ChatGPT", token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPE }, 201);
    }
    if (path === "authorize" && (req.method === "GET" || req.method === "POST")) {
      if (req.method === "POST" && req.headers.get("origin") !== o) return page(null, "Open this page from ChatGPT again.", 403);
      const q = req.method === "GET" ? new URL(req.url).searchParams : new URLSearchParams(await req.text()), p = fields(q);
      if (!clientOk(p.client_id, p.redirect_uri)) return page(null, "Only ChatGPT can connect to this app, and this request didn't come from it.", 400);
      if (p.response_type !== "code") return back(p, o, { error: "unsupported_response_type" });
      if (p.code_challenge_method !== "S256" || !/^[\w-]{43}$/.test(p.code_challenge || "")) return back(p, o, { error: "invalid_request" });
      if (p.resource != null && p.resource !== `${o}/mcp` && p.resource !== o && p.resource !== `${o}/`) return back(p, o, { error: "invalid_target" });
      if (req.method === "GET") return page(p);
      if (q.get("go") === "no") return back(p, o, { error: "access_denied" });
      const typed = String(q.get("code") || "").replace(/\D/g, ""), h = await sha(typed), l = this.one("SELECT * FROM ai_links");
      if (!l || l.until < Date.now() || l.tries >= TRIES) return page(p, "There's no code waiting. Make a new one in the app: More, Connect ChatGPT.", 403);
      if (l.h !== h) { this.sql.exec("UPDATE ai_links SET tries=tries+1"); return page(p, "That code isn't right. Check it and try again.", 403); }
      this.sql.exec("DELETE FROM ai_links"); this.sql.exec("DELETE FROM ai_codes");
      const code = token(); this.sql.exec("INSERT INTO ai_codes VALUES(?,?,?,?,?)", await sha(code), p.client_id, p.redirect_uri, p.code_challenge, Date.now() + 3e5);
      return back(p, o, { code });
    }
    if (is("POST", "token")) {
      const q = new URLSearchParams((await req.text()).slice(0, 10000)), now = Date.now(), no = (error) => json({ error }, 400);
      if (q.get("resource") && ![`${o}/mcp`, o, `${o}/`].includes(q.get("resource"))) return no("invalid_target");
      if (q.get("grant_type") === "authorization_code") {
        const proof = b64url(await digest(q.get("code_verifier") || "")), h = await sha(q.get("code") || "");
        const c = this.one("SELECT * FROM ai_codes WHERE h=?", h); if (!c) return no("invalid_grant");
        this.sql.exec("DELETE FROM ai_codes WHERE h=?", h);
        if (c.until < now || c.client !== q.get("client_id") || c.redirect !== q.get("redirect_uri") || c.challenge !== proof) return no("invalid_grant");
        this.disconnect(); const id = token(); this.sql.exec("INSERT INTO ai_grants VALUES(?,?,?,?)", id, c.client, now, 0); return this.issue(id);
      }
      if (q.get("grant_type") === "refresh_token") {
        const h = await sha(q.get("refresh_token") || ""), t = this.one("SELECT t.*, g.client FROM ai_tokens t JOIN ai_grants g ON g.id=t.grant_id WHERE t.h=? AND t.kind='refresh' AND t.until>?", h, now);
        if (!t || (q.get("client_id") && q.get("client_id") !== t.client)) return no("invalid_grant");
        this.sql.exec("UPDATE ai_tokens SET until=min(until,?) WHERE h=?", now + 6e5, h); // kept ten minutes, in case the answer got lost on the way
        return this.issue(t.grant_id);
      }
      return no("unsupported_grant_type");
    }
    return json({ error: "Not found" }, 404);
  }
  async issue(grant) {
    const access = token(), refresh = token(), [ha, hr] = [await sha(access), await sha(refresh)], now = Date.now();
    this.sql.exec("DELETE FROM ai_tokens WHERE until<?", now); if (!this.one("SELECT 1 x FROM ai_grants WHERE id=?", grant)) return json({ error: "invalid_grant" }, 400);
    this.sql.exec("INSERT INTO ai_tokens VALUES(?,?,'access',?),(?,?,'refresh',?)", ha, grant, now + 36e5, hr, grant, now + 180 * DAY);
    return json({ access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: SCOPE });
  }
  async allowed(req) {
    const m = /^Bearer ([0-9a-f]{64})$/i.exec(req.headers.get("authorization") || ""); if (!m) return false;
    const t = this.one("SELECT grant_id FROM ai_tokens WHERE h=? AND kind='access' AND until>?", await sha(m[1]), Date.now()); if (!t) return false;
    this.sql.exec("UPDATE ai_grants SET used=? WHERE id=?", Date.now(), t.grant_id); return true;
  }
}
