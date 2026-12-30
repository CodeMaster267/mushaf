"""Shape every mushaf word once with HarfBuzz and save glyph positions, so the app draws pages as vectors.
Layouts and fonts: quran-madina-html 2.2.2. Tajweed letters: tajweed.json from tajweed.mjs."""
import json, os, re, sys, collections
import uharfbuzz as hb
from layout import relayout
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
SRC, OUT = '/tmp/npm/quran-madina-html/package/assets/db/v2/', sys.argv[1]
TJ = json.load(open('/tmp/build/tajweed.json'))
LAY = {'indopak': ('IndoPak-15', 'indopak-qmh', 'indopak'), 'uthmani': ('Madina-1441H', 'madina-qmh', 'madina'), 'madani': ('Madina-1405H', 'oldmadina-qmh', 'madina')}
LET = re.compile('[\u0621-\u063a\u0641-\u064a\u066e\u066f\u0671-\u06d3]')
NORM = str.maketrans({'ٱ': 'ا', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ک': 'ك', 'ة': 'ه', 'ۃ': 'ه', 'ہ': 'ه', 'ھ': 'ه', 'ے': 'ي', 'ں': 'ن'})
letters = lambda w: [c for c in w.translate(NORM) if LET.match(c)]
def align(a, b):
    "index in b for each letter of a (None when absent)"
    n, m = len(a), len(b); D = [[i + j if i * j == 0 else 0 for j in range(m + 1)] for i in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1): D[i][j] = min(D[i-1][j] + 1, D[i][j-1] + 1, D[i-1][j-1] + (0 if a[i-1] == b[j-1] else 1.5))
    r = [None] * n; i, j = n, m
    while i and j:
        if D[i][j] == D[i-1][j-1] + (0 if a[i-1] == b[j-1] else 1.5):
            if a[i-1] == b[j-1]: r[i-1] = j - 1
            i -= 1; j -= 1
        elif D[i][j] == D[i-1][j] + 1: i -= 1
        else: j -= 1
    return r
R = round
for name, (db, fnt, sch) in LAY.items():
    t = TTFont(SRC + fnt + '.woff2'); t.flavor = None; p = f'/tmp/build/{fnt}.otf'; t.save(p)
    font = hb.Font(hb.Face(open(p, 'rb').read())); gs = t.getGlyphSet(); order = t.getGlyphOrder()
    d = json.load(open(SRC + db + '.json')); used = {}; lines = collections.defaultdict(list); lost = tot = 0; worst = 0
    if name == 'indopak': d['lines'], got, _ = relayout(d, json.load(open(SRC + 'Madina-1441H.json')), font); lines.update(got); d['suras'] = []
    for si, su in enumerate(d['suras'], 1):
        for ai, a in enumerate(su['ayas']):
            w = 0
            for r in a['r']:
                if not r['t']: continue
                pg = r.get('p', a['p'])
                for j, tok in enumerate(r['t'].split(' ')):
                    mark = '\u06dd' in tok
                    lines[pg, r['l']].append((si, ai - 1, -1 if mark else w, tok, r['f'][j] if j < len(r['f']) else '', (r.get('g') or [None] * 99)[j]))
                    if not mark: w += 1
    pages = []
    for pi, rows in enumerate(d['lines'], 1):
        pout = []
        for li, row in enumerate(rows, 1):
            toks = lines.pop((pi, li), []); z = row.get('z', 1); just = row['k'] == 'text'; out = []; c = row.get('c', 1)
            assert toks, (name, pi, li)
            W = []
            for (s, a, w, tok, f, g) in toks:
                fe = f if just else (g if g is not None else ','.join(x for x in f.split(',') if x[:1] == 'z'))
                b = hb.Buffer(); b.add_str(tok); b.guess_segment_properties(); b.direction = 'rtl'; b.cluster_level = hb.BufferClusterLevel.MONOTONE_CHARACTERS
                hb.shape(font, b, {k.split('=')[0]: int((k.split('=') + [1])[1]) for k in fe.split(',') if k})
                col = {}
                if a > 0 and w >= 0:
                    key = f'{s}:{a}'; ref = TJ['words'][key]; L = letters(tok)
                    if w < len(ref):
                        al = align(letters(ref[w]), L)
                        for rw, rl, ch, cl in TJ['out'][sch].get(key, []):
                            if rw != w: continue
                            if not ch: tot += 1
                            if rl < len(al) and al[rl] is not None: col[al[rl], ch] = cl
                            elif not ch: lost += 1
                bi = -1; idx = []
                for ch in tok:
                    if LET.match(ch.translate(NORM)): bi += 1; idx.append((max(bi, 0), ''))
                    else: idx.append((max(bi, 0), ch))
                x = 0; G = []
                for gi, gp in zip(b.glyph_infos, b.glyph_positions):
                    l, ch = idx[gi.cluster]; k = col.get((l, ch), col.get((l, ''), -1) if ch else -1)
                    used.setdefault(gi.codepoint, None); G += [gi.codepoint, R(x + gp.x_offset), R(gp.y_offset), k]; x += gp.x_advance
                W.append((x, G))
            if just: sp = [v * 1000 for v in row['s']]; total = sum(x for x, _ in W) + sum(sp); x0 = row['w'] / z / row.get('x', 1) * 1000; worst = max(worst, abs(total - x0))
            else: sp = [250] * (len(W) - 1); x0 = total = sum(x for x, _ in W) + sum(sp)
            left = total / 2   # line centred on 0, words run right to left
            for i, ((adv, G), tk) in enumerate(zip(W, toks)):
                left -= adv; cc = c if just and tk[2] >= 0 else 1
                shift = 0 if cc == 1 else adv * (1 - cc) * (1 if i == 0 else 0 if i == len(W) - 1 else .5)
                out.append([tk[0], tk[1], tk[2], R(left), R(adv), G] if cc == 1 else [tk[0], tk[1], tk[2], R(left), R(adv), G, cc, R(shift)])
                if i < len(sp): left -= sp[i]
            pout.append([{'sura': 0, 'bism': 1, 'text': 2}[row['k']], z, out] + ([row['x']] if 'x' in row else []))
        pages.append(pout)
    assert not lines, list(lines)[:5]
    for g in used:
        pen = SVGPathPen(gs, ntos=lambda v: str(R(v))); gs[order[g]].draw(pen); used[g] = pen.getCommands()
    o = f'{OUT}/{name}'; os.makedirs(o, exist_ok=True)
    js = lambda f, x: open(f'{o}/{f}.json', 'w').write(json.dumps(x, separators=(',', ':')))
    js('glyphs', used); [js(str(i // 20), pages[i:i+20]) for i in range(0, len(pages), 20)]
    print(name, len(pages), 'pages', len(used), 'glyphs', 'line error', round(worst, 2), 'tajweed letters not matched', lost, 'of', tot, 'MB', round(sum(os.path.getsize(f'{o}/{f}') for f in os.listdir(o)) / 1e6, 1))
json.dump({'colors': TJ['colors'], 'legend': TJ['legend']}, open(f'{OUT}/tajweed.json', 'w'), ensure_ascii=False)
