// Everything the reader changes lives here as key -> [value, time]. Newest time wins when two devices meet.
import { mine } from "./who.js";
const KEY = mine("quran.v1");
let d = {};
try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const subs = new Set();
let timer;
const save = () => { clearTimeout(timer); timer = setTimeout(flush, 150); };
export const flush = () => { clearTimeout(timer); try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => document.hidden && flush());

export const DEFAULTS = {
  "set:layout": "indopak", "set:tajweed": true, "set:alike": true, "set:hide": 0, "set:starts": 0, "set:ends": 0, "set:look": "auto",
  "set:reciter": "q10", "set:speed": 1, "set:times": 1, "set:gap": 0, "set:trs": ["203", "clear", "20"], "set:scope": "known", "set:recite": "all", "set:beep": true,
  "set:view": "page", "set:size": 1, "set:asize": 1, "set:gloss": false, "set:showtr": true,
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
// Page grades. The three mushafs share page numbers, so they share these.
export const gradeKey = (p) => `grade:madina:${p}`;
export const grade = (p) => get(gradeKey(p))?.g ?? null;
export const setGrade = (p, g) => set(gradeKey(p), g ? { g, at: Date.now() } : null);
export const knownPages = () => keys("grade:madina:").map((k) => +k.split(":")[2]).sort((a, b) => a - b);
/** IndoPak had 610 pages of its own until its pages were matched to the Madani mushaf. Moves the marks made on those, also when they arrive late from another device. */
export function carryOver({ main, best }) {
  const was = keys("grade:indopak:"); if (!was.length) return;
  const old = Object.fromEntries(was.map((k) => [k.split(":")[2], get(k)])), put = (q, v) => { const now = get(gradeKey(q)); if (!now || (now.at || 0) < (v.at || 0)) set(gradeKey(q), v); };
  main.forEach((p, i) => old[p] && put(i + 1, old[p]));
  for (const p in old) if (!main.includes(+p) && best[p - 1] && !get(gradeKey(best[p - 1]))) set(gradeKey(best[p - 1]), old[p]);
  set("old:indopak", { ...get("old:indopak"), ...old }); // the marks as they were, in case they're ever needed
  for (const k of was) set(k, null);
}
