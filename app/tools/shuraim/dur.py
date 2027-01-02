"""How long a word should take, from its sounds and its signs (madd, shaddah): over(k, i, w, f, a, b, n) = seconds more than that."""
import json, os, re, sys
sys.dont_write_bytecode = True
import said as S, text as T, unicodedata as U
import numpy as np
LAZ = re.compile("(\u0653[^\u064b-\u0655]\u0651)|(\u0653[^\u064b-\u0655]\u0652)")
V = {c: i for i, c in enumerate(sorted({c for w in T.WORDS for f in w[3] for c in f}))}
def feat(s, a, w, f, last):
    t = U.normalize("NFD", T.WORDS[T.AT[(s, a)][w - 1]][4]); x = np.zeros(len(V) + 9); 
    for c in f: x[V[c]] += 1
    n = len(V); x[n] = 1; x[n + 1] = t.count("\u0653"); x[n + 2] = len(LAZ.findall(t)); x[n + 3] = t.count("\u0651"); x[n + 4] = len(re.findall("[\u0646\u0645]\u0651", t)); x[n + 5] = last; x[n + 6] = len(re.findall('\u0653[^\u064b-\u065f\u0670\u06d6-\u06ed\u0640 ]', t)); x[n + 7] = last * (len(f) > 1 and f[-2] in 'āīū'); x[n + 8] = last and x[n + 1]; return x
def fit(d):
    X, y = [], []
    for k, v in d.items():
        s, a = map(int, k.split(":")); 
        for i, (w, f, p, q) in enumerate(v["said"]): X.append(feat(s, a, w, f, i == len(v["said"]) - 1)); y.append((q - p) * .04)
    X, y = np.array(X), np.array(y); ok = np.ones(len(y), bool)
    for _ in range(5): W = np.linalg.lstsq(X[ok], y[ok], rcond=None)[0]; e = y - X @ W; ok = np.abs(e) < .6
    np.save(S.HERE + "/dur.npy", W); return e
if os.path.exists(S.HERE + "/dur.npy"): W = np.load(S.HERE + "/dur.npy")
def over(s, a, sd): return [(q - p) * .04 - float(feat(s, a, w, f, i == len(sd) - 1) @ W) for i, (w, f, p, q) in enumerate(sd)]
if __name__ == "__main__":
    d = json.load(open(S.HERE + "/said.json")); e = fit(d); print("spread", np.percentile(e, [1, 5, 50, 95, 99, 99.9]).round(2), *[(l, int((e > l).sum())) for l in (.5, .6, .7, .8, 1, 1.2, 2)])
    j = 0; L = []
    for k, v in d.items():
        for i, x in enumerate(v["said"]):
            if len(T.AT[tuple(map(int, k.split(":")))]) > 1 and e[j] > float(os.environ.get("LIM", .7)): L.append((round(float(e[j]), 2), k, i, x[0], x[1], round((x[3] - x[2]) * .04, 2)))
            j += 1
    L.sort(reverse=True); json.dump(L, open(S.HERE + "/long.json", "w")); print(len(L), "words in", len({l[1] for l in L}), "ayahs")
    for l in L[:: max(1, len(L) // 70)]: print(*l)
