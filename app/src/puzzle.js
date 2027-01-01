// Questions answered with the hands: an ayah's words to put in order, and beginnings to match with endings.
// t: {show(text, ...nodes), out, done(ok, more), next(), again(), left(f): runs when the question goes away, label}
import * as B from "./book.js";
import * as R from "./recite.js";
import { voweled } from "./alike.js";
import { ends } from "./ends.js";
import { get } from "./state.js";
import { el, btn, toast, icon } from "./ui.js";
const shuffle = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Runs f, then lets every chip glide from where it was to where it now is. */
function glide(chips, f) {
  const was = chips.map((c) => c.getBoundingClientRect()); f(); if (calm.matches) return; chips.forEach((c) => c.getAnimations().forEach((x) => x.cancel()));
  chips.forEach((c, i) => {
    const r = c.getBoundingClientRect(), k = r.width / c.offsetWidth || 1, x = (was[i].left - r.left) / k, y = (was[i].top - r.top) / k;
    if (was[i].width && r.width && (Math.abs(x) > 1 || Math.abs(y) > 1)) c.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: "none" }], { duration: 190, easing: "cubic-bezier(.2,.8,.3,1)" });
  });
}
const AT_ONCE = 16; // a longer ayah gives its words a part at a time

export async function scramble(q, t) {
  const [s, a] = q.ayah, layout = get("set:layout"), loaded = await Promise.all([B.ayahWords(s, a, layout), B.json("text/hafs")]).catch(() => null), n = loaded && loaded[0].words.filter((w) => w.w >= 0).length;
  const pics = loaded && (await Promise.all(Array.from({ length: n }, (_, i) => B.ayahCanvas(s, a, 300, { one: i, em: 27, pitch: 2.4 }))).catch(() => null)); if (!pics) { toast("That didn't load. Try again."); return false; }
  const text = loaded[1][s - 1][a - 1].split(" "), same = (i, j) => i === j || (text.length === n && voweled(text[i], text[j])); // two of the same word can stand in for each other
  const parts = n <= AT_ONCE ? 1 : Math.ceil(n / 12), size = Math.ceil(n / parts), line = el("div", { class: "line", role: "list", "aria-label": "Your order" }), tray = el("div", { class: "tray", role: "list", "aria-label": "Words to place" });
  const chips = pics.map((c, i) => Object.assign(el("button", { type: "button", class: "chip", lang: "ar", "aria-label": text.length === n ? text[i] : `Word ${i + 1}` }, c), { w: i }));
  let given = 0, over = false, listening = null; for (const c of chips) c.firstChild.removeAttribute("aria-label");
  const group = (k) => { const l = chips.slice(k * size, (k + 1) * size); let m = shuffle(l); if (l.length > 1 && m.every((c, i) => same(c.w, l[i].w))) m = [...l.slice(1), l[0]]; m.forEach((c, i) => (c.home = k * 100 + i)); return m; };
  const give = () => { if (given < parts) tray.append(...group(given++)); };
  const toTray = (c) => tray.insertBefore(c, [...tray.children].find((x) => x !== c && x !== drag?.c && x.home > c.home) || null);
  const refill = () => { if (!tray.querySelector(".chip")) give(); }, settle = () => { refill(); check.disabled = line.children.length < n; line.classList.toggle("empty", !line.children.length); };
  const tap = (c) => { if (over || listening) return; glide(chips, () => { c.parentNode === tray ? line.append(c) : toTray(c); settle(); }); if (c.parentNode === line) line.scrollTop = line.scrollHeight; };

  /* ---- dragging ---- */
  // The word itself stays where it was until it's dropped, since moving it would end the touch. An empty slot shows where it will go.
  let drag = null;
  const lift = (c, e) => {
    const r = c.getBoundingClientRect(), ghost = el("div", { class: "chip ghost" }), pic = c.firstChild, copy = document.createElement("canvas"); copy.width = pic.width; copy.height = pic.height; copy.getContext("2d").drawImage(pic, 0, 0); copy.style.cssText = `width:100%;height:auto`; ghost.append(copy);
    ghost.style.cssText = `width:${r.width}px;height:${r.height}px;left:${r.left}px;top:${r.top}px`; document.body.append(ghost);
    const slot = Object.assign(el("i", { class: "chip slot", style: `width:${c.offsetWidth}px;height:${c.offsetHeight}px` }), { home: c.home }); c.before(slot); c.classList.add("held"); drag = Object.assign(drag, { ghost, slot, on: true, dx: e.clientX - r.left, dy: e.clientY - r.top }); drag.timer = setInterval(edge, 30);
  };
  const place = (c, x, y) => {
    const { slot } = drag, box = line.getBoundingClientRect(), inside = y < tray.getBoundingClientRect().top - 4 && y > box.top - 60; let before;
    if (inside) {
      const k = box.width / line.offsetWidth || 1, X = (x - box.left) / k, Y = (y - box.top) / k + line.scrollTop; // where the words rest, not where they are mid-glide
      slot.style.display = "none"; // measured without the slot, or the words it pushes aside would move the target
      before = [...line.children].find((o) => o !== c && o !== slot && (Y < o.offsetTop || (Y <= o.offsetTop + o.offsetHeight && X > o.offsetLeft + o.offsetWidth / 2))) || null;
      slot.style.display = "";
      let after = slot.nextElementSibling; if (after === c) after = c.nextElementSibling; if (slot.parentNode === line && after === before) return;
    } else if (slot.parentNode === tray) return;
    glide(chips.filter((o) => o !== c), () => { inside ? line.insertBefore(slot, before) : toTray(slot); line.classList.toggle("empty", !line.children.length); });
  };
  const edge = () => { if (!drag?.on) return; const r = line.getBoundingClientRect(), y = drag.y; if (y < r.top + 26) line.scrollTop -= 7; else if (y > r.bottom - 26 && y < r.bottom + 20) line.scrollTop += 7; };
  const end = (drop) => { if (!drag) return; const d = drag; drag = null; clearTimeout(d.hold); clearInterval(d.timer); if (!d.on) return; const g = d.ghost; d.slot.replaceWith(d.c); d.c.classList.remove("held"); g.remove(); const r = d.c.getBoundingClientRect(); if (drop && !calm.matches) { const k = r.width / d.c.offsetWidth || 1; d.c.animate([{ transform: `translate(${(d.x - d.dx - r.left) / k}px,${(d.y - d.dy - r.top) / k}px)` }, { transform: "none" }], { duration: 150, easing: "ease-out" }); } settle(); };
  for (const c of chips) {
    c.addEventListener("pointerdown", (e) => { if (over || listening || drag || e.button) return; const slow = c.parentNode === line && line.scrollHeight > line.clientHeight + 2 && e.pointerType === "touch"; drag = { c, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, slow }; c.setPointerCapture(e.pointerId); if (slow) drag.hold = setTimeout(() => drag?.c === c && !drag.on && lift(c, { clientX: drag.x, clientY: drag.y }), 200); });
    c.addEventListener("pointermove", (e) => { if (drag?.c !== c) return; drag.x = e.clientX; drag.y = e.clientY; if (!drag.on) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 7) return; if (drag.slow) return end(); lift(c, { clientX: drag.x0, clientY: drag.y0 }); } drag.ghost.style.left = `${e.clientX - drag.dx}px`; drag.ghost.style.top = `${e.clientY - drag.dy}px`; place(c, e.clientX, e.clientY); });
    c.addEventListener("pointerup", () => { if (drag?.c === c && drag.on) { c.moved = true; setTimeout(() => (c.moved = false)); } end(true); }); c.addEventListener("pointercancel", () => end()); c.addEventListener("lostpointercapture", () => end(true));
    c.addEventListener("touchmove", (e) => { if (drag?.on || (drag && !drag.slow)) e.preventDefault(); }, { passive: false });
    c.addEventListener("click", () => { if (!c.moved) tap(c); });
  }

  /* ---- answering ---- */
  const inOrder = (wrong) => { // the ayah as it is, with the words that were out of place marked
    const now = [...line.children], full = new Array(n).fill(null), rest = new Set(chips); now.forEach((c, i) => { if (now.length === n && same(c.w, i)) { full[i] = c; rest.delete(c); } });
    for (let i = 0; i < n; i++) if (!full[i]) { const c = [...rest].find((x) => x.w === i) || [...rest].find((x) => same(x.w, i)); full[i] = c; rest.delete(c); }
    glide(chips, () => { line.replaceChildren(...full); tray.replaceChildren(); }); line.classList.remove("empty"); full.forEach((c, i) => c.classList.add(wrong.has(i) ? "wrong" : "right")); tray.hidden = true; line.style.minHeight = line.style.maxHeight = ""; line.classList.add("over");
  };
  const words = (set) => [...set].slice(0, 12).map((i) => [s, a, i]);
  const check = btn("Check", () => {
    const now = [...line.children], wrong = new Set(now.map((c, i) => (same(c.w, i) ? -1 : i)).filter((i) => i >= 0)), ok = !wrong.size; over = true; acts.remove(); inOrder(wrong); t.done(ok, { w: words(wrong) });
    t.out.replaceChildren(el("p", {}, ok ? "Right, that's the ayah." : "This is the ayah. The red words were out of place."), el("div", { style: "margin-top:12px" }, btn(t.label, t.next, "b main"))); t.out.scrollIntoView({ block: "nearest" });
  }, R.ready ? "b" : "b main");
  const listen = () => hear({ s, a, layout, n, t, acts, begin() { listening = true; glide(chips, () => { chips.forEach((c) => c.parentNode === line && toTray(c)); while (given < parts) give(); settle(); }); tray.classList.add("heard"); },
    said(list) { glide(chips, () => { line.replaceChildren(...list.map((i) => chips[i])); line.classList.toggle("empty", !list.length); }); line.scrollTop = line.scrollHeight; },
    stop() { listening = null; tray.classList.remove("heard"); glide(chips, () => { chips.forEach((c) => c.parentNode === line && toTray(c)); settle(); }); },
    /** Nobody judged it: here's the ayah, and the reader says how it went. */
    asked(h) {
      over = true; listening = null; acts.remove(); inOrder(new Set()); const leave = (ok) => { t.done(ok, { v: 1, ...(h && { h }) }); t.next(); };
      t.out.replaceChildren(el("p", {}, `This is the ayah. How was it?${h ? ` You were helped with ${h} ${h === 1 ? "word" : "words"}.` : ""}`), el("div", { class: "pair", style: "margin-top:12px" }, btn("Missed", () => leave(false), "b"), btn("Got it", () => leave(true), "b main"))); t.out.scrollIntoView({ block: "nearest" });
    },
    judged(ok, wrong, whole) {
      over = true; listening = null; acts.remove(); inOrder(wrong); const leave = (ok) => { t.done(ok, { w: words(wrong), v: 1 }); t.next(); };
      t.out.replaceChildren(el("p", {}, ok ? "Right, you recited it all." : whole ? `${wrong.size} ${wrong.size === 1 ? "word" : "words"} to check, marked in red. This counts as missed, unless you say otherwise.` : "That stopped before the end. This counts as missed, unless you say otherwise."),
        el("div", { class: "pair", style: "margin-top:12px" }, btn(ok ? "Count as missed" : "Count as right", () => leave(!ok), "b"), btn(t.label, () => leave(ok), "b main")), el("small", { style: "margin-top:10px" }, "It can miss a mistake, and it marks about 2 right words in 100.")); t.out.scrollIntoView({ block: "nearest" });
    } });
  const acts = el("div", { style: "margin-top:12px" }, el("div", { class: R.ready ? "pair" : "" }, R.ready && btn("Recite it", listen, "b main", "mic"), check));
  give(); settle(); t.show(`Put ${B.ref(s, a)} in order.`, el("small", { class: "hint" }, R.ready ? "Drag the words, tap them one by one, or recite the ayah and they move for you." : "Drag the words, or tap them one by one."), line, tray, acts);
  // Both boxes keep their size from the start, so nothing shifts under a finger as words move between them.
  { const h = tray.offsetHeight; tray.style.minHeight = `${h}px`; line.style.minHeight = `${parts > 1 ? 226 : Math.min(300, h + 14)}px`; if (parts > 1) line.style.maxHeight = "226px"; }
  return true;
}

/** Listens to one ayah on the question itself. The words move as they're heard. Mistakes are only looked for when they are everywhere in a test. */
async function hear({ s, a, layout, t, acts, begin, said, stop, judged, asked }) {
  const mic = R.openMic(); // first, because it has to be asked for in the tap
  const judging = R.checks.test, helped = new Set(); let x0, busy = false, waiting;
  const kids = [...acts.childNodes], text = el("b", {}, "Getting ready"), level = el("i", {}), finish = btn(judging ? "Finish" : "Done", () => done(), "b main"), cancel = el("button", { type: "button", class: "ib", "aria-label": "Cancel", onclick: () => quit() }, icon("close")), g = B.gid(s, a), helper = btn("Help", () => ask(), "b");
  let run, lock, ending, over = false, live = false, last = [];
  const hidden = () => document.hidden && quit(), off = () => { over = true; clearTimeout(ending); clearTimeout(waiting); if (!judging) { R.quiet(); R.lend(null); } document.removeEventListener("visibilitychange", hidden); lock?.release().catch(() => {}); lock = null; };
  const quit = (why) => { if (over) return; off(); if (!run) mic?.release(); run?.skip?.(); run?.stop(true)?.catch(() => {}); acts.replaceChildren(...kids); stop(); if (why) toast(why); };
    // Stuck: "help" and a number, said or tapped, and a reciter says that many of the next words.
  const plain = () => { clearTimeout(waiting); run?.asking?.(false); text.textContent = "Listening"; helper.hidden = finish.hidden = false; few.hidden = true; }, few = el("span", { class: "few", hidden: true }, [1, 2, 3].map((n) => el("button", { type: "button", class: "b n num", "aria-label": `${n} ${n === 1 ? "word" : "words"}`, onclick: () => give(n) }, n)));
  const ask = () => { if (!live || busy) return; run.asking?.(true); text.textContent = "How many words?"; helper.hidden = finish.hidden = true; few.hidden = false; clearTimeout(waiting); waiting = setTimeout(plain, 7000); };
  const give = async (n) => {
    const words = live && !busy ? (x0?.next?.(40) || []).filter((e) => B.gid(e.s, e.a) === g && !last.includes(e.w)).slice(0, n) : []; if (!words.length) return live && !busy && plain(); clearTimeout(ending); ending = null;
    busy = true; plain(); text.textContent = n === 1 ? "The next word" : `The next ${words.length} words`; helper.hidden = true; run.rest?.(true); x0.gave(words); words.forEach((e) => helped.add(e));
    try { await R.speak(words.map((e) => [e.s, e.a, +e.key.split(":")[2]]), () => live && !over); } catch (e) { console.warn(e); if (live) toast(navigator.onLine ? "The reciter didn't load" : "No connection for the reciter"); }
    busy = false; if (live && !over) { run.rest?.(false); plain(); }
  };
  const mine = (x) => x.all.filter((y) => B.gid(y.word.s, y.word.a) === g), whole = (x) => { const i = x.words.findLastIndex((e) => B.gid(e.s, e.a) === g); return i >= 0 && x.at >= i; };
  async function done() {
    if (over || !live) return; live = false; clearTimeout(ending); ending = null; if (!judging) { off(); run.stop(true)?.catch(() => {}); return asked(helped.size); } text.textContent = "Checking the last words"; finish.hidden = true;
    let x; try { x = await run.stop(); } catch (e) { console.warn(e); return quit("Listening was cut off. Try again."); } if (over) return;
    if (!x || x.at < 0 || !mine(x).some((y) => y.said)) return quit("That didn't match this ayah. Try again, or drag the words.");
    off(); const bad = new Set(mine(x).filter((y) => y.kind && y.sure && y.kind !== "maybe").map((y) => y.word.w)), all = whole(x); judged(all && !bad.size, bad, all);
  }
  const fail = (e) => quit(e?.reason === "denied" ? "The microphone is blocked. Allow it for this app in your settings." : e?.reason === "silent" ? "No sound is coming from the microphone. Try again." : e?.reason === "waiting" ? "The microphone wasn't allowed yet. Try again, and tap Allow." : navigator.onLine ? "Listening didn't start. Try again." : "This needs a connection the first time.");
  t.left(() => { if (!over) { off(); if (!run) mic?.release(); run?.skip?.(); run?.stop(true)?.catch(() => {}); } }); document.addEventListener("visibilitychange", hidden); begin(); finish.hidden = true;
  helper.hidden = true; R.warmSound();
  acts.replaceChildren(el("div", { class: "hear" }, el("span", { class: "level" }, level), el("span", { class: "grow", role: "status" }, text), !judging && helper, few, finish, cancel));
  const m = await R.warm(); if (over) return; if (!m) return fail();
  run = m.recite({ opened: mic, start: [s, a], follow: !judging, until: judging ? undefined : [s, a], onSay: (x) => (x.help ? ask() : give(x.words)), layout, first: B.pageOf(s, a), count: B.count(), page: (n) => B.loadPage(n, layout), onStatus: (x) => !over && (text.textContent = x), onAgain: (n) => (text.textContent = `That was fast. Checking again, ${n}%`),
    onLive: () => { if (over) return; live = true; text.textContent = "Listening"; finish.hidden = helper.hidden = false; if (!judging) R.lend(run?.context); navigator.wakeLock?.request("screen").then((l) => (over ? l.release() : (lock = l))).catch(() => {}); },
    onLevel: (db) => (level.style.transform = `scaleX(${Math.max(0, Math.min(1, (db + 60) / 50))})`), onError: fail,
    onChange: (x) => { x0 = x; if (over || !live) return; const list = [...new Set(judging ? mine(x).filter((y) => y.word.i <= x.at && (y.said || y.sure)).map((y) => y.word.w) : x.words.filter((e) => B.gid(e.s, e.a) === g && !e.optional && x.judged(e.i)).map((e) => e.w))].sort((p, q) => p - q); if (list.join() !== last.join()) said((last = list)); if ((judging ? whole(x) : x.done) && !ending && !busy) ending = setTimeout(done, judging ? 1300 : 900); } });
}

export async function match(q, t) {
  const [s, a] = q.ayah, list = Array.from({ length: q.count }, (_, i) => a + i), text = await B.json("text/hafs").catch(() => null), cut = text && list.map((x) => ends(text[s - 1][x - 1].split(" ").length));
  const pics = cut && (await Promise.all(list.map((x, i) => Promise.all([B.ayahCanvas(s, x, 372, { em: 25, only: [0, cut[i][0]] }), B.ayahCanvas(s, x, 372, { em: 25, only: cut[i].slice(1) })]))).catch(() => null)); if (!pics) { toast("That didn't load. Try again."); return false; }
  const put = list.map(() => null), order = shuffle(list.map((_, i) => i)); if (order.every((x, i) => x === i)) order.push(order.shift()); let over = false, at = 0;
  const slots = list.map((x, i) => { const hole = el("span", { class: "hole" }), b = el("button", { type: "button", class: "opt pairup", "aria-label": `Beginning ${i + 1}`, onclick: () => { if (over) return; if (put[i] != null) glide(tiles, () => { bag.insertBefore(tiles[put[i]], [...bag.children].find((o) => o.home > tiles[put[i]].home) || null); put[i] = null; }); at = i; draw(); } }, el("small", { class: "num" }), pics[i][0], hole); return { b, hole }; });
  const tiles = pics.map((p, i) => { const b = el("div", { class: "tile", role: "button", tabindex: 0, "aria-label": `Ending ${order.indexOf(i) + 1}` }, p[1]); b.home = order.indexOf(i); const go = (e) => { if (over || b.parentNode !== bag) return; e.stopPropagation(); const k = put[at] == null ? at : put.indexOf(null); glide(tiles, () => { put[k] = i; slots[k].hole.append(b); }); at = Math.max(0, put.indexOf(null)); draw(); }; b.addEventListener("click", go); b.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go(e))); return b; });
  const bag = el("div", { class: "bag" }, order.map((i) => tiles[i]));
  const check = btn("Check", () => {
    over = true; const ok = put.every((x, i) => x === i); t.done(ok); check.remove(); slots.forEach((x, i) => { x.b.classList.add(put[i] === i ? "right" : "wrong"); x.b.firstChild.textContent = B.ref(s, list[i]); }); glide(tiles, () => tiles.forEach((b, i) => slots[i].hole.append(b)));
    t.out.replaceChildren(el("p", {}, ok ? "Right, they all match." : "These are the right endings. The red ones were mixed up."), el("div", { style: "margin-top:12px" }, btn(t.label, t.next, "b main"))); t.out.scrollIntoView({ block: "nearest" });
  }, "b main");
  const draw = () => { slots.forEach((x, i) => x.b.classList.toggle("on", !over && i === at && put[i] == null)); check.disabled = put.includes(null); }; draw();
  t.show(`From ${B.surah(s).name}. Tap the ending that belongs to the marked beginning.`, el("div", {}, slots.map((x) => x.b)), bag, el("div", { style: "margin-top:12px" }, check)); return true;
}
