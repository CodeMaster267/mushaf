/**
 * Compares the sounds the voice model heard with the sounds each word of the passage should have, and says for every
 * word whether it was said, said wrongly or missed. Unlike Tilawa's own checker it reports every clear mismatch,
 * instead of staying silent unless several detectors agree.
 */
const VOWELS = new Set("aiuāīū");
const LONG = { ā: "a", ī: "i", ū: "u" };
// Same letter in another colouring: heavy/light l and r, hidden n and m, bounced qalqalah letters.
const FOLD = { ɫ: "ل", ʀ: "ر", ŋ: "ن", ɱ: "م", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د" };
const NEAR = ["سصثز", "تطد", "ذظزض", "ضد", "هحع", "ءع", "قك", "خغ", "نم"];
const near = new Set(NEAR.flatMap((g) => [...g].flatMap((a) => [...g].filter((b) => b !== a).map((b) => a + b))));

export const fold = (s) => [...s].filter((c) => c !== "§").map((c) => FOLD[c] ?? c).join("");

function sub(a, b) {
  if (a === b) return 0;
  const va = VOWELS.has(a);
  if (va !== VOWELS.has(b)) return 1.4;
  if (va) return (LONG[a] ?? a) === (LONG[b] ?? b) ? 0.2 : 0.7;
  return near.has(a + b) ? 0.6 : 1;
}
const gap = (c) => (VOWELS.has(c) ? 0.6 : 1);
export const weight = (s) => [...s].reduce((n, c) => n + gap(c), 0);

export function distance(a, b) {
  let prev = [0];
  for (const c of b) prev.push(prev[prev.length - 1] + gap(c));
  for (const x of a) {
    const row = [prev[0] + gap(x)];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j - 1] + sub(x, b[j - 1]), prev[j] + gap(x), row[j - 1] + gap(b[j - 1])));
    prev = row;
  }
  return prev[b.length];
}

export const REFUGE = "ءaعūذuبiلāهiمiنaشaيطāنiرaجīم";
export const BASMALAH = "بiسمiلāهiرaحمāنiرaحīم";
/** What a reader may say before the passage. */
const OPENINGS = [REFUGE, BASMALAH, REFUGE + BASMALAH];

/** How far x is from the likest stretch of the text, as a share of x. */
export function within(x, text) {
  let prev = new Array(text.length + 1).fill(0);
  for (const c of x) {
    const row = [prev[0] + gap(c)];
    for (let j = 1; j <= text.length; j++) row.push(Math.min(prev[j - 1] + sub(c, text[j - 1]), prev[j] + gap(c), row[j - 1] + gap(text[j - 1])));
    prev = row;
  }
  return Math.min(...prev) / Math.max(weight(x), 1);
}

/** Cost of having said all of f in the first h sounds, for every h. */
function starts(f, H) {
  let prev = [0];
  for (const c of H) prev.push(prev[prev.length - 1] + gap(c));
  for (const x of f) {
    const row = [prev[0] + gap(x)];
    for (let h = 1; h <= H.length; h++) row.push(Math.min(prev[h - 1] + sub(x, H[h - 1]), prev[h] + gap(x), row[h - 1] + gap(H[h - 1])));
    prev = row;
  }
  return prev;
}

/** Whether sounds after word k are only the reader going back over words, starting the next one twice, or saying āmīn. */
function repeats(extra, forms, k) {
  const near = (f) => distance(f, extra) / Math.max(weight(f), weight(extra)) <= 0.35;
  for (let a = k; a >= Math.max(0, k - 12); a--) {
    let run = "";
    for (let b = a; b <= k; b++) if (near((run += forms[b][0]))) return true;
  }
  // Read on, then back: "wa idha khalaw | ila shayatinihim qalu wa idha khalaw | ila shayatinihim".
  const size = weight(extra); let on = "";
  if (size > 6) for (let m = k + 1; m <= Math.min(forms.length - 1, k + 15) && weight(on) < size * 1.35; m++) {
    on += forms[m][0]; let run = "";
    for (let a = k; a >= Math.max(0, k - 12); a--) { run = forms[a][0] + run; const w = weight(on + run); if (w > size * 1.35) break; if (w > size * 0.7 && near(on + run)) return true; }
  }
  if (/^(ءa?ā?|ā|a)?مī[نم]$/.test(extra)) return true; // "Āmīn"
  const next = (forms[k + 1]?.[0] ?? "") + (forms[k + 2]?.[0] ?? "");
  return near(next.slice(0, extra.length));
}

/** How far off a word may be, as a share of its sounds, before it is marked wrong. */
const LIMIT = 0.33;

/**
 * words: [{ key, forms: [legal pronunciations] }] in reading order; heard: sounds in order.
 * done: the reader has stopped, so judge up to the last word heard.
 */
export function compare(words, heard, { done = false } = {}) {
  const H = fold(heard);
  const n = H.length;
  const forms = words.map((w) => [...new Set(w.forms.map(fold))]);
  // best[w][h]: cheapest way to have read words 0..w-1 using sounds 0..h-1.
  const W = words.length;
  const best = [new Float64Array(n + 1)];
  const back = [new Int32Array(n + 1)];
  const EXTRA = 0.9; // cost of a sound that belongs to no word: extra words, repeats, isti'adha
  for (let h = 1; h <= n; h++) best[0][h] = best[0][h - 1] + EXTRA * gap(H[h - 1]);
  for (const o of words[0]?.key === "1:1:1" ? [REFUGE] : OPENINGS) starts(o, H).forEach((c, h) => (best[0][h] = Math.min(best[0][h], c + 0.5)));
  for (let w = 0; w < W; w++) {
    const cost = new Float64Array(n + 1).fill(Infinity);
    const from = new Int32Array(n + 1);
    const missed = words[w].optional ? 0.5 : Math.min(...forms[w].map(weight)) * 0.8 + 0.4;
    for (const f of forms[w]) {
      // One alignment pass per form, starting from every possible position at once.
      let prev = Float64Array.from(best[w]);
      let src = Int32Array.from({ length: n + 1 }, (_, i) => i);
      for (const x of f) {
        const row = new Float64Array(n + 1);
        const s = new Int32Array(n + 1);
        row[0] = prev[0] + gap(x);
        for (let h = 1; h <= n; h++) {
          const a = prev[h - 1] + sub(x, H[h - 1]);
          const b = prev[h] + gap(x);
          const c = row[h - 1] + gap(H[h - 1]);
          if (a <= b && a <= c) [row[h], s[h]] = [a, src[h - 1]];
          else if (b <= c) [row[h], s[h]] = [b, src[h]];
          else [row[h], s[h]] = [c, s[h - 1]];
        }
        prev = row;
        src = s;
      }
      for (let h = 0; h <= n; h++) if (prev[h] < cost[h]) [cost[h], from[h]] = [prev[h], src[h]];
    }
    for (let h = 0; h <= n; h++) if (best[w][h] + missed < cost[h]) [cost[h], from[h]] = [best[w][h] + missed, h];
    // Sounds after this word that belong to no word. Marked by a negative back pointer.
    for (let h = 1; h <= n; h++) {
      const c = cost[h - 1] + EXTRA * gap(H[h - 1]);
      if (c < cost[h]) [cost[h], from[h]] = [c, -h];
    }
    best.push(cost);
    back.push(from);
  }
  // The reader may not have finished: end after whichever word explains everything heard so far best.
  let last = 0;
  for (let w = 1; w <= W; w++) if (best[w][n] < best[last][n] - 1e-9) last = w;
  const out = [];
  const extras = [];
  for (let w = last, h = n; w > 0; w--) {
    let extra = "";
    while (back[w][h] < 0) extra = H[--h] + extra;
    const start = back[w][h];
    const said = H.slice(start, h);
    if ((weight(extra) >= 2.5 || /^[وف]a$/.test(extra)) && !repeats(extra, forms, w - 1)) extras.unshift({ after: words[w - 1].key, heard: extra });
    let state = "missed";
    let off = 1;
    if (said) {
      off = Math.min(...forms[w - 1].map((f) => distance(f, said) / Math.max(weight(f), 1.6)));
      state = off > LIMIT ? "wrong" : "said";
    }
    out.unshift({ key: words[w - 1].key, state, heard: said, off, from: start, to: h });
    h = start;
    // "Wa" or "fa" put before the first word. Anything else before the passage is the reader getting ready.
    if (w === 1 && /^[وف]a$/.test(H.slice(0, h))) extras.unshift({ after: words[0].key, before: true, heard: H.slice(0, h) });
  }
  // No Arabic word begins with a vowel. One heard there is the ending of the word before, and a wrong one: the cheapest
  // reading above is that word without its ending, as before a pause, with a stray vowel after it.
  for (let i = 0; i + 1 < out.length; i++) {
    const [word, next] = [out[i], out[i + 1]];
    while (word.to === next.from && word.from < word.to && next.from < next.to && VOWELS.has(H[next.from])) {
      word.heard += H[next.from];
      next.heard = next.heard.slice(1);
      word.to = ++next.from;
    }
  }
  // The newest words can still change as more is heard.
  const settled = done ? out.length : Math.max(0, out.length - 2);
  out.forEach((o, i) => (o.settled = i < settled));
  return { words: out, extras: done ? extras : extras.filter((e) => out.find((o) => o.key === e.after)?.settled) };
}
