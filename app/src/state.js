// Everything the reader changes lives here as key -> [value, time]. Newest time wins when two devices meet.
const KEY = "quran.v1";
let d = {};
try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const subs = new Set();
let timer;
const save = () => { clearTimeout(timer); timer = setTimeout(flush, 150); };
export const flush = () => { clearTimeout(timer); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => document.hidden && flush());

export const DEFAULTS = {
  "set:layout": "indopak", "set:tajweed": true, "set:alike": true, "set:hide": 0, "set:starts": 0, "set:look": "auto",
  "set:reciter": "q10", "set:speed": 1, "set:times": 1, "set:gap": 0, "set:trs": ["203", "clear", "20"], "set:scope": "known", "set:recite": "all", "set:buzz": true,
};
export const get = (k) => (k in d ? d[k][0] : DEFAULTS[k]) ?? null;
export function set(k, v) {
  d[k] = [v, Date.now()];
  save();
  subs.forEach((f) => f(k, v));
}
export const keys = (prefix) => Object.keys(d).filter((k) => k.startsWith(prefix) && d[k][0] != null);
export const onChange = (f) => subs.add(f);
export const changedSince = (t) => Object.entries(d).filter(([, v]) => v[1] > t).map(([k, v]) => [k, v[0], v[1]]);
export function merge(rows) {
  let n = 0;
  for (const [k, v, t] of rows) if (!d[k] || d[k][1] < t) { d[k] = [v, t]; n++; subs.forEach((f) => f(k, v, true)); }
  if (n) save();
  return n;
}
// Page grades. Madani and Uthmani share page numbers, IndoPak has its own.
export const family = (layout = get("set:layout")) => (layout === "indopak" ? "indopak" : "madina");
export const gradeKey = (p) => `grade:${family()}:${p}`;
export const grade = (p) => get(gradeKey(p))?.g ?? null;
export const setGrade = (p, g) => set(gradeKey(p), g ? { g, at: Date.now() } : null);
export const knownPages = () => keys(`grade:${family()}:`).map((k) => +k.split(":")[2]).sort((a, b) => a - b);
