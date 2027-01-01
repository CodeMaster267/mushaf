/**
 * How well a row of sounds fits a stretch of what the voice model heard, and how much better or worse it would fit with
 * one sound changed, left out or put in. All those questions share one forward and one backward pass, so asking about
 * every possible slip of a word costs hardly more than asking about the word itself.
 */
export class Fit {
  /** rows: for every 40 ms the chance of each sound (0: none). labels: the sounds, as ids. */
  constructor(rows, labels) {
    const T = rows.length, L = labels.length, S = 2 * L + 1;
    this.rows = rows;
    this.labels = labels;
    this.T = T;
    this.S = S;
    const A = (this.A = new Float64Array(T * S)); // A[t, s]: ways to be at s after frame t, scaled
    const B = (this.B = new Float64Array(T * S)); // B[t, s]: ways to go on from there to the end, scaled
    const c = (this.c = new Float64Array(T));
    let log = 0;
    for (let t = 0; t < T; t++) {
      const p = rows[t], a = t * S, b = a - S;
      let sum = 0;
      if (!t) {
        A[0] = p[0];
        if (L) A[1] = p[labels[0]];
        sum = A[0] + (L ? A[1] : 0);
      } else {
        for (let s = 0; s < S; s++) {
          let v = A[b + s];
          if (s) v += A[b + s - 1];
          if (s & 1) {
            const k = s >> 1;
            if (k && labels[k] !== labels[k - 1]) v += A[b + s - 2];
            v *= p[labels[k]];
          } else v *= p[0];
          A[a + s] = v;
          sum += v;
        }
      }
      if (!(sum > 0)) sum = 1e-300;
      c[t] = sum;
      log += Math.log(sum);
      for (let s = 0; s < S; s++) A[a + s] /= sum;
    }
    const e = (T - 1) * S;
    B[e + S - 1] = 1;
    if (S > 1) B[e + S - 2] = 1;
    for (let t = T - 2; t >= 0; t--) {
      const p = rows[t + 1], a = t * S, n = a + S, d = c[t + 1];
      for (let s = S - 1; s >= 0; s--) {
        const own = s & 1 ? p[labels[s >> 1]] : p[0];
        let v = own * B[n + s];
        if (s + 1 < S) v += (s & 1 ? p[0] : p[labels[(s + 1) >> 1]]) * B[n + s + 1];
        if (s & 1 && s + 2 < S && labels[s >> 1] !== labels[(s + 2) >> 1]) v += p[labels[(s + 2) >> 1]] * B[n + s + 2];
        B[a + s] = v / d;
      }
    }
    this.scale = log;
    /** log chance of the labels as they are */
    this.log = log + Math.log(Math.max(1e-300, A[e + S - 1] + (S > 1 ? A[e + S - 2] : 0)));
  }

  /** The labels before state `i` as they are, then x, then the labels from state `o` on. i: blank before x, o: blank after x. */
  #through(x, i, o) {
    const { A, B, c, rows, labels, T, S } = this;
    const before = i > 0 && labels[(i - 1) >> 1] !== x ? i - 1 : -1;
    const after = o + 1 < S && labels[(o + 1) >> 1] !== x ? labels[(o + 1) >> 1] : -1;
    let a = i === 0 ? rows[0][x] / c[0] : 0;
    let sum = 0;
    for (let t = 0; t < T; t++) {
      if (t) {
        const b = (t - 1) * S;
        a = ((a + A[b + i] + (before < 0 ? 0 : A[b + before])) * rows[t][x]) / c[t];
      }
      if (t < T - 1) {
        const n = (t + 1) * S, p = rows[t + 1];
        sum += (a * (p[0] * B[n + o] + (after < 0 ? 0 : p[after] * B[n + o + 1]))) / c[t + 1];
      } else if (o === S - 1) sum += a;
    }
    return this.scale + Math.log(Math.max(1e-300, sum));
  }

  /** log chance with label j changed into x */
  put(j, x) {
    return this.#through(x, 2 * j, 2 * j + 2);
  }
  /** log chance with x put in before label j (j may be the number of labels: at the end) */
  add(j, x) {
    return this.#through(x, 2 * j, 2 * j);
  }
  /** log chance without label j */
  drop(j) {
    const { A, B, c, rows, labels, T, S } = this;
    const L = labels.length, i = 2 * j;
    if (j === L - 1) {
      const e = (T - 1) * S;
      return this.scale + Math.log(Math.max(1e-300, A[e + i] + (i ? A[e + i - 1] : 0)));
    }
    const x = labels[j + 1], skip = i > 0 && labels[j - 1] !== x;
    let sum = j === 0 ? (rows[0][x] / c[0]) * B[i + 3] : 0;
    for (let t = 0; t < T - 1; t++) {
      const a = t * S;
      sum += ((A[a + i] + (skip ? A[a + i - 1] : 0)) * rows[t + 1][x] * B[a + S + i + 3]) / c[t + 1];
    }
    return this.scale + Math.log(Math.max(1e-300, sum));
  }
}
