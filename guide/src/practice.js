// The practice copy: the real app on sample data, with one instruction at a time above it.
import { el, icon } from "../../app/src/ui.js";
import * as B from "../../app/src/book.js";
import { stop } from "../../app/src/audio.js";
import { gradeKey } from "../../app/src/state.js";
import { READERS } from "../../app/src/readers.js";
const KEY = "guide.done";
export const done = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const DAY = 864e5;
function sample() { // a made-up reader: most of juz 1, some of it shaky
  const now = Date.now(), d = { last: { s: 2, a: 6, n: B.pageOf(2, 6), layout: "indopak", v: 2 }, "set:look": document.documentElement.dataset.theme, "set:scope": "known", "gpt:sees": true, quizpast: [["Mixed test", 8, 10, 2], ["Endings that get mixed up", 2, 3, 5], ["Mixed test", 6, 10, 9]].map(([t, ok, of, ago]) => ({ t, score: [ok, of], at: now - ago * DAY })) };
  [[1, 3], [2, 3], [4, 2], [5, 3], [6, 1], [7, 2], [8, 3], [9, 3], [10, 2]].forEach(([n, g], i) => (d[gradeKey(n)] = { g, at: now - (i + 1) * DAY }));
  const other = { last: { s: 67, a: 1, n: B.pageOf(67, 1), layout: "indopak", v: 2 }, "set:look": d["set:look"], "set:scope": "known", "gpt:sees": true }; // the second reader is on juz 29
  [3, 2, 3, 1, 2].forEach((g, i) => (other[gradeKey(B.pageOf(67, 1) + i)] = { g, at: now - (i + 2) * DAY }));
  const put = (key, o) => localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v, now]]))));
  try { put("practice.v1", d); put(`practice.${READERS[1].id}.v1`, other); localStorage.removeItem("practice.who"); } catch {}
}
export function openPractice(c, changed) {
  stop(); sample();
  const steps = c.steps || [], say = el("p", { class: "say", role: "status" }, steps.length ? "Opening the practice copy" : "This is the whole app on sample data. Try anything."), dots = el("div", { class: "dots", "aria-hidden": "true" }, steps.map(() => el("i", {}, icon("check"))));
  const next = el("button", { type: "button", class: "skip", onclick: () => go(at + 1) }, "Skip"), frame = el("iframe", { src: "practice.html", title: "Practice copy of the app", allow: "autoplay; clipboard-write" });
  const stage = el("div", { class: "device" }, frame), box = el("div", { class: "practice", role: "dialog", "aria-label": c.title }, el("header", {}, el("div", { class: "top" }, el("b", {}, c.title), el("button", { type: "button", class: "ib", "aria-label": "Close practice", onclick: close }, icon("close"))), el("div", { class: "now" }, say, steps.length && next), steps.length && dots), stage);
  const y = scrollY; document.body.append(box); document.documentElement.classList.add("locked"); box.offsetHeight; box.classList.add("in"); next.hidden = true;
  const size = () => { // keep the app's own proportions, and shrink it when Safari's bars take the room
    const W = stage.clientWidth, H = stage.clientHeight, w = Math.min(W, 440), h = Math.max(H, w * 1.8), k = H / h;
    frame.style.cssText = `width:${w}px;height:${h}px;transform:translateX(-50%) scale(${k})`; stage.classList.toggle("small", k < 1 || W > 440);
  };
  const ro = new ResizeObserver(size); ro.observe(stage); size();
  const esc = (e) => e.key === "Escape" && close(); addEventListener("keydown", esc);
  let at = -1, was, timer, over = false, t;
  function close() { if (over) return; over = true; clearInterval(timer); ro.disconnect(); removeEventListener("keydown", esc); box.classList.remove("in"); document.documentElement.classList.remove("locked"); scrollTo(0, y); setTimeout(() => box.remove(), 260); }
  function tools() {
    const w = frame.contentWindow, a = w?.__t; if (!a?.app?.page) return null;
    const count = (p) => { let n = 0; for (const [k, v] of Object.entries(JSON.parse(w.localStorage.getItem("practice.v1") || "{}"))) if (k.startsWith(p) && v[0] != null) n += p === "quiz:" ? v[0].ok + v[0].miss : 1; return n; };
    let sent = false; w.document.addEventListener("click", (e) => { if (e.target.closest?.("button")?.textContent === "Send" && w.document.querySelector(".sheet.in textarea")?.value.trim()) sent = true; }, true);
    return { ...a, raw: a, who: w.localStorage.getItem("practice.who") || READERS[0].id, get Q() { return a.Q; }, app: a.app, doc: w.document, marks: () => count("bm:"), answers: () => count("quiz:"), grade: () => a.get(gradeKey(a.pager.n))?.g ?? null, sent: () => sent, quizNames: () => ["Juz 1, mostly endings", "Al-Mulk, what comes next", "What you missed this week", "Endings that get mixed up"] };
  }
  function finish() { if (!done().includes(c.id)) try { localStorage.setItem(KEY, JSON.stringify([...done(), c.id])); } catch {} changed?.(); }
  function go(i) {
    at = i; [...dots.children].forEach((d, k) => { d.classList.toggle("ok", k < i); d.classList.toggle("on", k === i); });
    if (i >= steps.length) { say.textContent = "That's it. Keep playing, or close this to go on."; next.hidden = true; finish(); return; }
    was = undefined; say.textContent = steps[i].say; next.hidden = false; if (steps[i].from) was = steps[i].from(t);
    say.animate?.({ opacity: [0, 1] }, { duration: 200 });
  }
  let hold = 0;
  timer = setInterval(() => {
    if (!steps.length) return;
    if (!t || frame.contentWindow?.__t !== t.raw) { const fresh = tools(); if (!fresh) return; const first = !t; t = fresh; if (first) return go(0); } // changing the reader starts the copy again
    if (at >= steps.length || hold) return;
    let ok = false; try { ok = steps[at].ok(t, was); } catch {}
    if (ok) { hold = 1; dots.children[at].classList.add("ok"); if (at === steps.length - 1) finish(); setTimeout(() => { hold = 0; if (!over) go(at + 1); }, 550); }
  }, 150);
}
