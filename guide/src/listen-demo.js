// Stands in for the listener in the practice copy: a made-up recitation that skips one word and is unsure of another. No microphone, no download.
import { Passage } from "../../app/src/recite/passage.js";
export { describe } from "../../app/src/recite/passage.js";
const SKIP = 7, UNSURE = 16;
export function recite({ start, layout, first, count, page, onLive, onLevel, onChange }) {
  const p = new Passage(layout, () => [], start); let next = first, n = 0, timer, over = false;
  const more = async () => { while (p.wantsMore && next <= count) p.add(await page(next++)); };
  p.hear = (done) => { // the same shape as a real check
    p.at = Math.min(n, p.words.length) - 1;
    p.now = p.words.slice(0, p.at + 1).map((word) => { const kind = word.i === SKIP ? "missed" : word.i === UNSURE ? "maybe" : null; return { word, said: kind !== "missed", settled: true, kind, slip: kind === "maybe" && { kind: "vowel", unsure: true }, sure: done || p.at > word.i, from: 0, to: 0 }; });
  };
  more().then(() => { if (over) return; onLive(); timer = setInterval(async () => { n++; onLevel(-50 + Math.random() * 40); p.hear(); onChange(p); await more(); }, 430); });
  return { async stop() { over = true; clearInterval(timer); if (!n) return null; p.hear(true); return p; } };
}
