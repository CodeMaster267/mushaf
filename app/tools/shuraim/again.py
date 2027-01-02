"""python again.py <k/n>: where breaths.py heard him go back and said.json doesn't have it. What follows the pause is put in as heard on its own, as long as needed,
and kept if the words then fit: he starts again at the word that was heard, and the ayah as a whole fits no worse. -> places/<k>.lp, again.<k>.jsonl"""
import glob, json, os, sys, time
sys.dont_write_bytecode = True
import places as P, said as S, dur as D, cuts as C
import numpy as np
from mend import norm, hear
LONG = 14.0
def cost(m, s, a):
    r, l = S.said(norm(m), s, a)
    return (1e9, None, 0) if not r else (l + LONG * sum(max(0, v - .35) for v in D.over(s, a, r)), r, l)
if __name__ == "__main__":
    K, N = map(int, sys.argv[1].split("/")); by = {}; names = sys.argv[2:] or sorted(glob.glob(C.HERE + "/breaths.?.jsonl"))
    for p in names:
        for v in map(json.loads, open(p)):
            if v[2] != v[3] and v[5] > .6: by.setdefault(v[0], []).append(v)
    L = list(by)[K::N]; print(len(L), flush=True); out = open(f"{C.HERE}/again.{K}.jsonl", "a"); t0 = time.time()
    for key in L:
        s, a = map(int, key.split(":")); q = f"{P.OUT}{s:03d}{a:03d}"; m = np.fromfile(q + ".lp", np.float16).reshape(-1, 45); x = np.concatenate([P.fetch(s, a), np.zeros(4800, np.float32)]); c, r, l = cost(m, s, a); first = (round(c, 1), [v[0] for v in r]); done = []
        for _, t, w, h, f0, f1, text in by[key]:
            cur = next((z for z in r if C.t(z[2]) < t - .08 and C.t(z[3]) > t - .1), None)
            if cur and cur[0] == h: done.append((t, w, h, "inside it")); continue  # only the closing of a letter like qaf in the middle of that word
            i0 = max(0, round((t - .06) / .04)); best = None
            for sec in (2.0, 3.2, 5.0, 8.0):
                i1 = min(len(m), i0 + round(sec / .04)); y = hear(x[i0 * 640 : i1 * 640 + 9600], 24.0, 4.0); j1 = min(i1, i0 + len(y)); m2 = m.copy(); m2[i0 + 1 : j1] = y[1 : j1 - i0]; c2, r2, l2 = cost(m2, s, a)
                nx = r2 and next((z[0] for z in r2 if C.t(z[2]) >= t - .12), None)
                if nx == h and (best is None or c2 < best[0]): best = (c2, m2, r2, l2)
            if best and best[0] < c + 16: c, m, r, l = best; done.append((t, w, h, "ok"))
            else: done.append((t, w, h, "no" if not best else f"worse {best[0] - c:.0f}"))
        if any(v[3] == "ok" for v in done): m.tofile(q + ".lp")
        out.write(json.dumps([key, done]) + "\n"); out.flush(); print(key, first[0], "->", round(c, 1), done, " ".join(str(v[0]) for v in r), flush=True)
    print("done", round(time.time() - t0))
