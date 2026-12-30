// Translations: downloaded once, kept on the phone, readable offline.
import { gid } from "./book.js";
import { get } from "./state.js";
const open = new Promise((ok, no) => { const r = indexedDB.open("quran", 1); r.onupgradeneeded = () => r.result.createObjectStore("tr"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
open.catch(() => {});
const store = async (mode, f) => { const db = await open; return new Promise((ok, no) => { const r = f(db.transaction("tr", mode).objectStore("tr")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const mem = new Map(), going = new Map();
export const TOP = [{ id: "203", name: "Muhsin Khan", by: "Al-Hilali and Muhsin Khan", lang: "english" }, { id: "clear", name: "The Clear Quran", by: "Dr. Mustafa Khattab", lang: "english" }, { id: "20", name: "Saheeh International", by: "Saheeh International", lang: "english" }];
const clean = (s) => { const d = new DOMParser().parseFromString(s.replace(/<sup[^>]*>.*?<\/sup>/gs, ""), "text/html"); return d.body.textContent.trim(); };
async function download(id) {
  const url = id === "clear" ? "https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/eng-mustafakhattaba.min.json" : `https://api.quran.com/api/v4/quran/translations/${id}`;
  const r = await fetch(url); if (!r.ok) throw Error(r.status);
  const j = await r.json(), rows = (j.quran || j.translations).map((x) => clean(x.text));
  if (rows.length !== 6236) throw Error("incomplete");
  await store("readwrite", (s) => s.put(rows, id)).catch(() => {});
  return rows;
}
export function load(id) {
  if (mem.has(id)) return Promise.resolve(mem.get(id));
  if (!going.has(id)) going.set(id, store("readonly", (s) => s.get(id)).catch(() => null).then((x) => x || download(id)).then((x) => { mem.set(id, x); return x; }).finally(() => going.delete(id)));
  return going.get(id);
}
export const text = async (id, s, a) => (await load(id))[gid(s, a) - 1];
export const chosen = () => get("set:trs");
export const fetchChosen = () => Promise.allSettled(chosen().map(load));
export async function saved() { try { return new Set((await store("readonly", (s) => s.getAllKeys())).map(String)); } catch { return new Set(); } }
export async function list() {
  let rest = await store("readonly", (s) => s.get("list")).catch(() => null);
  if (!rest) {
    const j = await (await fetch("https://api.quran.com/api/v4/resources/translations")).json();
    rest = j.translations.map((t) => ({ id: String(t.id), name: t.name, by: t.author_name || "", lang: t.language_name }));
    store("readwrite", (s) => s.put(rest, "list")).catch(() => {});
  }
  const top = new Set(TOP.map((t) => t.id));
  return [...TOP, ...rest.filter((t) => !top.has(t.id)).sort((a, b) => (b.lang === "english") - (a.lang === "english") || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name))];
}
