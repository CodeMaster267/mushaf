"""What the voice model writes down for a piece of sound, and how well that fits the words that should be in it."""
import sys
sys.dont_write_bytecode = True
import places  # finds the voice model
import numpy as np, cut, feats, torch
from difflib import SequenceMatcher


def hear(ys):
    fe = [feats.fbank(y) for y in ys]
    a = np.full((len(fe), max(map(len, fe)), 80), -15.0, np.float32)
    for j, v in enumerate(fe):
        a[j, : len(v)] = v
    with torch.no_grad():
        y = cut.model()(torch.from_numpy(a))["phonemes"].numpy()
    return [cut.greedy(y[j, : len(v) // 4 - 1]) for j, v in enumerate(fe)]


def edge(got, want, last=False):
    """'' when the first (or last) sounds are right, otherwise what's wrong with them."""
    if last:
        got, want = got[::-1], want[::-1]
    if not got:
        return "nothing"
    m = SequenceMatcher(None, want, got, autojunk=False).get_matching_blocks()[0]
    if m.size == 0:
        return "other"
    o = ""
    if m.a: o += "-" + want[: m.a]
    if m.b: o += "+" + got[: m.b]
    return o


def best(got, forms, last):
    return min((edge(got, f, last) for f in forms), key=len)
