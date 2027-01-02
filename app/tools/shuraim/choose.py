"""python choose.py <k/n>: where a long sound joins two words, the cut can be in more than one place (`other` in table/). The word after it is heard from the
cut; if its beginning is gone, the other places are heard too, with the end of the word before, and the best one is kept. -> choose.<k>.jsonl, used by pack.py"""
import glob, json, os, sys, time
sys.dont_write_bytecode = True
import places as P, hear as E, verify as V, cuts as C
bad = lambda e: 0 if not e else sum(len(v) for v in e.split()) + (1 if "-" in e else 0)
def start(x, tb, j, m, s, a):
    n = tb[j + 1] if j + 1 < len(tb) and tb[j + 1][0] == tb[j][0] + 1 else None; end = (n or tb[j])[2] / 1000; end = min(end, m + 4) if n else end
    return V.clip(x, m - .02, end, .025, .04, True), V.forms(s, a, [[tb[j][0]]] + ([[n[0]]] if n else []))
def stop(x, tb, j, m, s, a):
    p = tb[j - 2] if j > 1 and tb[j - 2][0] == tb[j - 1][0] - 1 else None; b = max(0, (p or tb[j - 1])[1] / 1000, m - 4)
    return V.clip(x, b, m + .02, .025, .04, True), V.forms(s, a, ([[p[0]]] if p else []) + [[tb[j - 1][0]]])
if __name__ == "__main__":
    K, N = map(int, sys.argv[1].split("/")); O = f"{P.HERE}/choose.{K}.jsonl"; had = {(v[0], v[1], v[2]) for v in map(json.loads, open(O))} if os.path.exists(O) else set(); out = open(O, "a"); t0 = time.time(); c = [0, 0, 0]
    files = sorted(glob.glob(P.HERE + "/table/*.json"))[K::N]; buf = []
    def flush():
        hs = E.hear([b[1][0] for b in buf]); again = []
        for (i, (y, F), x, tb, qm), h in zip(buf, hs):
            e = V.score(h, F)[0]; c[0] += 1
            if not e or "-" not in e: out.write(json.dumps([*i, i[2], e, "", ""], ensure_ascii=False) + "\n"); continue
            k, j, m, o = i; s, a = int(k[:3]), int(k[3:]); again.append((i, [(v, start(x, tb, j, v / 1000, s, a), stop(x, tb, j, v / 1000, s, a)) for v in dict.fromkeys([m, o, (m + o) // 2] + qm)]))
        cl = [z for _, l in again for v, p, q in l for z in (p, q)]; hs = []
        for i in range(0, len(cl), 12): hs += E.hear([z[0] for z in cl[i : i + 12]])
        at = 0
        for i, l in again:
            r = []
            for v, p, q in l: r.append((bad(V.score(hs[at], p[1])[0]) + bad(V.score(hs[at + 1], q[1])[1]), v, hs[at], hs[at + 1])); at += 2
            b = min(r, key=lambda z: (z[0], z is not r[0])); c[1] += 1; c[2] += b[1] != i[2]; out.write(json.dumps([*i, b[1], r[0][0], b[0], [b[2], b[3], r[0][2], r[0][3]]], ensure_ascii=False) + "\n")
        out.flush(); buf.clear()
    for n, p in enumerate(files):
        d = json.load(open(p)); k = os.path.basename(p)[:6]; s, a = int(k[:3]), int(k[3:]); tb = d["w"]; L = [o for o in d.get("other", []) if abs(o[1] - o[2]) >= int(os.environ.get("LEAST", 110)) and (k, o[0], o[1]) not in had]
        if not L: continue
        x = P.fetch(s, a);
        for j, m, o in L:
            buf.append(((k, j, m, o), start(x, tb, j, m / 1000, s, a), x, tb, []))
            if len(buf) == 12: flush()
        if n % 100 == 0: print(n, len(files), c, round(time.time() - t0), flush=True)
    if buf: flush()
    print("done", c, round(time.time() - t0), flush=True)
