import * as B from "../../app/src/book.js";
import { el, icon, btn, sheet, closeSheet } from "../../app/src/ui.js";
import { Scene, Gaps, calm, redrawAll } from "./scene.js";
import { CHAPTERS } from "./chapters.js";
import { openPractice, done } from "./practice.js";

const $ = (id) => document.getElementById(id), guide = $("guide");
export const PALM = `<svg viewBox="0 0 44 26" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M2 13C10-3 26-1 42 13 26 27 10 29 2 13zM11 13c5 8 13 8 20 0-7-8-15-8-20 0z"/></svg>`;

/* ---------- light and dark follow the phone, until the reader picks one here ---------- */
const dark = matchMedia("(prefers-color-scheme: dark)");
export function theme(t) { document.documentElement.dataset.theme = t; document.querySelector("meta[name=theme-color]").content = B.THEMES[t].bg; redrawAll(); dispatchEvent(new Event("theme")); }
let picked = false;
dark.addEventListener("change", () => picked || theme(dark.matches ? "night" : "day"));
addEventListener("pick-theme", (e) => {
  const { look, x, y } = e.detail, t = look === "auto" ? (dark.matches ? "night" : "day") : look; picked = look !== "auto";
  if (t === B.theme()) return;
  if (!document.startViewTransition || calm.matches) return theme(t);
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => theme(t)).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 620, easing: "cubic-bezier(.3,.7,.2,1)", pseudoElement: "::view-transition-new(root)" })).catch(() => {});
});

/* ---------- opening ---------- */
async function hero() {
  const range = $("hero-range"), pct = $("hero-pct"), note = $("hero-note");
  const s = await new Scene($("hero-page"), { span: [67, 0, 99], pitch: 1.96 }).ready, gaps = new Gaps(s);
  gaps.tell = (n, t) => { note.textContent = n ? `${n} of ${t} words hidden` : `${t} words, all showing`; };
  const put = (v) => { gaps.pct = v; pct.textContent = v + "%"; range.value = v; range.style.setProperty("--p", v + "%"); gaps.apply(); };
  let mine = false; const take = () => { mine = true; };
  range.addEventListener("pointerdown", take); range.addEventListener("input", () => { take(); put(+range.value); });
  s.touch({ tap: (w) => { take(); gaps.tap(w); } }); put(0);
  const sweep = () => { const t0 = performance.now(), f = (t) => { if (mine) return; const x = Math.min(1, (t - t0) / 1700), e = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; put(Math.round(e * 45)); if (x < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
  if (calm.matches) put(45); else s.onWritten = () => setTimeout(sweep, 350);
}

/* ---------- chapters ---------- */
const sections = [], begun = new Map();
const begin = (c, box) => { if (!begun.has(c.id)) begun.set(c.id, Promise.resolve(c.demo(box)).catch(() => {})); return begun.get(c.id); };
async function jump(id) { // everything above has to reach its real height first, or the page would land in the wrong place
  const above = sections.slice(0, sections.findIndex(([, c]) => c.id === id) + 1).map(([s, c]) => begin(c, s.querySelector(".demo")));
  await Promise.race([Promise.all(above), new Promise((r) => setTimeout(r, 2500))]); $(id).scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
}
const link = (c, i, close) => el("button", { type: "button", class: "row", "data-ch": c.id, onclick: () => { if (close) closeSheet(); jump(c.id); } }, el("span", { class: "no" }, i + 1), el("span", { class: "grow" }, c.title, el("small", {}, c.short)), el("span", { class: "tick" }, icon("check")));
function ticks() { document.querySelectorAll("[data-ch]").forEach((r) => { const ok = done().includes(r.dataset.ch); r.classList.toggle("did", ok); r.querySelector(".tick").setAttribute("aria-label", ok ? "Practised" : ""); }); }
function contents() { sheet("Contents", [el("div", { class: "list" }, CHAPTERS.map((c, i) => link(c, i, true)))], { tall: true }); ticks(); }
function build() {
  guide.append(el("section", { class: "toc" }, el("h2", {}, `${CHAPTERS.length} things to learn`), el("p", {}, "Each part has something to try right here. Then you can practise it in a copy of the app. Nothing you do on this page changes your own app."), el("div", { class: "list" }, CHAPTERS.map((c, i) => link(c, i)))));
  CHAPTERS.forEach((c, i) => {
    const box = el("div", { class: "demo" });
    const s = el("section", { class: "chapter", id: c.id, "aria-label": c.title }, el("h2", { class: "banner" }, el("span", { html: PALM }), c.title, el("span", { html: PALM })), el("p", { class: "lead" }, c.lead), box,
      c.also && el("ul", { class: "also" }, c.also.map((t) => el("li", {}, t))),
      c.steps && btn("Practise in the app", () => openPractice(c, ticks), "b main go"));
    guide.append(s); sections.push([s, c, i]);
    const start = new IntersectionObserver((e) => { if (e[0].isIntersecting) { start.disconnect(); begin(c, box); } }, { rootMargin: "900px 0px" }); start.observe(s);
  });
  guide.append(el("section", { class: "end" }, el("h2", {}, "Now do it for real"), el("p", {}, "Open Quran from your Home Screen and hide a few words on the page you're learning."), el("div", { class: "pair" }, btn("Play in the practice copy", () => openPractice({ id: "free", title: "Practice copy" }, ticks), "b"), btn("Back to the top", () => scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" }), "b"))));
  $("chapters").onclick = contents; ticks();
}
function follow() {
  const where = document.querySelector(".frame .where"), what = document.querySelector(".frame .what"); let last;
  const f = () => { const y = innerHeight * 0.4, at = sections.findLast(([s]) => s.getBoundingClientRect().top < y); if (at === last) return; last = at; where.textContent = at ? `${at[2] + 1} of ${sections.length}` : "Guide"; what.textContent = at ? at[1].title : "Quran"; };
  addEventListener("scroll", () => requestAnimationFrame(f), { passive: true }); last = 0; f();
}
async function start() {
  try { await Promise.all([B.loadIndex(), document.fonts.load("500 13px Spectral")]); }
  catch { $("hero-page").append(el("p", { class: "lost" }, "The page didn't load. Check your connection, then "), btn("try again", () => location.reload(), "b")); return; }
  build(); follow(); hero();
}
start();
