"""IndoPak text on the pages of the 1441 Madani mushaf: every page starts and ends on the same word, with the same number of lines and headings in the same places. Inside a page the lines are rebalanced, because IndoPak letters have other widths."""
import json, collections, statistics
import uharfbuzz as hb
FULL = 15.6282 # line width in em
def words_of(d):
    T, L = collections.defaultdict(list), collections.defaultdict(list)
    for si, su in enumerate(d['suras'], 1):
        for ai, a in enumerate(su['ayas']):
            w = 0
            for r in a['r']:
                if not r['t']: continue
                for j, t in enumerate(r['t'].split(' ')):
                    n = -1 if '\u06dd' in t else w; w += n >= 0
                    T[si, ai - 1].append((t, r['f'][j] if j < len(r['f']) else '', (r.get('g') or [None] * 99)[j])); L[r.get('p', a['p']), r['l']].append((si, ai - 1, n))
    return T, L
def same(s, a, w):
    "the IndoPak words for a 1441 word: two ayahs are divided differently"
    if (s, a) == (37, 130) and w > 2: return []
    if (s, a) == (72, 16) and w >= 0: return [(s, a, 0), (s, a, 1)] if w == 0 else [(s, a, w + 1)]
    return [(s, a, w)]
def feats(f): return {k.split('=')[0]: int((k.split('=') + [1])[1]) for k in f.split(',') if k}

def relayout(indo, madina, font):
    T, L = words_of(indo); _, M = words_of(madina); tok = lambda k: T[k[0], k[1]][k[2]]
    memo = {}
    def adv(k, f):
        q = tok(k)[0], f
        if q not in memo:
            b = hb.Buffer(); b.add_str(q[0]); b.guess_segment_properties(); b.direction = 'rtl'; hb.shape(font, b, feats(f)); memo[q] = sum(g.x_advance for g in b.glyph_positions) / 1000
        return memo[q]
    plain = lambda k: ','.join(x for x in tok(k)[1].split(',') if x[:1] == 'z')
    # Optical spacing: how far each pair sits from its line's usual space in the original setting.
    near, kinds = {}, collections.defaultdict(list)
    for (p, l), ks in L.items():
        r = indo['lines'][p - 1][l - 1]
        if r['k'] != 'text' or len(ks) < 4: continue
        m = statistics.median(r['s'])
        for x, a, b in zip(r['s'], ks, ks[1:]): near[a, b] = x - m; kinds[tok(a)[0][-2:], tok(b)[0][:1]].append(x - m); kinds[tok(a)[0][-2:], ''].append(x - m)
    def lean(a, b):
        if (a, b) in near: return near[a, b]
        for q in ((tok(a)[0][-2:], tok(b)[0][:1]), (tok(a)[0][-2:], '')):
            if len(kinds[q]) > 1: return statistics.median(kinds[q])
        return 0
    # Where a word may be lengthened, taken from every place the original setting lengthens it.
    long = collections.defaultdict(dict)
    for v in T.values():
        for t, f, _ in v:
            for x in f.split(','):
                if x[:2] == 'jp': n, lv = x.split('='); long[t][n] = max(long[t].get(n, 1), min(2, int(lv)))
    IDEAL, TIGHT, WIDE = .2, .1, .27
    def width(ks, sp=IDEAL): return sum(adv(k, plain(k)) for k in ks) + sum(max(.03, sp + lean(a, b)) for a, b in zip(ks, ks[1:]))
    def breaks(ks, n, room):
        "cut ks into n lines as even as they come"
        A = [0]; G = [0]
        for i, k in enumerate(ks): A.append(A[-1] + adv(k, plain(k))); G.append(G[-1] + (max(.03, IDEAL + lean(k, ks[i + 1])) if i + 1 < len(ks) else 0))
        N = len(ks); best = [[1e18] * (N + 1) for _ in range(n + 1)]; back = [[0] * (N + 1) for _ in range(n + 1)]; best[0][0] = 0
        for l in range(1, n + 1):
            for j in range(l, N + 1):
                if j < N and ks[j][2] == -1: continue # an ayah's number stays with its last word
                for i in range(j - 1, l - 2, -1):
                    if best[l - 1][i] > 1e17: continue
                    r = (A[j] - A[i] + G[j - 1] - G[i]) / room
                    if r > 1.8: break
                    e = r - 1; v = best[l - 1][i] + (e * e * 400 if e > 0 else e * e * 100) + max(0, abs(e) - .08) * 40
                    if v < best[l][j]: best[l][j], back[l][j] = v, i
        out = []; j = N
        for l in range(n, 0, -1): i = back[l][j]; out.append(ks[i:j]); j = i
        return out[::-1]
    pages, lines, report = [], {}, []
    for p, rows in enumerate(madina['lines'], 1):
        out = [dict(r) for r in rows]; secs = []; l = 0
        while l < len(rows):
            ks = [k for k0 in M[p, l + 1] for k in same(*k0)]
            if rows[l]['k'] != 'text':
                if rows[l]['k'] == 'bism': ks = [(ks[0][0], 0, w) for w in (0, 1, 2, 3)] + ([(ks[0][0], 0, -1)] if len(T[ks[0][0], 0]) == 5 else [])
                src = next(r for (q, m), v in L.items() if v[0][:2] == ks[0][:2] and v[0][1] < 1 for r in [indo['lines'][q - 1][m - 1]] if r['k'] == rows[l]['k']); out[l] = dict(src); lines[p, l + 1] = ks; l += 1; continue
            e = l
            while e < len(rows) and rows[e]['k'] == 'text': e += 1
            secs.append((l, e, [k for x in range(l, e) for k0 in M[p, x + 1] for k in same(*k0)])); l = e
        # One letter size for the page, from how full it is.
        flex = [s for s in secs if all(rows[x]['w'] > 15.3 for x in range(s[0], s[1]))]
        tot = sum(width(ks) for _, _, ks in secs); n = sum(e - l for l, e, _ in secs)
        z = max(.78, min(1.08, FULL * n / tot * .985)) if p > 2 else .92
        chosen = []
        for l, e, ks in secs:
            if p <= 2:
                for x in range(l, e): chosen.append((x, [k for k0 in M[p, x + 1] for k in same(*k0)], False))
                continue
            short = rows[e - 1]['w'] < 15.3; m = e - l
            # The last line of a surah may be short, as in print.
            if short and m > 1:
                fill = rows[e - 1]['w'] / 15.4376; goal = width(ks) / (m - 1 + fill)
                body = None
                for cut in range(len(ks) - 1, m - 2, -1):
                    if ks[cut][2] == -1: continue
                    t = width(ks[cut:]) / goal
                    if t >= fill - .02 or cut == m - 1: body = cut; break
                chosen += [(l + i, b, True) for i, b in enumerate(breaks(ks[:body], m - 1, FULL / z))] + [(e - 1, ks[body:], False)]
            elif short: chosen.append((l, ks, False))
            else: chosen += [(l + i, b, True) for i, b in enumerate(breaks(ks, m, FULL / z))]
        # Lines that still don't fit bring the whole page down a little, so its letters stay one size.
        for x, ks, just in chosen:
            need = width(ks, TIGHT); z = min(z, max(.76, FULL / need * 1.04))
        for x, ks, just in chosen:
            f = {k: plain(k) for k in ks}; room = FULL / z; cx = 1
            lead = [lean(a, b) for a, b in zip(ks, ks[1:])]
            have = lambda: sum(adv(k, f[k]) for k in ks); sp = (room - have() - sum(lead)) / max(1, len(lead))
            if not just and sp > IDEAL: sp = IDEAL
            elif just and sp > WIDE: # lengthen letters where the original setting does, longest words' natural spots first
                opts = [(k, f'{n}={v}') for k in ks for n, m in long[tok(k)[0]].items() for v in (1, 2)]
                while sp > .23:
                    pick = None
                    for k, j in opts:
                        rest = [q for q in f[k].split(',') if q and q.split('=')[0] != j.split('=')[0]]
                        g = adv(k, ','.join(rest + [j])) - adv(k, f[k]); used = sum(q[:2] == 'jp' for q in f[k].split(','))
                        if g > .02 and g <= (sp - .17) * len(lead) and (pick is None or (-used, -int(j[-1]), g) > pick[0]): pick = ((-used, -int(j[-1]), g), k, ','.join(rest + [j]))
                    if not pick: break
                    f[pick[1]] = pick[2]; sp = (room - have() - sum(lead)) / len(lead)
            s = [max(.02, sp + d) for d in lead]
            w = have() + sum(s)
            if w > room: cx = room / w; w = room
            elif just: s = [v + (room - w) / len(s) for v in s]; w = room
            out[x] = {'k': 'text', 'w': w * z, 'z': z, 's': [v for v in s], **({'x': cx} if cx < .9995 else {})}
            lines[p, x + 1] = [(k, f[k]) for k in ks]; report.append((p, x + 1, z, cx, statistics.mean(s) if s else 0, just))
        pages.append(out)
    # The same shape pages.py reads: rows, and the words of each row with their features.
    got = {k: [(*q[0], tok(q[0])[0], q[1], None) if isinstance(q[0], tuple) else (*q, *tok(q)) for q in v] for k, v in lines.items()}
    return pages, got, report
if __name__ == '__main__':
    D = '/tmp/npm/quran-madina-html/package/assets/db/v2/'; load = lambda f: json.load(open(D + f + '.json'))
    font = hb.Font(hb.Face(open('/tmp/build/indopak-qmh.otf', 'rb').read()))
    pg, got, rep = relayout(load('IndoPak-15'), load('Madina-1441H'), font)
    q = lambda v: [round(sorted(v)[min(len(v) - 1, int(len(v) * x))], 3) for x in (0, .01, .05, .25, .5, .75, .95, .99, 1)]
    print('z', q([r[2] for r in rep])); print('condense', q([r[3] for r in rep]), sum(r[3] < .97 for r in rep)); print('space', q([r[4] for r in rep if r[5]]))
    print('narrow', sorted(rep, key=lambda r: r[3])[:12]); print('wide', sorted([r for r in rep if r[5]], key=lambda r: -r[4])[:20])
