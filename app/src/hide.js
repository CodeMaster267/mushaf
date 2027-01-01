// Which words are hidden on each page. Every visit draws a fresh random order; the slider decides how much of it is used.
import { get } from "./state.js";
const visits = new Map();
export const fresh = (n) => visits.delete(n);
export const forgetAll = () => visits.clear();
function visit(page) {
  let v = visits.get(page.n);
  if (!v || v.page !== page) {
    const order = page.words.filter((w) => w.a > 0 && w.w >= 0).map((w) => w.i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    v = { page, order, shown: new Map() };
    visits.set(page.n, v);
  }
  return v;
}
export function hiddenOn(page) {
  const v = visit(page), keep = get("set:starts"), ends = get("set:ends"), pct = get("set:hide"), key = `${keep}:${ends}:${pct}`;
  if (v.key !== key) {
    const can = v.order.filter((i) => page.words[i].w >= keep && page.words[i].tail >= ends);
    v.set = new Set(can.slice(0, Math.round((can.length * pct) / 100)));
    v.total = v.order.length; v.key = key;
  }
  return v;
}
/** 0 shown .. 1 hidden, fading in for a moment after a tap. */
export function amount(page, w) {
  const v = hiddenOn(page);
  if (!v.set.has(w.i)) return 0;
  const t = v.shown.get(w.i);
  return t == null ? 1 : Math.max(0, 1 - (performance.now() - t) / 180);
}
export function reveal(page, w) {
  const v = hiddenOn(page);
  if (!v.set.has(w.i) || v.shown.has(w.i)) return false;
  v.shown.set(w.i, performance.now());
  return true;
}
export const revealAll = (page) => { const v = hiddenOn(page); for (const i of v.set) if (!v.shown.has(i)) v.shown.set(i, performance.now()); };
export const isHidden = (page, w) => amount(page, w) >= 1;
export const left = (page) => { const v = hiddenOn(page); return [[...v.set].filter((i) => !v.shown.has(i)).length, v.total]; };
