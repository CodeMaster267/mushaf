"""python apply.py: puts what choose.py found better into table/."""
import glob, json, os
HERE = os.path.dirname(os.path.abspath(__file__)); n = b = 0
for p in glob.glob(HERE + "/choose.?.jsonl"):
    for v in map(json.loads, open(p)):
        k, j, m, o, new = v[:5]
        if new == m: continue
        q = f"{HERE}/table/{k}.json"; d = json.load(open(q)); w = d["w"]
        if [j, m, o] not in d["other"] or abs(w[j][1] + 20 - m) > 1: b += 1; continue
        if not (w[j - 1][1] + 60 < new < w[j][2] - 60): b += 1; continue
        w[j - 1][2], w[j][1] = new + 20, new - 20; json.dump(d, open(q, "w")); n += 1
print("moved", n, "left", b)
