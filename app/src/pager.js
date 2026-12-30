// Finger handling for the mushaf: slide between pages (right to left book), pinch, tap, long press, swipe up.
export class Pager {
  constructor(host, { count, draw, onPage, onTap, onLong, onUp }) {
    Object.assign(this, { host, count, draw, onPage, onTap, onLong, onUp });
    this.slots = [0, 1, 2].map(() => { const c = document.createElement("canvas"); host.append(c); return { c, n: null }; });
    this.n = 1; this.x = 0; this.v = { z: 1, x: 0, y: 0 }; this.drawn = { z: 1, x: 0, y: 0 }; this.pts = new Map();
    host.addEventListener("pointerdown", (e) => this.down(e));
    host.addEventListener("pointermove", (e) => this.move(e));
    for (const t of ["pointerup", "pointercancel"]) host.addEventListener(t, (e) => this.up(e, t === "pointercancel"));
    for (const t of ["touchstart", "gesturestart", "contextmenu"]) host.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    this.size();
  }
  size() {
    this.W = this.host.offsetWidth; this.H = this.host.offsetHeight; this.dpr = Math.min(3, Math.max(2, devicePixelRatio || 1));
    for (const s of this.slots) { s.c.width = Math.round(this.W * this.dpr); s.c.height = Math.round(this.H * this.dpr); s.c.style.width = this.W + "px"; s.c.style.height = this.H + "px"; }
    this.redraw();
  }
  at(e) { const r = this.host.getBoundingClientRect(), f = r.width / this.W || 1; return { x: (e.clientX - r.left) / f, y: (e.clientY - r.top) / f }; }
  toPage(p) { return { x: (p.x - this.v.x) / this.v.z, y: (p.y - this.v.y) / this.v.z }; }

  slot(n) { return this.slots.find((s) => s.n === n); }
  /** Make sure the pages around the current one exist, nearest first. */
  fill() {
    const want = [this.n, this.n + 1, this.n - 1].filter((n) => n >= 1 && n <= this.count());
    for (const n of want) if (!this.slot(n)) {
      const free = this.slots.find((s) => !want.includes(s.n));
      if (!free) continue;
      free.n = n; free.c.style.visibility = "hidden";
      this.paint(free);
    }
    this.place();
  }
  async paint(s) {
    const n = s.n, view = n === this.n ? { ...this.v } : { z: 1, x: 0, y: 0 }, ticket = (s.ticket = {});
    await this.draw(s.c.getContext("2d"), n, { S: this.dpr * view.z, tx: view.x * this.dpr, ty: view.y * this.dpr }, () => s.ticket === ticket && s.n === n);
    if (s.ticket !== ticket || s.n !== n) return;
    if (n === this.n) this.drawn = view;
    s.c.style.visibility = ""; this.place();
  }
  refresh() { // current page only, at most once a frame
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => { this.pending = 0; const s = this.slot(this.n); if (s) this.paint(s); });
  }
  redraw() { for (const s of this.slots) s.n = null; this.fill(); }
  place() {
    const step = this.W + 10;
    for (const s of this.slots) {
      if (s.n == null) { s.c.style.visibility = "hidden"; continue; }
      if (s.n === this.n) {
        const d = this.drawn, z = this.v.z / d.z;
        s.c.style.transform = `translate3d(${this.x + this.v.x - d.x * z}px,${this.v.y - d.y * z}px,0) scale(${z})`;
      } else s.c.style.transform = `translate3d(${(this.n - s.n) * step + this.x}px,0,0)`;
    }
  }
  go(n, animate) {
    n = Math.max(1, Math.min(this.count(), n));
    cancelAnimationFrame(this.anim); this.anim = 0;
    const from = this.n; this.resetZoom();
    if (animate && Math.abs(n - from) === 1) return this.turn(n - from);
    this.x = 0; this.n = n; this.fill(); this.onPage(n, from);
  }
  turn(dir) { // dir 1 = next page, which sits to the left
    const from = this.n, n = from + dir;
    if (n < 1 || n > this.count()) return this.settle();
    this.n = n; this.x -= dir * (this.W + 10); this.drawn = { z: 1, x: 0, y: 0 }; this.v = { z: 1, x: 0, y: 0 };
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
  resetZoom() { if (this.v.z !== 1) { this.v = { z: 1, x: 0, y: 0 }; this.refresh(); } }
  clamp() { const v = this.v; v.x = Math.min(0, Math.max(this.W * (1 - v.z), v.x)); v.y = Math.min(0, Math.max(this.H * (1 - v.z), v.y)); }

  down(e) {
    if (e.pointerType === "mouse" && e.button) return;
    try { this.host.setPointerCapture(e.pointerId); } catch {}
    const p = this.at(e); this.pts.set(e.pointerId, p); clearTimeout(this.hold);
    if (this.pts.size === 1) {
      const moving = !!this.anim; cancelAnimationFrame(this.anim); this.anim = 0;
      this.g = { p, x0: this.x, v0: { ...this.v }, t: performance.now(), kind: moving && Math.abs(this.x) > 6 ? "slide" : null, trail: [[performance.now(), p.x]] };
      if (moving) this.fill();
      if (!this.g.kind) this.hold = setTimeout(() => { if (this.g && !this.g.kind) { this.g.kind = "done"; this.onLong(this.toPage(p), p); } }, 430);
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
      g.kind = this.v.z > 1 ? "pan" : Math.abs(dx) > Math.abs(dy) * 0.9 ? "slide" : "vertical"; g.p = p; g.o = { x: dx, y: dy };
      return;
    }
    if (g.kind === "pan") { this.v.x = g.v0.x + dx; this.v.y = g.v0.y + dy; this.clamp(); this.place(); }
    if (g.kind === "slide") {
      let x = g.x0 + dx; if ((x > 0 && this.n >= this.count()) || (x < 0 && this.n <= 1)) x *= 0.3;
      this.x = Math.max(-this.W, Math.min(this.W, x)); g.trail.push([performance.now(), p.x]); if (g.trail.length > 6) g.trail.shift(); this.place();
    }
  }
  up(e, cancelled) {
    if (!this.pts.has(e.pointerId)) return;
    const p = this.pts.get(e.pointerId), g = this.g; this.pts.delete(e.pointerId); clearTimeout(this.hold);
    if (!g) return;
    if (g.kind === "pinch") { if (this.pts.size) return; this.g = null; if (this.v.z < 1.06) this.v = { z: 1, x: 0, y: 0 }; this.refresh(); return; }
    if (this.pts.size) return;
    this.g = null;
    if (g.kind === "pan") return this.refresh();
    if (g.kind === "slide") {
      const [t0, x0] = g.trail[0], dt = performance.now() - t0, vel = dt > 0 && dt < 220 ? (p.x - x0) / dt : 0;
      const far = this.x + vel * 160;
      if (!cancelled && Math.abs(far) > this.W * 0.32 && Math.sign(far) === Math.sign(this.x || far)) this.turn(far > 0 ? 1 : -1); else this.settle();
      return;
    }
    if (cancelled) return;
    if (g.kind === "vertical") { if (p.y - g.p.y < -36) this.onUp(); return; }
    if (!g.kind) this.onTap(this.toPage(p), p);
  }
}
