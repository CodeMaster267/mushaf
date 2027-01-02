"""python repeats.py <k/n> [s:a ...]: words that take longer than their sounds (long.json) often hide a repeat the model skipped. Each is heard again on its own,
from several places inside it. What's heard there counts when the ayah then fits better, time that no sound explains included. -> places/<k>.lp, .long"""
import json, os, sys, time
sys.dont_write_bytecode = True
import places as P, said as S, holes as H, dur as D
import numpy as np, cut
from mend import norm, hear
HOLE, LONG = 12.0, 14.0; LIM = float(os.environ.get("LIM", .7)); MARK = ".long" if LIM == .7 else ".long2"
def cost(m, s, a, env):
    r, l = S.said(norm(m), s, a)
    if not r: return 1e9, None, 0, []
    o = D.over(s, a, r); return l + HOLE * sum(v[3] for v in H.holes(f"{s}:{a}", r, env)) + LONG * sum(max(0, v - .35) for v in o), r, l, o
if __name__ == "__main__":
    k, n = map(int, sys.argv[1].split("/")); by = {}
    for e, key, i, w, f, t in json.load(open(S.HERE + "/long.json")): by.setdefault(key, []).append((e, i, w))
    L = sys.argv[2:] or list(by)[k::n]; t0 = time.time(); print(len(L), flush=True)
    for key in L:
        s, a = map(int, key.split(":")); q = f"{P.OUT}{s:03d}{a:03d}"
        if os.path.exists(q + MARK) and len(sys.argv) < 3: continue
        m = np.fromfile(q + ".lp", np.float16).reshape(-1, 45); env = np.fromfile(q + ".env", np.uint8); x = np.concatenate([P.fetch(s, a), np.zeros(4800, np.float32)])
        c, r, l, o = cost(m, s, a, env); first = (round(c, 1), round(l, 1)); best = (c, m, r, l, o); was = [v[0] for v in r]
        for turn in range(3):
            spots = sorted(((e, i) for i, e in enumerate(best[4]) if e > LIM and len(best[2]) > 1), reverse=True)[:4]; any_ = False
            for e, i in spots:
                w, f, p, z = best[2][i]; t1, t2 = p * .04 - .08, z * .04 - .08; d = t2 - t1
                for go, end in ((t1 + d * .5, .6), (t1 + d * .3, .6), (t1 + d * .7, 1.2), (t1 - .05, .4), (t1 + d * .15, 1.5), (t1 - 1.2, .1)):
                    i0 = max(0, round(go / .04)); i1 = min(len(m), round((t2 + end) / .04)); y = x[i0 * 640 : i1 * 640]
                    if len(y) < 6400: continue
                    h = hear(y, 24.0, 4.0); j0, j1 = max(i0 + 1, p - 1), min(z + 2, i0 + len(h), len(m))
                    if j1 - j0 < 5: continue
                    m2 = best[1].copy(); m2[j0:j1] = h[j0 - i0 : j1 - i0]; c2, r2, l2, o2 = cost(m2, s, a, env)
                    if c2 < best[0] - 2: best = (c2, m2, r2, l2, o2); any_ = True; break
            if not any_: break
        if best[1] is not m: best[1].tofile(q + ".lp")
        now = [v[0] for v in best[2]]; open(q + MARK, "w").write(f"{best[0]:.1f} {best[3]:.1f}")
        print(key, first, "->", round(best[0], 1), round(best[3], 1), "left", [(best[2][i][0], round(e, 1)) for i, e in enumerate(best[4]) if e > .7], " ".join(map(str, now)) if now != was else "same", flush=True)
    print("done", round(time.time() - t0))
