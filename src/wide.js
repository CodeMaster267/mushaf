/**
 * Hears a recitation with the voice model that listens ahead. What comes after a sound says as much about it as what came
 * before, so it hears better than the model that follows the reader, but it answers some seconds later. It hears the
 * recitation in stretches, each with some of what lies before and after it.
 */
import { Fbank } from "../node_modules/@tilawa/core/dist/runtime/fbank.js";

const BANDS = 80;
const STEP = 4; // one answer for every 4 rows of sound, 40 ms
// In answers:
const STRETCH = 125; // 5 s at a time
const BEFORE = 100; // with the 4 s before it
const AFTER = 33; // and the 1.3 s after it
const TAIL = new Float32Array(8000); // half a second of silence, so that the last sound ends

/**
 * tokens: the sounds the model knows, in order. backend: runs the model. stretch: how much it hears at a time; Infinity:
 * everything in one go, at the end. Has the methods of the engine's own listener.
 */
export function createWideListener(tokens, backend, stretch = STRETCH) {
  const names = ["", ...tokens];
  const silent = names.indexOf("§"); // a breath or a cough
  const size = names.length;
  const fbank = new Fbank();
  let rows = []; // rows of sound that may still be needed
  let first = 0; // answers whose rows are gone
  let done = 0; // answers given
  let last = { token: 0, start: 0 };

  /** The model's answers from `done` up to `to`, as evidence. */
  async function hear(to, closing) {
    const from = Math.max(first, done - BEFORE);
    const x = rows.slice((from - first) * STEP, closing ? undefined : (to + AFTER - first) * STEP + 8);
    const data = new Float32Array(x.length * BANDS);
    x.forEach((row, i) => data.set(row, i * BANDS));
    const out = await backend.run({ feats: { type: "float32", data, dims: [1, x.length, BANDS] } });
    const log = out.phonemes.data;
    const ids = [];
    const probs = [];
    const phonemes = [];
    for (let t = done; t < to; t++) {
      const at = (t - from) * size;
      let best = 0;
      for (let v = 0; v < size; v++) {
        if (log[at + v] > log[at + best]) best = v;
        ids.push(v);
        probs.push(Math.exp(log[at + v]));
      }
      if (best === silent) best = 0;
      if (best === last.token) continue;
      if (last.token) phonemes.push({ p: names[last.token], start: last.start, end: t - 1 });
      last = { token: best, start: t };
    }
    if (closing && last.token) phonemes.push({ p: names[last.token], start: last.start, end: to - 1 });
    const evidence = { frameMs: 40, phonemes, posteriors: { k: size, startFrame: done, nFrames: to - done, ids, probs } };
    done = to;
    const gone = Math.max(0, done - BEFORE - first);
    rows = rows.slice(gone * STEP);
    first += gone;
    return { evidence };
  }

  return {
    async pushAudio(pcm) {
      for (const row of fbank.push(pcm)) rows.push(row);
      const out = [];
      while ((first + rows.length / STEP) - done >= stretch + AFTER + 2) out.push(await hear(done + stretch, false));
      return out;
    },
    async end() {
      if (!done && !rows.length) return [];
      for (const row of fbank.push(TAIL)) rows.push(row);
      const all = first + Math.floor(rows.length / STEP) - 1;
      return all > done ? [await hear(all, true)] : [];
    },
  };
}
