"""python mend.py <k/n> [s:a ...]: ayahs where the model lost its place (bad fit, or he's heard but nothing was written down) are heard again,
whole with its memory cut differently and then only around the trouble. What fits best stays. Marks places/<k>.ok with what's left."""
import glob, os, sys, time
sys.dont_write_bytecode = True
import places as P, said as S, holes as H
import numpy as np, cut
FIT, HOLE = 12.0, 12.0
def norm(m):
    z = m.astype(np.float32).copy(); z[:, 0] = np.logaddexp(z[:, 0], z[:, S.SEP]); return z
def cost(m, s, a, env):
    r, l = S.said(norm(m), s, a)
    if not r: return 1e9, None, [], 0
    h = H.holes(f"{s}:{a}", r, env); return l + HOLE * sum(v[3] for v in h), r, h, l
def hear(x, win, left): return np.maximum(np.asarray(cut.hear(x, win=win, left=left, batch=1)), -60).astype(np.float16)
fit = lambda r: FIT + 0.12 * len(r or [])
def rough(m, r, n=25):
    """Frames where the fit is bad: the best the model offers against what the words take, a second at a time."""
    z = norm(m); path = np.full(len(z), 0); top = z.max(1); use = np.zeros(len(z))
    for w, f, a, b in r: use[a : b + 1] = 1
    return z, use
if __name__ == "__main__":
    k, n = map(int, sys.argv[1].split("/"))
    L = [tuple(map(int, v.split(":"))) for v in sys.argv[2:]] or sorted((int(os.path.basename(p)[:3]), int(os.path.basename(p)[3:6])) for p in glob.glob(P.OUT + "*.json"))
    t0 = time.time(); todo = []
    for s, a in L:
        q = f"{P.OUT}{s:03d}{a:03d}"
        if os.path.exists(q + ".ok") and len(sys.argv) < 3: continue
        m = np.fromfile(q + ".lp", np.float16).reshape(-1, 45); env = np.fromfile(q + ".env", np.uint8); c, r, h, l = cost(m, s, a, env)
        if l > fit(r) or h or not r: todo.append((s, a, m, env, c, r, h, l))
    print(len(todo), "to mend", round(time.time() - t0), flush=True)
    for s, a, m, env, c, r, h, l in todo[k::n]:
        q = f"{P.OUT}{s:03d}{a:03d}"; x = P.fetch(s, a); first = (round(l, 1), [v[3] for v in h])
        x = np.concatenate([x, np.zeros(4800, np.float32)])
        def take(m2):
            global best
            c2, r2, h2, l2 = cost(m2, s, a, env)
            if c2 < best[0] - 0.5: best = (c2, m2, r2, h2, l2); return True
        best = (c, m, r, h, l)
        good = lambda: best[4] <= fit(best[2]) and not best[3]
        for win, left in ((11.84, 3.84), (16.0, 8.0), (7.68, 2.56)) if l > fit(r) or not r else ():
            for lead in (0, 0.64):
                if good(): break
                y = np.concatenate([np.zeros(int(lead * 16000), np.float32), x]); m2 = hear(y, win, left)[int(lead * 25) :][: len(m)]
                if len(m2) == len(m): take(m2)
        # only around the trouble, heard on its own
        for turn in range(3):
            if good() or not best[2]: break
            t = lambda f: f * 0.04 - 0.08
            sd = best[2]; spots = []
            for w0, w1, *_ in best[3]:
                for u, v in zip([[0, "", -1, -1]] + sd, sd + [[0, "", len(m), len(m)]]):
                    if u[0] == w0 and v[0] == w1: spots.append((max(0, t(u[3])), min(len(x) / 16000, t(v[2]) + 0.2)))
            if best[4] > fit(best[2]): # seconds where what's heard and the words differ most
                z = norm(best[1]); g = z.argmax(1); pick = np.zeros(len(z), bool)
                for w, f, p0, p1 in sd: pick[max(0, p0 - 1) : p1 + 2] = True
                e = ((g != 0) & ~pick).astype(float) + 0.3 * (z.max(1) < -0.7); e = np.convolve(e, np.ones(50), "same")
                for _ in range(2):
                    i = int(e.argmax())
                    if e[i] < 2: break
                    spots.append((max(0, i * 0.04 - 1.2), i * 0.04 + 1.2)); e[max(0, i - 60) : i + 60] = 0
            any_ = False
            for t1, t2 in spots:
                for before, after in ((0.6, 0.3), (0.1, 1.5), (1.5, 0.3), (0.1, 0.3), (1.5, 1.5)):
                        if good(): break
                        i0 = max(0, round((t1 - before) / 0.04)); i1 = min(len(m), round((t2 + after) / 0.04)); y = x[i0 * 640 : i1 * 640]
                        if len(y) < 8000: continue
                        o = hear(y, 24.0, 4.0); j0, j1 = max(i0, round(t1 / 0.04) + 1), min(round(t2 / 0.04) + 3, len(m), i0 + len(o))
                        if j1 <= j0: continue
                        m2 = best[1].copy(); m2[j0:j1] = o[j0 - i0 : j1 - i0]; any_ |= bool(take(m2))
            if not any_: break
        if best[1] is not m: best[1].tofile(q + ".lp")
        open(q + ".ok", "w").write(f"{best[4]:.1f} {best[3]}")
        print(f"{s}:{a}", first, "->", round(best[4], 1), [v[:2] + v[3:] for v in best[3]], " ".join(str(v[0]) for v in best[2] or []) if h else "", flush=True)
