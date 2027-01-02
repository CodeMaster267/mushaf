"""python pack.py: table/*.json -> out/shuraim/<s>.json for the app: one list per ayah, [word, from ms, to ms, word, from, to, ...] in the order he says them."""
import json, os
HERE=os.path.dirname(os.path.abspath(__file__)); APP=HERE+"/../.."; os.makedirs(HERE+"/out/shuraim",exist_ok=True); bad=0; total=0
for s in range(1,115):
    N=[len(v) for v in json.load(open(f"{APP}/public/data/words/{s}.json"))]; O=[]
    for a,n in enumerate(N,1):
        p=f"{HERE}/table/{s:03d}{a:03d}.json"
        if not os.path.exists(p): O.append([]); bad+=1; continue
        w=[v[:3] for v in json.load(open(p))["w"]]
        if (s,a)==(15,7): # the voice model's text has "law" and "ma" apart, the page has them as one word
            m=[]
            for k,f,t in w:
                if k==1: m.append([1,f,t])
                elif k==2 and m and m[-1][0]==1: m[-1][2]=t
                else: m.append([max(1,k-1),f,t])
            w=m
        have={v[0] for v in w}
        if have!=set(range(1,n+1)): bad+=1; print("words",s,a,n,sorted(set(range(1,n+1))^have))
        O.append([y for v in w for y in v])
    b=json.dumps(O,separators=(",",":")); total+=len(b); open(f"{HERE}/out/shuraim/{s}.json","w").write(b)
print("ayahs wrong or missing:",bad,"bytes",total)
