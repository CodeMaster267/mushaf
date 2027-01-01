// Lines up two ayahs word by word, so the app can show exactly where they part. Also used by tools/alike.mjs, so the list and the screen always agree.
const letters = (s) => s.replace(/\u0670/g, "ا").replace(/[^\u0621-\u063A\u0641-\u064A\u0671]/g, "").replace(/[ٱأإآ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
/** Letters with their vowels, without the marks that only follow from the neighbouring words. */
const SAME = { "\u08F0": "\u064B", "\u08F1": "\u064C", "\u08F2": "\u064D", "\u0657": "\u064B", "\u065E": "\u064C", "\u0656": "\u064D" };
const spoken = (s) => [...s].map((c) => SAME[c] || c).join("").replace(/[^\u0621-\u063A\u0641-\u0650\u0670\u0671]/g, "").replace(/[ٱأإآ]/g, "ا").replace(/\u064Eا/g, "\u064E\u0670");
const FINAL = /[\u064E-\u0650]$/;
/** The same word with the same vowels. An ending left unvowelled for its neighbour counts as the same. */
export const voweled = (x, y) => { const a = spoken(x), b = spoken(y); return a === b || (FINAL.test(a) !== FINAL.test(b) && a.replace(FINAL, "") === b.replace(FINAL, "")); };
export const plain = (words) => words.map(letters);

/** Best stretch the two share, allowing words changed, added or left out: pairs [i, j] of matching words, in order. */
export function align(a, b) {
  const n = a.length, m = b.length, W = m + 1, H = new Int16Array((n + 1) * W); let best = 0, at = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const k = i * W + j, v = Math.max(0, H[k - W - 1] + (a[i - 1] === b[j - 1] ? 2 : -1), H[k - W] - 1, H[k - 1] - 1); H[k] = v; if (v > best) (best = v), (at = k);
  }
  const out = [];
  for (let k = at; H[k] > 0; ) { const i = Math.floor(k / W), j = k % W; if (H[k] === H[k - W - 1] + (a[i - 1] === b[j - 1] ? 2 : -1)) { if (a[i - 1] === b[j - 1]) out.push([i - 1, j - 1]); k -= W + 1; } else k -= H[k] === H[k - W] - 1 ? W : 1; }
  return out.reverse();
}

/** The most words two stretches have in common, in order. */
function common(a, b, i0, i1, j0, j1) {
  const n = i1 - i0, m = j1 - j0, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)), out = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i0 + i] === b[j0 + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m; ) if (a[i0 + i] === b[j0 + j]) out.push([i0 + i++, j0 + j++]); else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  return out;
}
const ROOM = 6; // words shown on each side of the shared stretch
/** What to show for two ayahs: for each, the window of words, which of them differ, and where a word of the other is missing. */
export function compare(x, y) {
  const a = plain(x), b = plain(y), core = align(a, b), one = (w, k) => ({ only: [0, w.length], diff: new Set(w.map((_, i) => i)), gaps: new Set(), k });
  if (!core.length) return { a: one(x), b: one(y), kind: "other" };
  // The shared stretch first, then whatever still matches on either side of it, so a lit word is never one that's the same in both.
  const start = core[0], stop = core.at(-1), near = (k, w) => [start[k] <= ROOM + 2 ? 0 : start[k] - ROOM, w.length - stop[k] - 1 <= ROOM + 2 ? w.length : stop[k] + 1 + ROOM], wa = near(0, x), wb = near(1, y);
  const pairs = [...common(a, b, wa[0], start[0], wb[0], start[1]), ...core, ...common(a, b, stop[0] + 1, wa[1], stop[1] + 1, wb[1])];
  const vowel = pairs.filter(([i, j]) => !voweled(x[i], y[j])), side = (w, k) => {
    const first = pairs[0][k], last = pairs.at(-1)[k], [from, to] = k ? wb : wa, same = new Set(pairs.map((p) => p[k])), diff = new Set(vowel.map((p) => p[k])), gaps = new Set();
    for (let i = from; i < to; i++) if (!same.has(i)) diff.add(i);
    for (let i = 1; i < pairs.length; i++) if (pairs[i][k] - pairs[i - 1][k] === 1 && pairs[i][1 - k] - pairs[i - 1][1 - k] > 1) gaps.add(pairs[i][k]);
    if (first === 0 && pairs[0][1 - k] > 0) gaps.add(0);
    if (last === w.length - 1 && pairs.at(-1)[1 - k] < (k ? x : y).length - 1) gaps.add(w.length);
    return { only: [from, to], diff, gaps };
  };
  const A = side(x, 0), B = side(y, 1), left = (w, s) => [...s.diff].map((i) => w[i]).sort().join(" ");
  const kind = x.length === pairs.length && y.length === pairs.length ? (vowel.length ? "vowel" : "same") : left(a, A) === left(b, B) && A.diff.size ? "order" : "words";
  return { a: A, b: B, kind, count: Math.max(A.diff.size, B.diff.size) };
}
