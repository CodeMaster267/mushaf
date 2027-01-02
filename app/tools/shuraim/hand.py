"""A few recordings hold another ayah too, before he says their own again. python hand.py: puts what's his ayah's into said.json."""
import ctypes, json, sys
sys.dont_write_bytecode = True
import said as S, text as T
from reading import stopped, begun
import numpy as np
SEQ = {"44:50": [(44, 50), (44, 49), (44, 50)], "81:17": [(81, 17), (81, 18), (81, 17)], "81:25": [(81, 25), (81, 26), (81, 25)]}

def along(lp, seq, odd=3.0):
    """The ayahs of seq one after the other, without going back."""
    ws = [(y, i + 1, T.WORDS[w][3], i == 0, i == len(T.AT[y]) - 1, n) for n, y in enumerate(seq) for i, w in enumerate(T.AT[y])]
    forms, word, pen = [], [], []
    for j, (y, i, fs, head, tail, n) in enumerate(ws):
        l = [(f, 0) for f in fs] + [(v, odd) for f in fs for v in stopped(f) if v not in fs] + [(v, odd) for f in fs for v in begun(f) if v not in fs]
        for f, p in l:
            if f not in [x for x, w in zip(forms, word) if w == j]: forms.append(f); word.append(j); pen.append(p)
    tok = np.array([T.ID[c] for f in forms for c in f], np.int32); off = np.cumsum([0] + [len(f) for f in forms]).astype(np.int32); word, pen = np.array(word, np.int32), np.array(pen, np.float32)
    lp = np.ascontiguousarray(lp, np.float32); out, sc = np.zeros((4000, 4), np.int32), ctypes.c_double()
    n = S.L.align(lp.ctypes.data, len(lp), 45, len(ws), len(forms), word.ctypes.data, off.ctypes.data, tok.ctypes.data, pen.ctypes.data, 1e6, out.ctypes.data, 4000, ctypes.byref(sc))
    return [(ws[w][0], ws[w][1], forms[f], int(a), int(b), ws[w][5]) for w, f, a, b in out[:n][::-1]], float(lp.max(1).sum() - sc.value)

if __name__ == "__main__":
    d = json.load(open(S.HERE + "/said.json"))
    for k, seq in SEQ.items():
        s, a = map(int, k.split(":")); r, loss = along(S.load(f"{s:03d}{a:03d}"), seq)
        print(k, round(loss, 1), " ".join(f"{y[1]}:{i}@{p * .04 - .08:.2f}-{q * .04 - .08:.2f}" for y, i, f, p, q, n in r))
        d[k]["said"] = [[i, f, p, q] for y, i, f, p, q, n in r if y == (s, a)]; d[k]["loss"] = round(loss, 1); d[k]["hand"] = 1
    # "... an yunazzila llahu", a breath, "baghyan an yunazzila llahu": the word before the breath is also the word before the one he goes back to
    for k, v in d.items():
        sd = v["said"]; W = [set(T.WORDS[j][3]) for j in T.AT[tuple(map(int, k.split(":")))]]
        for x, y, z in zip(sd, sd[1:], sd[2:]):
            if y[0] <= x[0] < len(W) and W[x[0]] & W[y[0] - 1] and (z[2] - y[3]) - (y[2] - x[3]) > 7 and z[2] - y[3] > 11: print(k, "word", y[0], "is", x[0] + 1); y[0] = x[0] + 1
    # 5:33: after the breath he says "aw tuqatta'a aydihim" again, not the "aw" that comes next; the same as the first time, 5.08 s later
    sd = d["5:33"]["said"]; i = next((i for i, v in enumerate(sd) if v[0] == 21 and sd[i + 1][0] == 17), None)
    if i: one, two = (next(v for v in sd if v[0] == w) for w in (15, 16)); sd[i : i + 1] = [[w, f, a + 127, b + 127] for w, f, a, b in (one, two)]; print("5:33", [(v[0], v[2], v[3]) for v in sd[i - 1 : i + 4]])
    json.dump(d, open(S.HERE + "/said.json", "w"), ensure_ascii=False)
