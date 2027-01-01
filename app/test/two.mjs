// Two readers, one server: neither can see, change or sign in as the other. Calls only, no screens. Needs a fresh `wrangler dev --port 8790`.
import { chromium } from "./shot.mjs";
const U = "http://localhost:8790/", b = await chromium.launch(); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, v ? "" : JSON.stringify(x)); };
const phone = async () => { const c = await b.newContext(), p = await c.newPage(); await p.goto(U + "manifest.webmanifest"); const d = await c.newCDPSession(p); await d.send("WebAuthn.enable"); await d.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }); return p; };
const call = (p, path, d) => p.evaluate(async ([path, d]) => { const r = await fetch("/api/" + path, d ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) } : {}); return [r.status, await r.json()]; }, [path, d]);
/** Face ID, the way the app asks for it. */
const face = (p, who, how) => p.evaluate(async ([who, how]) => {
  const to = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), from = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), post = async (x, d) => { const r = await fetch("/api/" + who + "passkey/" + x, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) }); return [r.status, await r.json()]; };
  const [st, o] = await post(how + "/options", {}); if (st !== 200) return [st, o]; o.challenge = to(o.challenge); if (o.user) o.user.id = to(o.user.id); for (const k of ["excludeCredentials", "allowCredentials"]) o[k] = (o[k] || []).map((c) => ({ ...c, id: to(c.id) }));
  const c = await navigator.credentials[how === "register" ? "create" : "get"]({ publicKey: o }), r = c.response, out = { id: c.id, rawId: from(c.rawId), type: c.type, clientExtensionResults: {}, response: how === "register" ? { clientDataJSON: from(r.clientDataJSON), attestationObject: from(r.attestationObject), transports: r.getTransports() } : { clientDataJSON: from(r.clientDataJSON), authenticatorData: from(r.authenticatorData), signature: from(r.signature), userHandle: from(r.userHandle) } };
  return [...(await post(how + "/verify", { response: out })), o.user?.name];
}, [who, how]);
const M = await phone(), S = await phone();
let r = await face(M, "", "register"); ok("Muhammad turns on backup, on the address phones already use", r[0] === 200 && r[2] === "Muhammad", r);
await call(M, "sync", { rev: 0, changes: [["grade:madina:3", { g: 2 }, 1000], ["bm:2:255", 1, 1000]] });
r = await call(S, "samina/me"); ok("Samina's backup is still free", r[1].claimed === false && r[1].signedIn === false, r); r = await call(S, "me"); ok("Muhammad's isn't", r[1].claimed === true && r[1].signedIn === false, r);
r = await face(S, "", "register"); ok("Samina can't take over Muhammad's", r[0] === 403, r);
r = await face(S, "samina/", "register"); ok("Samina turns on their own", r[0] === 200 && r[2] === "Samina", r);
r = await call(S, "samina/sync", { rev: 0, changes: [["grade:madina:3", { g: 3 }, 500]] }); ok("it starts empty", r[0] === 200 && r[1].changes.length === 0, r);
r = await call(M, "sync", { rev: 0 }); ok("Muhammad's marks are as they were", JSON.stringify(r[1].changes.map((c) => c.slice(0, 2)).sort()) === '[["bm:2:255",1],["grade:madina:3",{"g":2}]]', r);
for (const [p, n, x] of [[S, "Samina", ""], [M, "Muhammad", "samina/"]]) { const l = []; for (const c of ["inbox", "progress", "clips", "chatgpt"]) l.push((await call(p, x + c))[0]); for (const c of ["sync", "reports", "quizzes", "pair/approve", "reset"]) l.push((await call(p, x + c, { confirm: "erase", text: "x" }))[0]); ok(`${n}'s sign-in opens nothing of the other's`, l.every((c) => c === 401), l); }
await call(S, "samina/reports", { id: "r1", kind: "bug", text: "From Samina" }); await call(M, "reports", { id: "r2", kind: "bug", text: "From Muhammad" });
r = [(await call(S, "samina/inbox"))[1].reports.map((x) => x.text), (await call(M, "inbox"))[1].reports.map((x) => x.text)]; ok("each sees only their own reports", JSON.stringify(r) === '[["From Samina"],["From Muhammad"]]', r);
const P = await phone(), code = (await call(P, "samina/pair/new", {}))[1]; r = await call(M, "pair/approve", { code: code.code }); ok("Muhammad can't let a device into Samina's", r[0] === 400, r); r = await call(P, "samina/pair/poll", { id: code.id }); ok("so it stays out", r[1].ok === false, r); await call(S, "samina/pair/approve", { code: code.code }); r = await call(P, "samina/pair/poll", { id: code.id }); ok("Samina can", r[1].ok === true, r);
r = [(await call(P, "samina/me"))[1].signedIn, (await call(P, "me"))[1].signedIn]; ok("and it's let into Samina's only", r[0] && !r[1], r);
r = await face(M, "samina/", "login"); ok("Muhammad's Face ID doesn't open Samina's", r[0] === 403, r);
// one phone for both
r = await face(M, "samina/", "register"); ok("not even on a phone that's signed in to Muhammad's", r[0] === 403, r); const two = (await call(M, "samina/pair/new", {}))[1]; await call(S, "samina/pair/approve", { code: two.code }); await call(M, "samina/pair/poll", { id: two.id }); r = [(await call(M, "me"))[1].signedIn, (await call(M, "samina/me"))[1].signedIn]; ok("one phone can be signed in to both", r[0] && r[1], r);
r = [(await call(M, "sync", { rev: 0 }))[1].changes.find((c) => c[0] === "grade:madina:3")[1].g, (await call(M, "samina/sync", { rev: 0 }))[1].changes.find((c) => c[0] === "grade:madina:3")[1].g]; ok("and keeps them apart", r[0] === 2 && r[1] === 3, r);
for (const x of ["samina/oauth/register", "samina/oauth/claude/authorize"]) { r = await call(M, x, { redirect_uris: [] }); ok(`nothing at ${x}`, r[0] === 404, r); } r = await call(M, "someone/me"); ok("no such reader", r[1].signedIn === undefined, r);
r = await call(S, "samina/reset", { confirm: "erase" }); ok("Samina erases their own", r[0] === 200, r); r = [(await call(M, "samina/me"))[1].claimed, (await call(M, "me"))[1].signedIn, (await call(M, "sync", { rev: 0 }))[1].changes.length]; ok("Muhammad's is untouched by that", !r[0] && r[1] && r[2] === 2, r);
console.log(bad ? `${bad} FAILED` : "all passed"); await b.close();
