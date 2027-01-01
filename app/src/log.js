// What the reader does, kept so ChatGPT can plan from it: every test answer, and how often each page is opened.
// Each device writes under its own name, so two devices never overwrite each other's counts.
import { get, set, keys } from "./state.js";
let me; const device = () => { if (me) return me; try { me = localStorage.getItem("quran.device"); } catch {} if (!me) { me = Math.random().toString(36).slice(2, 7); try { localStorage.setItem("quran.device", me); } catch {} } return me; };
const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const KEEP = 180, MOST = 400; // days, answers in a day

/** k: kind of question, s and a: the ayah tested, ok. Also, where it applies: q quiz, r run, i question number, again (a second go at missed ones), p the ayah picked by mistake, g the page guessed, w the words marked while reciting it aloud, h how many words they were helped with or uncovered while reciting, n how many ayahs. */
export function answered(e) { if (!e.w?.length) delete e.w; const k = `log:${day()}:${device()}`; set(k, [...(get(k) || []), { t: Date.now(), ...e }].slice(-MOST)); }
/** A page that was stayed on. Going back to it within ten minutes is the same visit. */
export function opened(n) {
  if (get("gpt:sees") === false) return; const k = `seen:${device()}:${n}`, v = get(k), now = Date.now(); if (v && now - v.at < 6e5) return set(k, { ...v, at: now });
  set(k, { n: (v?.n || 0) + 1, at: now, day: day(), since: v?.since || day() });
}
export function tidy() { const old = day(Date.now() - KEEP * 864e5); for (const k of keys("log:")) if (k.slice(4, 14) < old) set(k, null); }
