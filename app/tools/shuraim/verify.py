"""python verify.py <how many> <seed>: random parts of random ayahs, cut out exactly as the app does it with table/,
and heard by the voice model: is the first and last word whole, and is nothing else in it. -> verify.<seed>.jsonl"""
import glob, json, os, random, sys, time
sys.dont_write_bytecode = True
import places as P, hear as E
import numpy as np, text as T
from hear import best
from reading import stopped, begun
R = 16000
DN, UP = .05, .025  # the fades in src/audio.js

def stretch(l, m, n):
    b, a = None, -1
    for i, x in enumerate(l):
        if x[0] == m: a = i
        if x[0] == n and a >= 0 and (b is None or x[2] - l[a][1] < l[b[1]][2] - l[b[0]][1]): b = (a, i)
    return b

def clip(x, a, b, up, down, soft):
    i0, i1 = max(0, int(a * R)), min(len(x), int(b * R)); y = x[i0:i1].copy(); n = len(y); i = np.arange(n)
    f = (lambda t: 0.5 - 0.5 * np.cos(np.pi * np.clip(t, 0, 1))) if soft else (lambda t: np.clip(t, 0, 1))
    y *= (f(i / (up * R)) if a > 0 else 1) * f((n - i) / (down * R))
    return np.concatenate([np.zeros(int(.2 * R), np.float32), y, np.zeros(int(.5 * R), np.float32)]).astype(np.float32)

def forms(s, a, l):
    """What the part can sound like: its words, the first also as a beginning, the last also as a stop."""
    F = [list(T.WORDS[T.AT[(s, a)][w - 1]][3]) for w, *_ in l]
    return F

def score(got, F):
    """Errors at the start and the end."""
    from difflib import SequenceMatcher
    first = F[0] + [v for f in F[0] for v in begun(f)]; last = F[-1] + [v for f in F[-1] for v in stopped(f)]
    mid = "".join(f[0] for f in F[1:-1])
    if len(F) == 1:
        one = first + [v for f in first for v in stopped(f)]
        return best(got, one, False), best(got, one, True)
    return best(got, [f + mid + F[-1][0] for f in first], False), best(got, [F[0][0] + mid + f for f in last], True)

if __name__ == "__main__":
    n, seed = int(sys.argv[1]), int(sys.argv[2]); rnd = random.Random(seed); t0 = time.time()
    keys = [os.path.basename(p)[:6] for p in sorted(glob.glob(P.HERE + "/table/*.json"))]; out = open(f"{P.HERE}/verify.{seed}{os.environ.get('TAG', '')}.jsonl", "a")
    buf, done = [], [0, 0, 0]
    def flush():
        if not buf: return
        for (k, m, e, F), h in zip([b[0] for b in buf], E.hear([b[1] for b in buf])):
            u, v = score(h, F); done[0] += 1; done[1] += not u; done[2] += not v
            out.write(json.dumps([k, m, e, u, v, h, "|".join(f[0] for f in F)], ensure_ascii=False) + "\n")
        buf.clear(); out.flush()
    for i in range(n):
        k = rnd.choice(keys); s, a = int(k[:3]), int(k[3:]); tb = json.load(open(f"{P.HERE}/table/{k}.json"))["w"]; top = max(v[0] for v in tb)
        if top < 3: continue
        m = rnd.randint(2, top - 1); e = min(top - 1, m + rnd.choice([0, 1, 1, 2, 2, 3, 4]))
        l = tb
        b = stretch(l, m, e)
        if not b: continue
        x = P.fetch(s, a); part = [list(v) for v in l[b[0] : b[1] + 1]]
        y = clip(x, part[0][1] / 1000, part[-1][2] / 1000, UP, DN, True)
        if len(y) > 14 * R or len(y) < R * .75: continue
        buf.append(((k, m, e, forms(s, a, part)), y))
        if len(buf) == 6: flush()
        if i % 30 == 29: print(i + 1, done, round(time.time() - t0), flush=True)
    flush(); print("all", done, round(time.time() - t0), flush=True)
