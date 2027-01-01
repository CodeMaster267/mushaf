// Finger handling for the mushaf: slide between pages (right to left book), pinch, tap, long press, swipe up. A page taller than the screen scrolls.
// A page is moved by its view: a point p of it is on the screen at v.z * p + (v.x, v.y). Each canvas reaches `over` past the screen at both ends, so scrolling only has to draw now and then.
export class Pager {
  constructor(host, { count, draw, tall, onPage, onTap, onLong, onUp, onScroll }) {
    Object.assign(this, { host, count, draw, tall, onPage, onTap, onLong, onUp, onScroll });
    this.slots = [0, 1, 2].map(() => { const c = document.createElement("canvas"); host.append(c); return { c, n: null, y: 0, h: 0, d: { z: 1, x: 0, y: 0 } }; });
    this.n = 1; this.x = 0; this.v = { z: 1, x: 0, y: 0 }; this.pts = new Map(); this.off = false;
    host.addEventListener("pointerdown", (e) => this.down(e));
    host.addEventListener("pointermove", (e) => this.move(e));
    for (const t of ["pointerup", "pointercancel"]) host.addEventListener(t, (e) => this.up(e, t === "pointercancel"));
    for (const t of ["touchstart", "gesturestart", "contextmenu"]) host.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    host.addEventListener("wheel", (e) => { if (this.bottom() < 0) { this.still(); this.v.y -= e.deltaY; this.clamp(); this.moved(); } }, { passive: true });
    this.size();
  }
  size() {
    this.W = this.host.offsetWidth; this.H = this.host.offsetHeight; this.dpr = Math.min(3, Math.max(2, devicePixelRatio || 1)); this.over = this.tall() ? Math.round(Math.max(this.H, 700) * 0.42) : 0; this.still();
    for (const s of this.slots) { s.c.width = Math.round(this.W * this.dpr); s.c.height = Math.round((this.H + 2 * this.over) * this.dpr); s.c.style.width = this.W + "px"; s.c.style.height = this.H + 2 * this.over + "px"; }
    this.redraw();
  }
  at(e) { const r = this.host.getBoundingClientRect(), f = r.width / this.W || 1; return { x: (e.clientX - r.left) / f, y: (e.clientY - r.top) / f }; }
  toPage(p) { return { x: (p.x - this.v.x) / this.v.z, y: (p.y - this.v.y) / this.v.z }; }

  slot(n) { return this.slots.find((s) => s.n === n); }
  /** Where the view stops at the end of the page. */
  bottom(n = this.n, z = this.v.z) { return Math.min(0, this.H - Math.max(this.H, this.slot(n)?.h || 0) * z); }
  /** Make sure the pages around the current one exist, nearest first. */
  fill() {
    if (this.off) return;
    const want = [this.n, this.n + 1, this.n - 1].filter((n) => n >= 1 && n <= this.count());
    for (const n of want) if (!this.slot(n)) {
      const free = this.slots.find((s) => !want.includes(s.n));
      if (!free) continue;
      free.n = n; free.y = free.h = 0; free.c.style.visibility = "hidden";
      this.paint(free);
    }
    this.place();
  }
  async paint(s) {
    if (this.off) return; const n = s.n, view = n === this.n ? { ...this.v } : { z: 1, x: 0, y: s.y }, ticket = (s.ticket = {});
    const h = await this.draw(s.c.getContext("2d"), n, { S: this.dpr * view.z, tx: view.x * this.dpr, ty: (view.y + this.over) * this.dpr }, () => s.ticket === ticket && s.n === n);
    if (s.ticket !== ticket || s.n !== n) return;
    s.d = view; if (h) s.h = h;
    s.c.style.visibility = ""; this.place();
  }
  refresh() { // current page only, at most once a frame
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => { this.pending = 0; const s = this.slot(this.n); if (s) this.paint(s); });
  }
  redraw() { const y = this.slots.map((s) => [s.n, s.y, s.h]); for (const s of this.slots) s.n = null; this.fill(); for (const s of this.slots) { const was = y.find((x) => x[0] === s.n && s.n != null); if (was) [, s.y, s.h] = was; } this.place(); }
  place() {
    const step = this.W + 10;
    for (const s of this.slots) {
      if (s.n == null) { s.c.style.visibility = "hidden"; continue; }
      const v = s.n === this.n ? this.v : { z: 1, x: 0, y: s.y }, d = s.d, z = v.z / d.z, X = s.n === this.n ? this.x : (this.n - s.n) * step + this.x;
      s.c.style.transform = `translate3d(${X + v.x - d.x * z}px,${v.y - (d.y + this.over) * z}px,0) scale(${z})`;
      if (s.n === this.n && this.over && Math.abs(v.y - d.y) > this.over * 0.45) this.refresh();
    }
  }
  /* ---------- up and down, on a page taller than the screen ---------- */
  still() { cancelAnimationFrame(this.fly); this.fly = 0; }
  moved() { this.place(); this.onScroll?.(); }
  /** Carries on after the finger lets go, and springs back from the ends. v is in points a millisecond. */
  glide(v) {
    this.still(); let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(34, now - last), end = this.bottom(), y = this.v.y, goal = y > 0 ? 0 : y < end ? end : null; last = now;
      if (goal == null) v *= Math.exp(-dt / 480); else for (let i = 0; i < 4; i++) { v += (-0.00016 * (this.v.y - goal) - 0.0253 * v) * (dt / 4); this.v.y += v * (dt / 4); }
      if (goal == null) this.v.y += v * dt;
      if (goal == null ? Math.abs(v) < 0.02 : Math.abs(this.v.y - goal) < 0.4 && Math.abs(v) < 0.03) { if (goal != null) this.v.y = goal; this.fly = 0; this.moved(); return; }
      this.speed = v; this.moved(); this.fly = requestAnimationFrame(tick);
    };
    this.speed = v; this.fly = requestAnimationFrame(tick);
  }
  /** Scrolls until the top of the screen is at y on the page. */
  scrollTo(y, animate) {
    this.still(); const goal = Math.max(this.bottom(), Math.min(0, -y * this.v.z)); if (Math.abs(goal - this.v.y) < 0.5) return;
    if (!animate) { this.v.y = goal; return this.moved(); }
    let last = performance.now(); this.speed = 0;
    const tick = (now) => { const dt = Math.min(34, now - last); last = now; this.v.y = goal + (this.v.y - goal) * Math.exp(-dt / 130); if (Math.abs(this.v.y - goal) < 0.5) { this.v.y = goal; this.fly = 0; } else this.fly = requestAnimationFrame(tick); this.moved(); };
    this.fly = requestAnimationFrame(tick);
  }
  go(n, animate) {
    n = Math.max(1, Math.min(this.count(), n));
    cancelAnimationFrame(this.anim); this.anim = 0;
    const from = this.n; this.still(); this.resetZoom();
    if (animate && Math.abs(n - from) === 1) return this.turn(n - from);
    this.x = 0; if (n !== from) this.leave(n); this.n = n; this.fill(); this.onPage(n, from);
  }
  /** Each page keeps its place while it's one of the three at hand. */
  leave(n) { const s = this.slot(this.n); if (s) s.y = this.v.z === 1 ? Math.max(this.bottom(), Math.min(0, this.v.y)) : 0; this.v = { z: 1, x: 0, y: this.slot(n)?.y || 0 }; }
  turn(dir) { // dir 1 = next page, which sits to the left
    const from = this.n, n = from + dir;
    if (n < 1 || n > this.count()) return this.settle();
    this.still(); this.leave(n); this.n = n; this.x -= dir * (this.W + 10);
    this.place(); this.onPage(n, from); this.settle(() => this.fill());
  }
  settle(done) {
    cancelAnimationFrame(this.anim);
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(40, now - last); last = now;
      this.x *= Math.exp(-dt / 62);
      if (Math.abs(this.x) < 0.4) { this.x = 0; this.anim = 0; this.place(); this.fill(); done?.(); return; }
      this.place(); this.anim = requestAnimationFrame(tick);
    };
    this.anim = requestAnimationFrame(tick);
  }
  resetZoom() { const z = this.v.z; if (z !== 1) { this.v = { z: 1, x: 0, y: this.v.y / z }; this.clamp(); this.refresh(); } }
  clamp() { const v = this.v; v.x = Math.min(0, Math.max(this.W * (1 - v.z), v.x)); v.y = Math.min(0, Math.max(this.bottom(), v.y)); }

  down(e) {
    if (e.pointerType === "mouse" && e.button) return;
    try { this.host.setPointerCapture(e.pointerId); } catch {}
    const p = this.at(e); this.pts.set(e.pointerId, p); clearTimeout(this.hold);
    if (this.pts.size === 1) {
      const moving = !!this.anim, flying = !!this.fly && Math.abs(this.speed) > 0.06; this.still(); cancelAnimationFrame(this.anim); this.anim = 0;
      this.g = { p, x0: this.x, v0: { ...this.v }, t: performance.now(), kind: moving && Math.abs(this.x) > 6 ? "slide" : null, trail: [[performance.now(), p.x]], ys: [[performance.now(), p.y]], caught: flying };
      if (moving) this.fill();
      if (!this.g.kind && !flying) this.hold = setTimeout(() => { if (this.g && !this.g.kind) { this.g.kind = "done"; this.onLong(this.toPage(p), p); } }, 430);
    } else if (this.pts.size === 2 && this.g?.kind !== "done") {
      const [a, b] = [...this.pts.values()];
      if (this.x) this.settle();
      this.g = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...this.v } };
    }
  }
  move(e) {
    if (!this.pts.has(e.pointerId) || !this.g) return;
    const p = this.at(e), g = this.g; this.pts.set(e.pointerId, p);
    if (g.kind === "pinch") {
      if (this.pts.size < 2) return;
      const [a, b] = [...this.pts.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = Math.max(1, Math.min(5, g.v0.z * Math.hypot(a.x - b.x, a.y - b.y) / g.d)), f = z / g.v0.z;
      this.v = { z, x: m.x - (g.m.x - g.v0.x) * f, y: m.y - (g.m.y - g.v0.y) * f }; this.clamp(); this.place(); return;
    }
    const dx = p.x - g.p.x, dy = p.y - g.p.y;
    if (!g.kind && Math.hypot(dx, dy) > 9) {
      clearTimeout(this.hold);
      g.kind = this.v.z > 1 ? "pan" : Math.abs(dx) > Math.abs(dy) * 0.9 ? "slide" : this.bottom() < 0 ? "scroll" : "vertical"; g.p = p; g.o = { x: dx, y: dy };
      return;
    }
    if (g.kind === "pan") { this.v.x = g.v0.x + dx; this.v.y = g.v0.y + dy; this.clamp(); this.place(); }
    if (g.kind === "scroll") {
      const y = g.v0.y + dy, end = this.bottom(), past = y > 0 ? y : y < end ? y - end : 0, give = (d) => Math.sign(d) * (1 - 1 / ((Math.abs(d) * 0.55) / this.H + 1)) * this.H;
      this.v.y = past ? y - past + give(past) : y; g.ys.push([performance.now(), p.y]); if (g.ys.length > 6) g.ys.shift(); this.moved();
    }
    if (g.kind === "slide") {
      let x = g.x0 + dx; if ((x > 0 && this.n >= this.count()) || (x < 0 && this.n <= 1)) x *= 0.3;
      this.x = Math.max(-this.W, Math.min(this.W, x)); g.trail.push([performance.now(), p.x]); if (g.trail.length > 6) g.trail.shift(); this.place();
    }
  }
  up(e, cancelled) {
    if (!this.pts.has(e.pointerId)) return;
    const p = this.pts.get(e.pointerId), g = this.g; this.pts.delete(e.pointerId); clearTimeout(this.hold);
    if (!g) return;
    if (g.kind === "pinch") { if (this.pts.size) return; this.g = null; if (this.v.z < 1.06) this.v = { z: 1, x: 0, y: this.v.y / this.v.z }; this.clamp(); this.refresh(); this.place(); return; }
    if (this.pts.size) return;
    this.g = null;
    if (g.kind === "pan") return this.refresh();
    if (g.kind === "scroll") { const now = performance.now(), [t1, y1] = g.ys.at(-1), [t0, y0] = g.ys.findLast((x) => t1 - x[0] > 40) || g.ys[0]; return this.glide(t1 > t0 && t1 - t0 < 200 && now - t1 < 80 ? (y1 - y0) / (t1 - t0) : 0); }
    if (g.kind === "slide") {
      const [t0, x0] = g.trail[0], dt = performance.now() - t0, vel = dt > 0 && dt < 220 ? (p.x - x0) / dt : 0;
      const far = this.x + vel * 160;
      if (!cancelled && Math.abs(far) > this.W * 0.32 && Math.sign(far) === Math.sign(this.x || far)) this.turn(far > 0 ? 1 : -1); else this.settle();
      return;
    }
    if (cancelled) return;
    if (g.kind === "vertical") { if (p.y - g.p.y < -36) this.onUp(); return; }
    if (!g.kind && !g.caught) this.onTap(this.toPage(p), p);
  }
}
