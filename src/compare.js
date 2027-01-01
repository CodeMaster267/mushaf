/**
 * Compares the sounds the voice model heard with the sounds each word of the passage should have, and says for every
 * word whether it was said, said wrongly or missed. It follows the reader through the text sound by sound: on to the next
 * word, past words left out, and back to where the reader starts again. What counts is the last time a word was said.
 */
const VOWELS = new Set("aiuāīū");
const LONG = { ā: "a", ī: "i", ū: "u" };
// Same letter in another colouring: heavy/light l and r, hidden n and m, bounced qalqalah letters.
const FOLD = { ɫ: "ل", ʀ: "ر", ŋ: "ن", ɱ: "م", Q: "ق", T: "ط", B: "ب", J: "ج", D: "د" };
const NEAR = ["سصثز", "تطد", "ذظزض", "ضد", "هحع", "ءع", "قك", "خغ", "نم"];
const near = new Set(NEAR.flatMap((g) => [...g].flatMap((a) => [...g].filter((b) => b !== a).map((b) => a + b))));

export const fold = (s) => [...s].filter((c) => c !== "§").map((c) => FOLD[c] ?? c).join("");

/** What it costs to hear sound a as b. */
export function sub(a, b) {
  if (a === b) return 0;
  const va = VOWELS.has(a);
  if (va !== VOWELS.has(b)) return 1.4;
  if (va) return (LONG[a] ?? a) === (LONG[b] ?? b) ? 0.2 : 0.7;
  return near.has(a + b) ? 0.6 : 1;
}
/** What it costs to leave a sound out, or to put one in. */
export const gap = (c) => (VOWELS.has(c) ? 0.6 : 1);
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
/** What a reader may say after it, and how many of these sounds are enough to tell. */
const CLOSING = "صaدaقaلāهuلعaظīم";
const TOLD = 11;

/** How many of the sounds heard come before the reader's closing words: all, when there are none. */
function untilClosing(heard, done) {
  const from = Math.max(0, heard.length - 2 * CLOSING.length);
  const tail = heard.slice(from);
  // What it costs to have said the closing words so far, for every end in the tail, and where they began there.
  let row = Array.from({ length: tail.length + 1 }, (_, j) => [0, j]);
  let begins = heard.length;
  [...CLOSING].forEach((c, n) => {
    const next = [[row[0][0] + gap(c), 0]];
    for (let j = 1; j <= tail.length; j++) {
      const ways = [[row[j - 1][0] + sub(c, tail[j - 1]), row[j - 1][1]], [row[j][0] + gap(c), row[j][1]], [next[j - 1][0] + gap(tail[j - 1]), next[j - 1][1]]];
      next.push(ways.reduce((a, b) => (b[0] < a[0] ? b : a)));
    }
    row = next;
    // All of them, maybe with a sound or two after them, or as many as have been said by now.
    const whole = n === CLOSING.length - 1;
    const [cost, at] = whole ? row.reduce((a, b) => (b[0] < a[0] ? b : a)) : row[tail.length];
    if ((whole || (!done && n + 1 >= TOLD)) && cost / weight(CLOSING.slice(0, n + 1)) <= 0.25) begins = Math.min(begins, from + at);
  });
  return begins;
}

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

/** Whether sounds after word k are only the reader going back over the last words, starting the next one twice, or saying āmīn. */
export function repeats(extra, forms, k) {
  const near = (f) => distance(f, extra) / Math.max(weight(f), weight(extra)) <= 0.35;
  // Up to word k again. A word from further back without the ones after it is a word put in: "tajrī [min] taḥtahā".
  let last = "";
  for (let a = k; a >= Math.max(0, k - 12); a--) if (near((last = forms[a][0] + last))) return true;
  // Read on, then back: "wa idha khalaw | ila shayatinihim qalu wa idha khalaw | ila shayatinihim".
  const size = weight(extra);
  let on = "";
  if (size > 6)
    for (let m = k + 1; m <= Math.min(forms.length - 1, k + 15) && weight(on) < size * 1.35; m++) {
      on += forms[m][0];
      let run = "";
      for (let a = k; a >= Math.max(0, k - 12); a--) {
        run = forms[a][0] + run;
        const w = weight(on + run);
        if (w > size * 1.35) break;
        if (w > size * 0.7 && near(on + run)) return true;
      }
    }
  if (/^(ءa?ā?|ā|a)?مī[نم]$/.test(extra)) return true; // "Āmīn"
  const next = (forms[k + 1]?.[0] ?? "") + (forms[k + 2]?.[0] ?? "");
  return near(next.slice(0, extra.length));
}

/** Whether the last of these sounds are words up to word k again. */
function endsWith(extra, forms, k) {
  let run = "";
  for (let a = k; a >= 0 && run.length < extra.length; a--) {
    run = forms[a][0] + run;
    const tail = extra.slice(-run.length);
    if (distance(run, tail) / Math.max(weight(run), weight(tail)) <= 0.35) return true;
  }
  return false;
}

/** What it costs to go to another place in the text. */
const JUMP = 1;

/**
 * How far sounds after word k are from the reader only starting over: words of the passage said again up to word k, a word
 * begun too early, or words read ahead, in as many pieces as it takes. As a share of the sounds.
 */
export function again(extra, forms, k) {
  const text = [];
  const begins = []; // whether a word begins here
  let here = 0; // where the passage goes on
  for (let w = Math.max(0, k - 60); w < Math.min(forms.length, k + 16); w++) {
    [...forms[w][0]].forEach((c, i) => (text.push(c), begins.push(i === 0)));
    if (w === k) here = text.length;
  }
  const n = text.length;
  const skip = (row) => {
    for (let j = 0; j < n; j++) row[j + 1] = Math.min(row[j + 1], row[j] + gap(text[j]));
    return row;
  };
  // row[j]: the cheapest way to have said everything so far, with text[j] next
  let row = skip(Float64Array.from({ length: n + 1 }, (_, j) => (begins[j] ? 0 : Infinity)));
  let least = 0;
  for (const c of extra) {
    const next = new Float64Array(n + 1);
    next[0] = row[0] + gap(c);
    for (let j = 1; j <= n; j++) next[j] = Math.min(row[j - 1] + sub(c, text[j - 1]), row[j] + gap(c));
    skip(next);
    least = Math.min(...next.slice(here));
    // From what is still to come the reader may go anywhere, from what was said already only further back.
    const before = Math.min(least, ...next.slice(0, here)) + JUMP;
    for (let j = 0; j < n; j++) if (begins[j]) next[j] = Math.min(next[j], j < here ? before : least + JUMP);
    row = skip(next);
  }
  return least / Math.max(weight(extra), 1);
}

/** How far off a word may be, as a share of its sounds, before it is marked wrong. */
export const LIMIT = 0.33;
/** What a sound costs that belongs to no word: extra words, repeats, isti'adha. */
const EXTRA = 0.9;
/** What it costs to go back to an earlier word or to start the same one again, and how many words back at most. */
const BACK = 2;
const FAR = 40;
/** What it costs to leave out many words at once, and every one of them. Fewer cost what their sounds cost. */
const SKIP = 12;
const EACH = 0.5;
/** What it costs to begin with a later ayah than the first, and in the middle of one. */
const LATER = 4;
const MIDDLE = 8;
/**
 * A recitation that ends before where the reader had been may cost this much more to end further on. Not when it ends at
 * most so many words before, and the words said again are as close as this to what they should be.
 */
const SIMILAR = 4;
const NEARBY = 7;
const SAME = 0.2;

const SOUNDS = [...new Set([...VOWELS, ...Object.values(FOLD), ..."ءبتثجحخدذرزسشصضطظعغفقكلمنهوي"])];
const ID = new Map(SOUNDS.map((c, i) => [c, i]));
const N = SOUNDS.length;
const GAP = Float64Array.from(SOUNDS, gap);
const SUB = Float64Array.from({ length: N * N }, (_, i) => sub(SOUNDS[Math.floor(i / N)], SOUNDS[i % N]));
const ids = (s) => Int32Array.from(s, (c) => ID.get(c));

/** Words around the reader that are looked at, so that a long passage doesn't slow the page down. */
const BEHIND = 150;
const AHEAD = 400;
const NONE = -32768;

export const ayahOf = (w) => w.key.slice(0, w.key.lastIndexOf(":"));

/** The cheapest way through a passage for the sounds heard so far. Sounds are only ever added. */
class Reading {
  constructor(words) {
    this.words = words;
    this.forms = words.map((w) => [...new Set(w.forms.map(fold))]);
    this.missed = words.map((w, i) => (w.optional ? 0.5 : Math.min(...this.forms[i].map(weight)) * 0.8 + 0.4));
    this.openings = (words[0]?.key === "1:1:1" ? [REFUGE] : OPENINGS).map((o) => ({ sounds: ids(o), row: [] }));
    this.later = words.map((w, i) => (i > 0 && ayahOf(w) !== ayahOf(words[i - 1]) ? LATER : MIDDLE)); // what it costs to begin here
    // Every form of n sounds has n + 1 cells: nothing of it said, one sound, two... cells[w]: [first cell, n] of each form.
    const sounds = [];
    this.cells = this.forms.map((fs) => fs.map((f) => [sounds.push(...ids(f), -1) - f.length - 1, f.length]));
    this.sounds = Int32Array.from(sounds);
    this.cost = new Float64Array(sounds.length).fill(Infinity); // of having said everything so far and that much of this word
    this.since = new Int32Array(sounds.length); // the sound with which this word began
    this.first = new Int32Array(sounds.length); // the word with which the whole recitation began
    this.newCost = this.cost.slice();
    this.newSince = this.since.slice();
    this.newFirst = this.first.slice();
    this.heard = "";
    this.before = 0; // cost of everything before the first word
    this.from = this.to = 0; // the words looked at
    this.end = new Float64Array(words.length).fill(Infinity); // cost of having just said word w
    this.endFirst = new Int32Array(words.length);
    this.rows = []; // for every sound how each word was reached, to find the way back
    this.offs = new Map();
    this.add(-1);
  }

  hear(heard) {
    for (const c of heard.slice(this.heard.length)) this.add(ID.get(c));
    this.heard = heard;
  }

  /** How far what was heard is from word w, as a share of its sounds. */
  off(w, heard) {
    const k = `${w} ${heard}`;
    if (!this.offs.has(k)) this.offs.set(k, Math.min(...this.forms[w].map((f) => distance(f, heard) / Math.max(weight(f), 1.6))));
    return this.offs.get(k);
  }

  /** The word that explains everything heard so far best, or -1. */
  get at() {
    let at = -1;
    let least = this.before - 1e-9;
    for (let w = this.from; w < this.to; w++) if (this.end[w] < least) [at, least] = [w, this.end[w] - 1e-9];
    return at;
  }

  /** What may come before the first word. */
  open(c) {
    if (c >= 0) this.before += EXTRA * GAP[c];
    for (const o of this.openings) {
      const row = [c >= 0 ? o.row[0] + GAP[c] : 0];
      o.sounds.forEach((x, p) => {
        row.push(row[p] + GAP[x]);
        if (c >= 0) row[p + 1] = Math.min(row[p + 1], o.row[p] + SUB[x * N + c], o.row[p + 1] + GAP[c]);
      });
      o.row = row;
      if (c >= 0) this.before = Math.min(this.before, row.at(-1) + 0.5);
    }
  }

  /** Goes on by one sound. c: which, -1: none yet. */
  add(c) {
    const { sounds, cells, missed, cost, since, first, newCost, newSince, newFirst, end, endFirst } = this;
    const h = this.rows.length;
    const at = this.at;
    this.open(c);
    const lo = (this.from = Math.max(this.from, at - BEHIND));
    const hi = (this.to = Math.min(cells.length, Math.max(this.to, at + AHEAD)));
    // For every word: how many sounds ago it began when it ends here (-1: this sound belongs to no word), from which word
    // the reader came to its beginning, when not from the one before, and how long ago that one began, if it was broken off.
    const row = { lo, began: new Int16Array(hi - lo), came: new Int16Array(hi - lo).fill(NONE), broken: new Int16Array(hi - lo) };
    const part = new Float64Array(hi - lo).fill(Infinity); // the cheapest way to have said any part of a word
    const partSince = new Int32Array(hi - lo);
    const partFirst = new Int32Array(hi - lo);
    let start = lo ? Infinity : this.before;
    let from = 0; // the word with which the recitation began, for that start
    let skip = Infinity; // the cheapest word to have left out everything after
    let skipped = -1;
    for (let w = lo; w < hi; w++) {
      if (skip + SKIP < start) {
        start = skip + SKIP;
        from = endFirst[skipped];
        row.came[w - lo] = skipped - w;
      }
      if (w > 0 && this.before + this.later[w] < start) {
        start = this.before + this.later[w];
        from = w;
        row.came[w - lo] = -1 - w;
      }
      let e = Infinity;
      let s = h;
      let f = from;
      for (const [a, n] of cells[w]) {
        newCost[a] = start;
        newSince[a] = h;
        newFirst[a] = from;
        for (let p = a + 1; p <= a + n; p++) {
          const x = sounds[p - 1];
          let v = newCost[p - 1] + GAP[x];
          let b = newSince[p - 1];
          let g = newFirst[p - 1];
          if (c >= 0) {
            const as = cost[p - 1] + SUB[x * N + c];
            const more = cost[p] + GAP[c];
            if (as <= v && as <= more) [v, b, g] = [as, since[p - 1], first[p - 1]];
            else if (more < v) [v, b, g] = [more, since[p], first[p]];
          }
          newCost[p] = v;
          newSince[p] = b;
          newFirst[p] = g;
          if (v < part[w - lo]) [part[w - lo], partSince[w - lo], partFirst[w - lo]] = [v, b, g];
        }
        if (newCost[a + n] < e) [e, s, f] = [newCost[a + n], newSince[a + n], newFirst[a + n]];
      }
      if (start + missed[w] < e) [e, s, f] = [start + missed[w], h, from];
      const extra = c >= 0 ? end[w] + EXTRA * GAP[c] : Infinity;
      row.began[w - lo] = extra < e ? -1 : h - s;
      if (!(extra < e)) endFirst[w] = f;
      end[w] = start = Math.min(e, extra);
      from = endFirst[w];
      if (start < skip) [skip, skipped] = [start, w];
      skip += EACH;
    }
    if (c >= 0) this.goBack(row, part, partSince, partFirst);
    this.rows.push(row);
    [this.cost, this.newCost, this.since, this.newSince, this.first, this.newFirst] = [newCost, cost, newSince, since, newFirst, first];
  }

  /** From anywhere in a word the reader may go back to the beginning of an earlier one, or of the same one. Not to before they began. */
  goBack(row, part, partSince, partFirst) {
    const { sounds, cells, newCost, newSince, newFirst, end, endFirst, from: lo, to: hi } = this;
    const h = this.rows.length;
    for (let w = lo; w < hi; w++) {
      let least = Infinity;
      let x = w;
      let broken = 0;
      let first = 0;
      for (let v = w; v < Math.min(hi, w + FAR); v++) {
        if (end[v] < least && endFirst[v] <= w) [least, x, broken, first] = [end[v], v, 0, endFirst[v]];
        if (part[v - lo] < least && partFirst[v - lo] <= w) [least, x, broken, first] = [part[v - lo], v, h - partSince[v - lo], partFirst[v - lo]];
      }
      const back = least + BACK;
      if (back >= newCost[cells[w][0][0]]) continue;
      row.came[w - lo] = x - w;
      row.broken[w - lo] = broken;
      for (const [a, n] of cells[w]) {
        newCost[a] = back;
        newSince[a] = h;
        newFirst[a] = first;
        for (let p = a + 1; p <= a + n && newCost[p - 1] + GAP[sounds[p - 1]] < newCost[p]; p++) {
          newCost[p] = newCost[p - 1] + GAP[sounds[p - 1]];
          newSince[p] = h;
          newFirst[p] = first;
        }
      }
    }
  }

  /**
   * The words of a recitation that is over. Who goes back reads on at least to where they were. When one ends before that,
   * its last words are more likely wrong ones, or those of a similar ayah: "fahum lā yuʾminūn" for "fahum lā yubṣirūn".
   */
  whole() {
    const path = this.path();
    const at = path.at(-1)?.w;
    const top = path.reduce((m, v) => (v.part ? m : Math.max(m, v.w)), -1);
    const again = path.slice(path.findIndex((v) => !v.part && v.w === top) + 1); // everything since the reader first got that far
    if (top - at <= NEARBY && again.every((v) => v.part || (v.to > v.from && this.off(v.w, this.heard.slice(v.from, v.to)) <= SAME))) return path;
    let on = at;
    let least = this.end[at] + SIMILAR;
    for (let w = top + 1; w < this.to; w++) if (this.end[w] < least) [on, least] = [w, this.end[w]];
    return on === at ? path : this.path(on);
  }

  /** The words in the order they were said, until word `at`: [{ w, from, to, part: broken off }]. Nothing between from and to: left out. */
  path(at = this.at) {
    const out = [];
    for (let w = at, h = this.rows.length - 1; w >= 0; ) {
      let row = this.rows[h];
      while (row.began[w - row.lo] < 0) row = this.rows[--h]; // sounds that belong to no word
      let s = h - row.began[w - row.lo];
      out.push({ w, from: s, to: h });
      // How the reader came to the beginning of this word.
      for (;;) {
        row = this.rows[s];
        const came = row.came[w - row.lo];
        const broken = row.broken[w - row.lo];
        w += came === NONE ? -1 : came;
        h = s;
        if (came === NONE || !broken) break;
        out.push({ w, from: s - broken, to: s, part: true });
        s -= broken;
      }
    }
    return out.reverse();
  }
}

const readings = new WeakMap();
/** The reading these sounds go on from, or a new one. */
function readingOf(words, heard) {
  const all = readings.get(words) ?? readings.set(words, []).get(words);
  let r = all.reduce((best, x) => (heard.startsWith(x.heard) && !(best?.heard.length >= x.heard.length) ? x : best), null);
  if (!r) {
    all.push((r = new Reading(words)));
    if (all.length > 3) all.shift();
  }
  r.hear(heard);
  return r;
}

/**
 * words: [{ key, forms: [legal pronunciations] }] in reading order; heard: sounds in order.
 * done: the reader has stopped, so judge up to the last word heard.
 * Returns { words: [{ key, state, off, from, to, heard, last, next, settled }], extras: [{ after, heard, from, to, again, back }], now: the word being said }.
 * last, next: where what was said before this word ended, and where what was said after it began, if that counts. extras: sounds that belong
 * to no word; again: they look like the reader starting over, back: the reader went back after them. begin: which word the reader began with.
 */
export function compare(words, heard, { done = false } = {}) {
  const all = fold(heard);
  const H = all.slice(0, untilClosing(all, done));
  const reading = readingOf(words, H);
  const { forms } = reading;
  const path = done ? reading.whole() : reading.path();
  for (const v of path) v.off = v.to > v.from ? reading.off(v.w, H.slice(v.from, v.to)) : 1;
  // No Arabic word begins with a vowel. One heard after a word is its ending, and a wrong one: the cheapest reading above
  // is the word without an ending, as before a pause, and then a stray vowel.
  path.forEach((v, t) => {
    let n = t + 1;
    while (n < path.length && path[n].to <= path[n].from) n++;
    const next = path[n];
    while (v.to > v.from && VOWELS.has(H[v.to]) && (!next || v.to < next.from || next.to > v.to + 1)) {
      v.to++;
      for (let k = t + 1; k < path.length && path[k].from < v.to; k++) (path[k].from = v.to), (path[k].to = Math.max(path[k].to, v.to));
    }
  });
  // A legal word and then "wa" or "fa": those belong to what comes next.
  for (const v of path) {
    const said = H.slice(v.from, v.to);
    if (/[وف]a$/.test(said) && !forms[v.w].includes(said) && forms[v.w].includes(said.slice(0, -2))) v.to -= 2;
  }
  // The last time each word was said in full counts. Not right after going back, when it was said as well before: then those
  // are the sounds that made the reader go back. In "a b c x, b c d" x isn't a wrong a, it's a wrong d.
  const top = path.reduce((m, v) => (v.part ? m : Math.max(m, v.w)), -1);
  const chosen = new Array(top + 1).fill(-1);
  let back = false;
  path.forEach((v, t) => {
    back ||= t > 0 && path[t - 1].w >= v.w;
    if (v.part || v.w > top) return;
    const old = path[chosen[v.w]];
    const before = old?.to > old?.from;
    const same = old?.off === v.off && path[t - 1].w === v.w; // twice in a row
    if (before && !same && (v.to === v.from || (back && old.off <= v.off))) {
      if (old.off === v.off) back = false;
      return;
    }
    back = false;
    chosen[v.w] = t;
  });
  /** Whether what was said after entry t counts as well, or was a slip that made the reader go back. */
  const goesOn = (t) => {
    let n = t + 1;
    while (path[n + 1]?.w === path[n]?.w && path[n]) n++; // begun twice
    return !path[n] || (path[n].w > path[t].w && chosen[path[n].w] === n);
  };
  const safe = done ? path.length : path.length - 2; // the newest words can still change as more is heard
  const out = new Array(top + 1);
  for (let i = top; i >= 0; i--) {
    const t = chosen[i];
    const v = path[t] ?? { off: 1, from: out[i + 1]?.from ?? H.length, to: out[i + 1]?.from ?? H.length };
    const said = H.slice(v.from, v.to);
    out[i] = { key: words[i].key, state: !said ? "missed" : v.off > LIMIT ? "wrong" : "said", off: v.off, from: v.from, to: v.to, heard: said, last: t < 0 ? v.from : (path[t - 1]?.to ?? 0), next: t < 0 || !goesOn(t) ? v.to : (path[t + 1]?.from ?? H.length), settled: t < 0 ? (out[i + 1]?.settled ?? done) : t < safe };
  }
  const extras = [];
  out.forEach((word, i) => {
    // Up to the next word that counts. When the reader went back in between, that is the slip and the words said again.
    const on = word.next > word.to ? word.next : (out.slice(i + 1).find((w) => w.to > w.from)?.from ?? word.to);
    const extra = H.slice(word.to, Math.max(word.to, on));
    if (weight(extra) >= 1.5) extras.push({ after: word.key, heard: extra, from: word.to, to: on, again: repeats(extra, forms, i) || (on !== word.next && endsWith(extra, forms, i)), back: on !== word.next });
  });
  return { words: out, extras: done ? extras : extras.filter((e) => out.find((o) => o.key === e.after)?.settled), now: words[path.at(-1)?.w]?.key ?? null, begin: path[0]?.w ?? 0, path };
}
