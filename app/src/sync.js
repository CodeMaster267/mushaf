// Backup to Numair's own Cloudflare. Works without it: everything is on the phone first, and is sent when there is a connection.
import { startRegistration, startAuthentication } from "@simplewebauthn/browser";
import { changedSince, merge, get, set, keys } from "./state.js";
import { mine, api } from "./who.js";
export const account = { ready: false, signedIn: false, claimed: true, reachable: true, chatgpt: false };
export const changed = new Set(); // called when the list of quizzes is new
export let quizzes = JSON.parse(localStorage.getItem(mine("quran.quizzes")) || "[]"), replies = JSON.parse(localStorage.getItem(mine("quran.replies")) || "[]");
const at = (k) => +localStorage.getItem(mine(k)) || 0;
async function call(path, body) {
  const r = await fetch(api(path), body === undefined ? { headers: { accept: "application/json" } } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!(r.headers.get("content-type") || "").includes("json")) throw Error("The backup service isn't reachable.");
  const j = await r.json(); if (!r.ok) throw Object.assign(Error(j.error || "That didn't work."), { status: r.status });
  return j;
}
export async function check() {
  try { Object.assign(account, await call("me"), { ready: true, reachable: true }); } catch { account.reachable = false; }
  if (account.signedIn) await sync();
  return account;
}
export async function enable() {
  const fresh = !account.claimed;
  const o = await call(`passkey/${fresh ? "register" : "login"}/options`, {});
  const response = fresh ? await startRegistration({ optionsJSON: o }) : await startAuthentication({ optionsJSON: o });
  await call(`passkey/${fresh ? "register" : "login"}/verify`, { response });
  account.signedIn = account.claimed = true; await sync();
}
export const pairNew = () => call("pair/new", {});
export const pairPoll = (id) => call("pair/poll", { id });
export const pairApprove = (code) => call("pair/approve", { code });
export const sendClip = (about, pcm) => { const b = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return call("clips", { id: crypto.randomUUID(), about, pcm: btoa(s) }); };
export const claude = () => call("claude");
export const claudeCode = () => call("claude/code", {});
export const claudeOff = () => call("claude/disconnect", {});
export const chatgpt = () => call("chatgpt");
export const chatgptCode = () => call("chatgpt/code", {});
export const chatgptOff = () => call("chatgpt/disconnect", {}).then(() => (account.chatgpt = false));
export async function reset() {
  await call("reset", { confirm: "erase" }); Object.assign(account, { signedIn: false, claimed: false, chatgpt: false });
  for (const k of ["rev", "sent", "quizzes", "replies"]) localStorage.removeItem(mine("quran." + k)); quizzes = []; replies = [];
}
let busy, again;
export async function sync() {
  if (!account.signedIn) return;
  if (busy) { again = true; return busy; }
  return (busy = (async () => {
    try {
      const sent = Date.now(), r = await call("sync", { rev: at("quran.rev"), changes: changedSince(at("quran.sent")) });
      merge(r.changes); localStorage.setItem(mine("quran.rev"), r.rev); localStorage.setItem(mine("quran.sent"), sent - 1);
      for (const k of keys("outbox:")) { await call("reports", { id: k.slice(7), ...get(k) }); set(k, null); }
      const q = await call("inbox"), fresh = JSON.stringify(q.quizzes) !== JSON.stringify(quizzes); quizzes = q.quizzes; replies = q.reports; if (fresh) changed.forEach((f) => f());
      localStorage.setItem(mine("quran.quizzes"), JSON.stringify(quizzes)); localStorage.setItem(mine("quran.replies"), JSON.stringify(replies));
    } catch (e) { if (e.status === 401) account.signedIn = false; }
    finally { busy = null; if (again) { again = false; setTimeout(sync, 500); } }
  })());
}
let timer; export const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 4000); };
document.addEventListener("visibilitychange", () => (document.hidden ? sync() : check()));
addEventListener("online", check);
