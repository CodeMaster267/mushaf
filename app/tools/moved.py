"""Where the marks of the 610-page IndoPak setting (used until 30 December 2026) go now. main[q-1]: the old page that held most of page q. best[p-1]: the page that holds most of old page p.
usage: moved.py <folder with the old chunks 0.json to 30.json> <public/data>"""
import json, sys, collections
read = lambda d: [[w[:3] for l in p for w in l[2] if w[1] > 0] for c in range(31) for p in json.load(open(f'{d}/{c}.json'))]
old, new = read(sys.argv[1]), read(sys.argv[2] + '/indopak'); at = {tuple(x): i + 1 for i, p in enumerate(new) for x in p}
assert [x for p in old for x in p] == [x for p in new for x in p]
to = [collections.Counter(at[tuple(x)] for x in p) for p in old]; back = collections.defaultdict(dict)
for i, c in enumerate(to, 1):
    for q, n in c.items(): back[q][i] = n
f = sys.argv[2] + '/index.json'; d = json.load(open(f)); d['moved'] = {'main': [max(back[q], key=back[q].get) for q in range(1, len(new) + 1)], 'best': [max(c, key=c.get) for c in to]}
json.dump(d, open(f, 'w'), ensure_ascii=False, separators=(',', ':'))
