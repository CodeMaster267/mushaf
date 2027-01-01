// Small building blocks: elements, icons, bottom sheets, toasts.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "html") e.innerHTML = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "value") e.value = v; else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return e;
}
const P = {
  find: "M4 5.5c2.7-1.3 5.4-1.3 8 0 2.6-1.3 5.3-1.3 8 0V19c-2.7-1.2-5.4-1.2-8 .2-2.6-1.4-5.3-1.4-8-.2zM12 5.5v13.7",
  hide: "M3.5 7h7M14 7h6.5M3.5 12h3M10 12h10.5M3.5 17h9.5M16.5 17h4",
  play: "M8 5.2v13.6L19 12z", pause: "M8.5 5.5v13M15.5 5.5v13", next: "M6 6v12l8.5-6zM18 6v12", prev: "M18 6v12l-8.5-6zM6 6v12", part: "M7.5 4.5H4v15h3.5M16.5 4.5H20v15h-3.5M9.8 8.6v6.8l5.4-3.4z",
  test: "M9.2 9.2a2.9 2.9 0 1 1 4.3 2.6c-1 .6-1.5 1.1-1.5 2.3M12 17.3v.1M12 3.2l7.5 4.4v8.8L12 20.8l-7.5-4.4V7.6z",
  more: "M4 7h10M18 7h2M4 12h3M11 12h9M4 17h8M16 17h4M16 5v4M9 10v4M14 15v4",
  tr: "M4 6h9M8.5 4v2M11.5 6c-1 4-3.5 7-7 9M6 9c1.5 3 3.5 5 6 6M12.5 20l4-10 4 10M14 17h5",
  alike: "M9 5l6 7-6 7-6-7zM15 5l6 7-6 7", mark: "M7 4h10v16l-5-4-5 4z", same: "M5 6h9M5 10h9M10 14h9M10 18h9", copy: "M9 9h10v11H9zM5 15V4h10", mic: "M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3",
  recite: "M4 10.5v3M8 7.5v9M12 4.5v15M16 8v8M20 10.5v3",
  view: "M3 18.5L8 5.5l5 13M4.8 14h6.4M15.2 12.6c.6-1 1.5-1.5 2.7-1.5 1.7 0 2.6.9 2.6 2.5v4.9M20.5 14.4c-3.6-.1-5.6.6-5.6 2.3 0 1.2.9 1.9 2.2 1.9 1.700 0 3.1-1 3.400-2.600", gloss: "M4 7.500h6.500M13.500 7.500H20M5 12h4.500M14.500 12H19M6.200 15.500h2M15.700 15.500h2",
  who: "M12 4.3a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M5 19.7c.5-3.7 3.3-5.7 7-5.7s6.5 2 7 5.7",
  close: "M6 6l12 12M18 6L6 18", back: "M14 6l-6 6 6 6", go: "M10 6l6 6-6 6", repeat: "M5 11V9a2.5 2.5 0 0 1 2.5-2.5H18M15.5 4L18 6.5 15.5 9M19 13v2a2.5 2.5 0 0 1-2.5 2.5H6M8.5 20L6 17.5 8.5 15", check: "M5 12.5l4.5 4.5L19 7.5", pages: "M5 4h6v7H5zM13 4h6v7h-6zM5 13h6v7H5zM13 13h6v7h-6z",
};
export const icon = (n, solid) => el("span", { class: "i", "aria-hidden": "true", html: `<svg viewBox="0 0 24 24" fill="${solid ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>` });
export const btn = (label, onclick, cls = "", ico) => el("button", { type: "button", class: cls, onclick }, ico && icon(ico), el("span", {}, label));
export const chips = (list, value, pick) => {
  const row = el("div", { class: "chips", role: "radiogroup" });
  const draw = (v) => row.replaceChildren(...list.map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String(id === v), class: id === v ? "on" : "", onclick: () => { draw(id); pick(id); } }, label)));
  draw(value); return row;
};
export const toggle = (label, on, change, note) => {
  const b = el("button", { type: "button", class: "row", role: "switch", "aria-checked": String(!!on), onclick: () => { on = !on; b.setAttribute("aria-checked", String(on)); change(on); } }, el("span", { class: "grow" }, label, note && el("small", {}, note)), el("i", { class: "sw" }));
  return b;
};
const root = () => document.getElementById("layer");
let open = null;
export const sheetOpen = () => open;
export function closeSheet(quiet) {
  if (!open) return; const s = open; open = null;
  s.el.classList.remove("in"); s.dim?.classList.remove("in"); setTimeout(() => { s.el.remove(); s.dim?.remove(); }, 260); if (!quiet) s.onClose?.(); s.done?.();
}
/** Bottom sheet. Pull its top edge down, or tap outside, to close. full: a page of its own that fills the screen. */
export function sheet(title, body, { dim = true, tall, full, back, onClose, done, cls = "" } = {}) {
  const swap = !!open; if (open) { const o = open; open = null; o.el.remove(); o.dim?.remove(); o.done?.(); }
  const head = el("header", {}, !full && el("i", { class: "pull" }), back && el("button", { type: "button", class: "ib", "aria-label": "Back", onclick: back }, icon("back")), el("h2", {}, title), el("button", { type: "button", class: "ib end", "aria-label": "Close", onclick: () => closeSheet() }, icon("close")));
  const box = el("section", { class: `sheet ${tall ? "tall" : ""} ${full ? "full" : ""} ${cls}`, role: "dialog", "aria-label": title }, head, el("div", { class: "body" }, body));
  const shade = dim && !full ? el("div", { class: "dim", onclick: () => closeSheet() }) : null;
  let y0 = null, dy = 0;
  head.addEventListener("pointerdown", (e) => { if (full || e.target.closest("button")) return; y0 = e.clientY; head.setPointerCapture(e.pointerId); box.style.transition = "none"; });
  head.addEventListener("pointermove", (e) => { if (y0 != null) { dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; } });
  const end = () => { if (y0 == null) return; y0 = null; box.style.transition = ""; box.style.transform = ""; if (dy > 70) closeSheet(); dy = 0; };
  head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
  root().append(...[shade, box].filter(Boolean));
  open = { el: box, dim: shade, onClose, done };
  if (swap) { box.style.transition = "none"; box.classList.add("in"); shade && ((shade.style.transition = "none"), shade.classList.add("in")); requestAnimationFrame(() => { box.style.transition = ""; if (shade) shade.style.transition = ""; }); }
  else { box.offsetHeight; box.classList.add("in"); shade && shade.classList.add("in"); }
  return box;
}
/** The phone's own size, or a phone that never stretches when it's opened on a laptop. */
export function fit() {
  const small = innerWidth <= 600 || (matchMedia("(pointer: coarse)").matches && Math.min(innerWidth, innerHeight) <= 600);
  document.documentElement.classList.toggle("framed", !small);
  document.getElementById("phone").style.setProperty("--fit", small ? 1 : Math.min(1, (innerHeight - 28) / 956));
}
let tt;
export function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("in"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("in"), 2600); }
