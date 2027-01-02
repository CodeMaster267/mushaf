"""Places where he's heard but the model wrote nothing: long voiced stretches between two words, or before the first and after the last."""
import json, sys, os, numpy as np
sys.dont_write_bytecode = True
HERE=os.path.dirname(os.path.abspath(__file__))
def holes(k, sd, env=None):
    s,a=map(int,k.split(":"))
    db=(np.fromfile(f"{HERE}/places/{s:03d}{a:03d}.env",np.uint8) if env is None else env)/2.5-100
    lev=np.percentile(db,70); sm=10*np.log10(np.convolve(10**(db/10),np.ones(8)/8,"same")+1e-10); on=sm>lev-14
    t=lambda f:int((f*.04-.08)*200); out=[]
    P=[(0,0,None)]+[(x[0],t(x[2]),t(x[3])) for x in sd]+[(0,len(db),None)]
    for x,y in zip(P,P[1:]):
        i=x[2] if x[2] is not None else 0; j=y[1]
        v=on[max(0,i+6):max(0,j-2)].sum()/200
        if v>0.9: out.append((x[0],y[0],round((j-i)/200,2),round(float(v),2)))
    return out
if __name__=="__main__":
    d=json.load(open(HERE+"/said.json")); n=0; L=[]
    for k,v in d.items():
        if not v["said"]: print("nothing",k); continue
        h=holes(k,v["said"])
        if h: L.append((k,v["loss"],h))
    print(len(L),"of",len(d)); print(sum(len(h) for _,_,h in L)); 
    for l in L[:60]: print(*l)
