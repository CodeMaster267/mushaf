"""python breaths.py <k/n> [s:a ...]: he only goes back after taking a breath. So what follows every pause inside an ayah is heard on its own, with nothing before it
for the model to go by, and compared with the word that said.json has there. -> breaths.<k>.jsonl: [s:a, seconds, word expected, word heard, how well each fits, heard]"""
import json, os, sys, time
sys.dont_write_bytecode = True
import places as P, hear as E, cuts as C, text as T
import numpy as np
from difflib import SequenceMatcher
R = 16000; LEN = 3.2; MS, DB, TAG = int(os.environ.get("MS", 250)), int(os.environ.get("DB", 13)), os.environ.get("TAG", "")

def quiet(db):
    """Pauses of a quarter of a second or more: [(start, end)] in s."""
    lev = np.percentile(db, 70); sm = 10 * np.log10(np.convolve(10 ** (db / 10), np.ones(6) / 6, "same") + 1e-10); on = sm > lev - DB
    out, i = [], None; first, last = int(np.argmax(on)), len(on) - int(np.argmax(on[::-1]))
    for j in range(first, last):
        if not on[j] and i is None: i = j
        if on[j] and i is not None:
            if j - i >= MS // 5: out.append([i / 200, j / 200])
            i = None
    return out

def fit(h, w, W):
    """How well what's heard fits the ayah from word w on (from 1)."""
    t = "".join(W[w - 1 : w + 12])[: len(h) + 2]; m = SequenceMatcher(None, h, t, autojunk=False); return 2 * sum(b.size for b in m.get_matching_blocks()) / (len(h) + min(len(h), len(t)) or 1)

if __name__ == "__main__":
    import glob; seen = {}
    if TAG:  # the clear pauses have been heard already
        for p in glob.glob(C.HERE + "/breaths.?.jsonl"):
            for v in map(json.loads, open(p)): seen.setdefault(v[0], []).append(v[1])
    K, N = map(int, sys.argv[1].split("/")); D = json.load(open(C.HERE + "/said.json")); L = sys.argv[2:] or [k for k, v in D.items() if len(v["said"]) > 2][K::N]
    O = f"{C.HERE}/breaths{TAG}.{K}.jsonl"; had = {json.loads(l)[0] for l in open(O)} if os.path.exists(O) and len(sys.argv) < 3 else set(); out = open(O, "a") if len(sys.argv) < 3 else sys.stdout; t0 = time.time(); n = bad = 0; buf = []
    def flush():
        global n, bad
        for (k, t, w, W), h in zip([b[0] for b in buf], E.hear([b[1] for b in buf])):
            f = {v: fit(h, v, W) for v in range(max(1, w - 25), min(len(W), w + 3) + 1)}; b = max(f, key=lambda v: (f[v], -abs(v - w))); n += 1; odd = f[b] > f.get(w, 0) + .12; bad += odd
            out.write(json.dumps([k, round(t, 2), w, b if odd else w, round(f.get(w, 0), 2), round(f[b], 2), h], ensure_ascii=False) + "\n")
        out.flush(); buf.clear()
    for i, k in enumerate(L):
        if k in had: continue
        s, a = map(int, k.split(":")); db = np.fromfile(f"{P.OUT}{s:03d}{a:03d}.env", np.uint8) / 2.5 - 100; q = quiet(db)
        if not q: continue
        W = [T.WORDS[j][3][0] for j in T.AT[(s, a)]]; sd = D[k]["said"]; x = P.fetch(s, a)
        for u, v in q:
            nx = next((z for z in sd if C.t(z[2]) >= v - .12), None)
            if nx is None or any(abs(v - o) < .15 for o in seen.get(k, [])): continue
            buf.append(((k, v, nx[0], W), np.concatenate([np.zeros(3200, np.float32), x[int((v - .06) * R) : int((v + LEN) * R)], np.zeros(6400, np.float32)])))
            if len(buf) == 8: flush()
        if i % 100 == 0: print(i, len(L), n, bad, round(time.time() - t0), file=sys.stderr, flush=True)
    if buf: flush()
    print("done", n, bad, round(time.time() - t0), file=sys.stderr, flush=True)
