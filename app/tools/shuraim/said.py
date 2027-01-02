"""python said.py [surah:ayah ...]: every word as it was said, also when ash-Shuraim goes back over some. From places/*.lp -> said.json
{"s:a": {"said": [[word from 1, form, first frame, last frame, loss], ...], "loss": whole loss, "n": samples}}"""
import ctypes, glob, json, os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
TR = os.path.expanduser("~/quran-training")
sys.path.insert(0, TR)
import numpy as np
import text as T
from reading import stopped, begun

L = ctypes.CDLL(HERE + "/back.so")
L.align.argtypes = [ctypes.c_void_p] + [ctypes.c_int] * 4 + [ctypes.c_void_p] * 4 + [ctypes.c_float, ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
SEP = T.ID["§"]


def load(k):
    lp = np.fromfile(f"{HERE}/places/{k}.lp", np.float16).reshape(-1, 45).astype(np.float32)
    lp[:, 0] = np.logaddexp(lp[:, 0], lp[:, SEP])
    return lp


def said(lp, s, a, back=8.0, odd=3.0):
    words = [T.WORDS[w][3] for w in T.AT[(s, a)]]
    forms, word, pen = [], [], []
    for i, fs in enumerate(words):
        l = [(f, 0) for f in fs]
        if i < len(words) - 1:
            l += [(v, odd) for f in fs for v in stopped(f) if v not in fs]
        if i:
            l += [(v, odd) for f in fs for v in begun(f) if v not in fs]
        for f, p in l:
            if f not in [x for x, w in zip(forms, word) if w == i]:
                forms.append(f); word.append(i); pen.append(p)
    tok = np.array([T.ID[c] for f in forms for c in f], np.int32)
    off = np.cumsum([0] + [len(f) for f in forms]).astype(np.int32)
    word, pen = np.array(word, np.int32), np.array(pen, np.float32)
    lp = np.ascontiguousarray(lp, np.float32)
    out, sc = np.zeros((4000, 4), np.int32), ctypes.c_double()
    n = L.align(lp.ctypes.data, len(lp), 45, len(words), len(forms), word.ctypes.data, off.ctypes.data, tok.ctypes.data, pen.ctypes.data, back, out.ctypes.data, 4000, ctypes.byref(sc))
    if n <= 0:
        return None, 0
    return [[int(w) + 1, forms[f], int(x), int(y)] for w, f, x, y in out[:n][::-1]], float(lp.max(1).sum() - sc.value)


if __name__ == "__main__":
    import time
    todo = [tuple(map(int, v.split(":"))) for v in sys.argv[1:]] or [(int(os.path.basename(p)[:3]), int(os.path.basename(p)[3:6])) for p in sorted(glob.glob(HERE + "/places/*.json"))]
    res, t0 = {}, time.time()
    for s, a in todo:
        k = f"{s:03d}{a:03d}"
        r, loss = said(load(k), s, a)
        m = json.load(open(f"{HERE}/places/{k}.json"))
        res[f"{s}:{a}"] = {"said": r, "loss": round(loss, 1), "n": m["n"]}
        if len(todo) < 12:
            print(s, a, round(loss, 1), " ".join(f"{w}" for w, *_ in r), m["heard"])
    print(len(res), f"{time.time() - t0:.1f} s")
    if len(todo) > 11:
        json.dump(res, open(HERE + "/said.json", "w"), ensure_ascii=False)
        bad = sorted(((v["loss"], k) for k, v in res.items()), reverse=True)
        back = {k: [x[0] for x in v["said"]] for k, v in res.items() if any(y[0] <= x[0] for x, y in zip(v["said"], v["said"][1:]))}
        print("went back in", len(back), "ayahs"); print("worst", bad[:25]); print([(k, " ".join(map(str, v))) for k, v in list(back.items())[:12]])
