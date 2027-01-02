"""python cuts.py <k/n> [s:a ...]: when every word is said, in ms, in the order he says them, from said.json -> table/<sssaaa>.json
Between two joined words the cut is where the sound changes; next to a pause it's where the sound stops and starts again."""
import http.client, io, json, os, sys, time
import numpy as np, soundfile as sf, soxr

HERE = os.path.dirname(os.path.abspath(__file__)); R = 16000; c = None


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


def flux(x, t, r):
    """Where the sound changes most near t (s): 24 ms before against 24 ms after, every 4 ms."""
    best, top = t, -1
    for u in np.arange(t - r, t + r + 1e-6, 0.004):
        i = int(u * R)
        a, b = x[max(0, i - 400) : i], x[i : i + 400]
        if len(a) < 400 or len(b) < 400:
            continue
        w = np.hanning(400)
        A, B = (np.log(np.abs(np.fft.rfft(v * w, 512))[2:200].reshape(-1, 6).mean(1) + 1e-3) for v in (a, b))
        d = float(np.abs(A - B).mean())
        if d > top:
            best, top = u, d
    return best


def quiet(x, t, r):
    """The quietest moment near t (seconds)."""
    a = int(t * 16000); best, top = a, 1e9
    for u in range(a - int(r * 16000), a + int(r * 16000) + 1, 80):
        if u < 0 or u + 160 > len(x): continue
        v = float(np.dot(x[u : u + 160], x[u : u + 160]))
        if v < top: top, best = v, u + 80
    return max(0, best) / R


def drop(x, t, r):
    """Where the loudness falls fastest near t: the end of a vowel before the next sound."""
    i0 = int((t - r - 0.03) * R); n = int((2 * r + 0.06) * 200)
    if i0 < 0: return t
    e = np.array([20 * np.log10(np.sqrt((x[i0 + k * 80 : i0 + k * 80 + 160] ** 2).mean() + 1e-9) + 1e-5) for k in range(n)])
    d = [e[k] - e[k + 4] for k in range(6, n - 10)]
    return (i0 + (int(np.argmax(d)) + 6 + 3) * 80) / R


t = lambda f: f * 0.04 - 0.08


def loud(x):
    """Loudness every 5 ms, over 10."""
    c = np.concatenate([[0], np.cumsum(x.astype(np.float64) ** 2)]); n = len(x) // 80
    i = np.arange(n) * 80
    return 10 * np.log10((c[np.minimum(i + 160, len(x))] - c[i]) / 160 + 1e-10)


def joint(x, a, b):
    """Where the sound changes between two words: a, b: seconds where the last sound of one and the first of the next are heard."""
    c = max(a + 0.02, b - 0.015 if b - a > 0.07 else (a + b) / 2 + 0.01); r = 0.05
    return float(np.median([drop(x, c, r), quiet(x, c, r), flux(x, c, r)])), c


def words(x, sd, other):
    db = loud(x); lev = np.percentile(db, 70); n = len(x) / R
    rows = [[w, None, None] for w, *_ in sd]
    at = lambda s: min(len(db) - 1, max(0, int(s * 200)))
    # the first word starts when he does, the last one ends when it has died away
    i = at(t(sd[0][2]) + 0.02); base = db[: i + 1].min() if i else -60; k = i
    while k > 0 and db[k] > max(base + 8, lev - 32): k -= 1
    rows[0][1] = max(0, k / 200 - 0.02)
    rows[-1][2] = n
    for j in range(len(sd) - 1):
        a, b = t(sd[j][3]), t(sd[j + 1][2]); i0, i1 = at(a), at(b + 0.025)
        v = db[i0 : i1 + 1]; q = int(v.argmin()) if len(v) else 0; f = v[q] if len(v) else 0
        here = np.percentile(db[max(0, i0 - 60) : i1 + 60], 75)
        lim = max(f + 6, here - 26); lo = hi = q
        while lo > 0 and v[lo - 1] < lim: lo -= 1
        while hi < len(v) - 1 and v[hi + 1] < lim: hi += 1
        if here - f > 17 and hi - lo >= 8:  # a pause, or the closing before a letter like qaf
            s, e = i0 + lo, i0 + hi + 1
            rows[j][2] = min(s / 200 + 0.05, (s + e) / 400 + 0.02) if e - s < 30 else s / 200 + 0.08
            rows[j + 1][1] = max(e / 200 - 0.02, (s + e) / 400 - 0.02) if e - s < 30 else e / 200 - 0.03
            rows[j].append("p"); continue
        m, _ = joint(x, a, b); rows[j][2] = m + 0.02; rows[j + 1][1] = m - 0.02
        if b - a > 0.1:  # a long sound: where else it could be, for choose.py to listen to
            y, r = (a + b) / 2, (b - a) / 2; o = (drop(x, y, max(.03, r)) + flux(x, y, max(.03, r - .01))) / 2
            if abs(o - m) > 0.07: other.append([j + 1, round(m * 1000), round(o * 1000)])
    for r in rows:
        if r[2] - r[1] < 0.03: r.append("short")
    return rows



if __name__ == "__main__":
    os.makedirs(HERE + "/table", exist_ok=True); k, n = map(int, sys.argv[1].split("/")); D = json.load(open(HERE + "/said.json")); skip = set(json.load(open(HERE + "/trouble.json"))) if os.path.exists(HERE + "/trouble.json") else set()
    L = sys.argv[2:] or list(D); t0 = time.time(); done = 0
    for key in L[k::n]:
        s, a = map(int, key.split(":")); q = f"{HERE}/table/{s:03d}{a:03d}.json"; sd = D[key]["said"]; sig = [[v[0], v[2], v[3]] for v in sd]
        if key in skip and len(sys.argv) < 3: continue
        if os.path.exists(q) and len(sys.argv) < 3 and json.load(open(q)).get("sig") == sig: continue
        x = fetch(s, a)
        if x is None: print("no sound", key, flush=True); continue
        other = []; o = words(x, sd, other); json.dump({"other": other, "l": D[key]["loss"], "n": len(x), "w": [[v[0], round(v[1] * 1000), round(v[2] * 1000), *v[3:]] for v in o], "sig": sig}, open(q, "w")); done += 1
        if done % 200 == 0: print(done, round(time.time() - t0), flush=True)
    print("done", done, round(time.time() - t0), flush=True)
