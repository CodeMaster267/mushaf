"""python places.py <k/n> [surah:ayah ...]: where every word is in ash-Shuraim's recordings (verses.quran.com), by the voice model.
-> places/<surah><ayah>.json: {"n": samples of 16 kHz, "w": [[from ms, to ms, loss, form, first frame, last frame], ...], "heard": what the model writes down}"""
import http.client, io, json, os, sys, time
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
TR = os.path.expanduser("~/quran-training")
sys.path.insert(0, TR)
os.chdir(TR)
os.environ.setdefault("QT", "1")
import numpy as np, soundfile as sf, soxr
import cut, text as T
from reading import stopped, begun

OUT = HERE + "/places/"
c = None


def fetch(s, a):
    global c
    for t in range(6):
        try:
            c = c or http.client.HTTPSConnection("verses.quran.com", timeout=40)
            c.request("GET", f"/Shuraym/mp3/{s:03d}{a:03d}.mp3", headers={"User-Agent": "Mozilla/5.0"})
            r = c.getresponse(); b = r.read()
            if r.status == 200:
                try: x, sr = sf.read(io.BytesIO(b), dtype="float32", always_2d=True)
                except sf.LibsndfileError:  # one of them (2:276); what a browser uses can read it
                    import subprocess
                    w = subprocess.run(["ffmpeg", "-v", "error", "-i", "-", "-f", "f32le", "-ac", "2", "-ar", "44100", "-"], input=b, capture_output=True, check=True).stdout
                    x, sr = np.frombuffer(w, np.float32).reshape(-1, 2), 44100
                return soxr.resample(x.mean(1), sr, 16000)
            print("status", r.status, s, a, flush=True)
        except Exception as e:
            print("again", s, a, repr(e)[:100], flush=True)
        c = None
        time.sleep(1 + 2 * t)
    return None


def run(s, a):
    x = fetch(s, a)
    if x is None:
        return None
    lp = np.asarray(cut.hear(np.concatenate([x, np.zeros(4800, np.float32)]), batch=1))
    ids = T.AT[(s, a)]
    forms = [list(T.WORDS[w][3]) for w in ids]
    al, loss = T.align(lp, [(f, False) for f in forms])
    wide = forms
    if al and all(al):
        gap = lambda j: al[j + 1]["from"] - al[j]["to"] if j + 1 < len(al) else 99
        wide = [list(f) for f in forms]
        for j in range(len(ids) - 1):
            if gap(j) >= 5:
                wide[j] += [v for f in forms[j] for v in stopped(f) if v not in wide[j]]
                wide[j + 1] += [v for f in forms[j + 1] for v in begun(f) if v not in wide[j + 1]]
        if wide != forms:
            al, loss = T.align(lp, [(f, False) for f in wide])
    m = len(x) // 80
    db = 20 * np.log10(np.sqrt((x[: m * 80].reshape(m, 80).astype(np.float64) ** 2).mean(1)) + 1e-6)
    np.clip(np.round((db + 100) * 2.5), 0, 255).astype(np.uint8).tofile(f"{OUT}{s:03d}{a:03d}.env")  # loudness every 5 ms
    np.maximum(lp, -60).astype(np.float16).tofile(f"{OUT}{s:03d}{a:03d}.lp")  # frames x 45
    o = {"n": len(x), "heard": cut.greedy(lp), "w": None}
    if al and all(al):
        rows = []
        for q, f in zip(al, wide):
            form = f[q["form"]]
            rows.append([round(q["lost"], 2), form, q["from"], q["to"], [q["at"][p][0] for p in sorted(q["at"])]])
        o["w"] = rows
    return o


if __name__ == "__main__":
    k, n = map(int, sys.argv[1].split("/"))
    todo = [tuple(map(int, v.split(":"))) for v in sys.argv[2:]] or [tuple(map(int, l.split(":"))) for l in open(HERE + "/places.todo").read().split()]  # every s:a, one a line
    t0, sec = time.time(), 0
    for i, (s, a) in enumerate(todo[k::n]):
        p = f"{OUT}{s:03d}{a:03d}.json"
        if os.path.exists(p):
            continue
        o = run(s, a)
        if o is None:
            continue
        json.dump(o, open(p, "w"), ensure_ascii=False)
        sec += o["n"] / 16000
        if i % 20 == 0:
            print(i, s, a, f"{sec:.0f} s heard in {time.time() - t0:.0f} s", flush=True)
    print("done", flush=True)
