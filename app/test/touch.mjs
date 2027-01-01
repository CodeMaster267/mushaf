// Finger gestures, speed, new gaps each visit, laptop frame.
import { serve, chromium } from "./shot.mjs";
const s = await serve(8125), b = await chromium.launch(); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, x); };
const c = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, colorScheme: "dark" }), p = await c.newPage(); p.setDefaultTimeout(4000);
p.on("pageerror", (e) => ok("no errors", false, e.stack)); await p.goto("http://localhost:8125/"); await p.waitForTimeout(700);
const cdp = await c.newCDPSession(p), T = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }), w = (t) => p.waitForTimeout(t);
const swipe = async (x0, x1, y0 = 500, y1 = 500, n = 6) => { await T("touchStart", [[x0, y0]]); for (let i = 1; i <= n; i++) { await T("touchMove", [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]); await w(12); } await T("touchEnd", []); };
const n = () => p.evaluate(() => __t.pager.n), dock = () => p.locator(".dock.in").count();
await swipe(80, 330); await w(600); ok("swipe right goes to page 2", (await n()) === 2);
await swipe(330, 80); await w(600); ok("swipe left goes back", (await n()) === 1);
await swipe(330, 80); await w(600); ok("page 1 is the end", (await n()) === 1);
for (let i = 0; i < 5; i++) { await swipe(80, 330, 500, 500, 4); await w(60); } await w(700); ok("five quick swipes land on page 6", (await n()) === 6, await n());
await swipe(200, 240); await w(500); ok("a small drag springs back", (await n()) === 6);
await T("touchStart", [[220, 500]]); await T("touchEnd", []); await w(400); ok("tap opens controls", await dock()); await T("touchStart", [[220, 300]]); await T("touchEnd", []); await w(400); ok("tap closes them", !(await dock()));
await T("touchStart", [[200, 400], [240, 440]]); for (let i = 1; i < 8; i++) { await T("touchMove", [[200 - i * 12, 400 - i * 12], [240 + i * 12, 440 + i * 12]]); await w(12); } await T("touchEnd", []); await w(400);
const z = await p.evaluate(() => ({ ...__t.pager.v })); ok("pinch zooms", z.z > 2, z.z.toFixed(2)); await p.screenshot({ path: "test/shots/zoom.png" });
await swipe(100, 300); await w(300); ok("dragging while zoomed pans", (await n()) === 6 && (await p.evaluate(() => __t.pager.v.x)) !== z.x);
await T("touchStart", [[100, 300], [340, 540]]); for (let i = 1; i < 12; i++) { await T("touchMove", [[100 + i * 9, 300 + i * 9], [340 - i * 9, 540 - i * 9]]); await w(12); } await T("touchEnd", []); await w(400); ok("pinch back to full page", (await p.evaluate(() => __t.pager.v.z)) === 1);
await swipe(220, 220, 700, 500); await w(500); ok("swipe up opens hiding", await p.locator(".sheet.in input[type=range]").count()); await p.getByRole("button", { name: "Close" }).click(); await w(300);
await p.evaluate(() => __t.set("set:hide", 50)); const gaps = () => p.evaluate(() => [...__t.H.hiddenOn(__t.app.page).set].sort((a, b) => a - b).join());
await p.evaluate(() => __t.pager.refresh()); await w(200); const g1 = await gaps(), hid = await p.evaluate(() => __t.H.left(__t.app.page)); ok("half the words hidden", Math.abs(hid[0] - hid[1] / 2) <= 1, hid.join("/"));
const at = await p.evaluate(() => { const P = __t.app.page, g = __t.geo(P), w = P.words.find((w) => __t.H.isHidden(P, w)), b = __t.B.boxOf(g, w); return [b.x + b.w / 2, b.y + b.h / 2]; });
await T("touchStart", [at]); await T("touchEnd", []); await w(400); ok("tap on a gap shows that word only", (await p.evaluate(() => __t.H.left(__t.app.page)[0])) === hid[0] - 1 && !(await dock()));
await swipe(80, 330); await w(700); await swipe(330, 80); await w(700); ok("new gaps on the next visit", (await gaps()) !== g1 && (await p.evaluate(() => __t.H.left(__t.app.page)[0])) === hid[0]);
await p.evaluate(() => { __t.set("set:starts", 2); __t.set("set:hide", 100); }); ok("ayah beginnings stay", await p.evaluate(() => { const P = __t.app.page, v = __t.H.hiddenOn(P); return P.words.filter((w) => w.a > 0 && w.w >= 0).every((w) => v.set.has(w.i) === w.w >= 2); }));
ok("and ayah endings, also when an ayah goes on over the page", await p.evaluate(async () => {
  const bad = []; __t.set("set:starts", 1); __t.set("set:ends", 2); for (const layout of ["indopak", "uthmani", "madani"]) for (const n of [3, 20, 21, 50, 77, 120, 300, 440, 582]) { const P = await __t.B.loadPage(n, layout), v = __t.H.hiddenOn(P); for (const w of P.words) if (w.a > 0 && w.w >= 0) { const all = (await __t.B.ayahWords(w.s, w.a, layout)).words.filter((x) => x.w >= 0).length, want = w.w >= 1 && w.w < all - 2; if (v.set.has(w.i) !== want) bad.push([layout, n, w.s, w.a, w.w, all, w.tail]); } } window.badEnds = bad; return !bad.length; }), await p.evaluate(() => badEnds.slice(0, 6)));
await p.evaluate(() => { __t.set("set:starts", 0); __t.set("set:ends", 0); __t.set("set:hide", 0); });
const ms = await p.evaluate(async () => { const { B, pager, geo } = __t, c = document.createElement("canvas"); c.width = 1320; c.height = 2868; const x = c.getContext("2d"), t = []; for (const n of [3, 100, 300, 500, 600]) { const P = await B.loadPage(n); for (let i = 0; i < 3; i++) { const a = performance.now(); B.drawPage(x, P, geo(P), { theme: "night", tajweed: true }, { S: 3, tx: 0, ty: 0 }); x.getImageData(0, 0, 1, 1); t.push(performance.now() - a); } } return t.map((v) => Math.round(v)); }); console.log("ms to draw a page at 3x, software canvas:", ms.join(" "));
await p.reload(); await w(700); ok("reopens on the last page", (await n()) === 6);
const d = await (await b.newContext({ viewport: { width: 1366, height: 680 } })).newPage(); await d.goto("http://localhost:8125/"); await w(700); await d.screenshot({ path: "test/shots/laptop.png" }); const r = await d.evaluate(() => [document.getElementById("phone").offsetWidth, document.getElementById("phone").offsetHeight]); ok("laptop keeps a 440 by 956 phone", r.join() === "440,956");
await d.mouse.move(600, 300); await d.mouse.down(); await d.mouse.move(700, 300, { steps: 5 }); await d.mouse.move(780, 300, { steps: 5 }); await d.mouse.up(); await w(600); ok("mouse drag turns the page on a laptop", (await d.evaluate(() => __t.pager.n)) === 2);
for (const [W, H] of [[375, 667], [393, 852]]) { const q = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })).newPage(); await q.goto("http://localhost:8125/"); await w(500); await q.evaluate(() => __t.go(604)); await w(500); await q.screenshot({ path: `test/shots/w${W}.png` }); }
console.log(bad ? `${bad} FAILED` : "all passed"); await b.close(); s.close();
