// Words of an ayah in a recording in which the reciter may go back over some of them. gcc -O3 -march=native -shared -fPIC -o back.so back.c
#include <stdlib.h>
#include <string.h>
#include <math.h>
// lp: T x V log chances, blank 0. F forms: word[f], off[f]..off[f+1] tokens in tok, pen[f] what using it costs. Words 0..W-1 in order; going back costs `back`.
// out: triples word, form, first frame, last frame, for every word said. at: frames of the sounds. returns how many, or -1
int align(const float *lp, int T, int V, int W, int F, const int *word, const int *off, const int *tok, const float *pen, float back, int *out, int cap, double *score) {
  int N = off[F];
  const float BAD = -1e30f;
  float *S = malloc(N * 4), *B = malloc(N * 4), *S2 = malloc(N * 4), *B2 = malloc(N * 4);
  unsigned char *bs = malloc((size_t)T * N), *bb = malloc((size_t)T * N);
  int *en = malloc((size_t)T * F * 4);          // where the form was entered from: state index, *2+1 when from its blank, -1 the start
  float *XB = malloc(W * 4); int *xb = malloc(W * 4);     // best end of every word: after a blank
  float *XS = malloc(W * 4 * 2); int *xs = malloc(W * 4 * 2); // on its last sound, the best two with different sounds
  for (int i = 0; i < N; i++) S[i] = B[i] = BAD;
  float lead = 0;                                // only silence so far
  for (int t = 0; t < T; t++) {
    const float *l = lp + (size_t)t * V;
    for (int w = 0; w < W; w++) { XB[w] = BAD; xb[w] = -2; XS[2 * w] = XS[2 * w + 1] = BAD; xs[2 * w] = xs[2 * w + 1] = -2; }
    for (int f = 0; f < F; f++) {
      int e = off[f + 1] - 1, w = word[f];
      if (B[e] > XB[w]) { XB[w] = B[e]; xb[w] = e; }
      if (S[e] > XS[2 * w]) { if (xs[2 * w] >= 0 && tok[xs[2 * w]] != tok[e]) { XS[2 * w + 1] = XS[2 * w]; xs[2 * w + 1] = xs[2 * w]; } XS[2 * w] = S[e]; xs[2 * w] = e; }
      else if (xs[2 * w] >= 0 && tok[xs[2 * w]] != tok[e] && S[e] > XS[2 * w + 1]) { XS[2 * w + 1] = S[e]; xs[2 * w + 1] = e; }
    }
    // the best way to come to word w from w or later
    for (int f = 0; f < F; f++) {
      int a = off[f], e = off[f + 1], w = word[f];
      float best = BAD; int from = -2;
      if (w == 0) { best = lead; from = -1; }
      for (int v = (w ? w - 1 : 0); v < W; v++) {
        float p = v == w - 1 ? 0 : back;
        if (XB[v] - p > best) { best = XB[v] - p; from = xb[v] * 2 + 1; }
        int k = xs[2 * v] >= 0 && tok[xs[2 * v]] != tok[a] ? 2 * v : 2 * v + 1;
        if (xs[k] >= 0 && XS[k] - p > best) { best = XS[k] - p; from = xs[k] * 2; }
      }
      best -= pen[f];
      for (int i = a; i < e; i++) {
        float x = S[i], y; unsigned char c = 0;
        if (i == a) { if (best > x) { x = best; c = 3; } }
        else {
          if (B[i - 1] > x) { x = B[i - 1]; c = 2; }
          if (tok[i - 1] != tok[i] && S[i - 1] > x) { x = S[i - 1]; c = 1; }
        }
        S2[i] = x + l[tok[i]]; bs[(size_t)t * N + i] = c;
        y = B[i]; c = 0; if (S[i] > y) { y = S[i]; c = 1; }
        B2[i] = y + l[0]; bb[(size_t)t * N + i] = c;
      }
      en[(size_t)t * F + f] = from;
    }
    lead += l[0];
    float *q = S; S = S2; S2 = q; q = B; B = B2; B2 = q;
  }
  float best = BAD; int st = -1, bl = 0;
  for (int f = 0; f < F; f++) if (word[f] == W - 1) { int e = off[f + 1] - 1; if (S[e] > best) { best = S[e]; st = e; bl = 0; } if (B[e] > best) { best = B[e]; st = e; bl = 1; } }
  *score = best;
  int n = 0, *form = malloc(N * 4);
  for (int f = 0; f < F; f++) for (int i = off[f]; i < off[f + 1]; i++) form[i] = f;
  if (st >= 0 && best > -1e29f) {
    int last = -1;
    for (int t = T - 1; t >= 0; t--) {
      int f = form[st];
      if (bl) { if (bb[(size_t)t * N + st]) bl = 0; continue; }
      if (last < 0) last = t;
      unsigned char c = bs[(size_t)t * N + st];
      if (c == 1) st--; else if (c == 2) { st--; bl = 1; }
      else if (c == 3) {
        if (n < cap) { out[4 * n] = word[f]; out[4 * n + 1] = f; out[4 * n + 2] = t; out[4 * n + 3] = last; n++; }
        last = -1;
        int g = en[(size_t)t * F + f]; if (g < 0) break;
        st = g >> 1; bl = g & 1;
      }
    }
  } else n = -1;
  free(S); free(B); free(S2); free(B2); free(bs); free(bb); free(en); free(XB); free(xb); free(XS); free(xs); free(form);
  return n;
}
