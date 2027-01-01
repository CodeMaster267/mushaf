/**
 * Words that trip the voice model. Some words it mishears even when a master reciter says them, always in the same way. A
 * slip there needs that much more evidence. The file was made by listening to good reciters say the whole Quran: for every
 * word, in the order of the engine's reference, and every kind of change half a byte, how much more.
 */
import model from "./model.json";
import { KINDS } from "./verdict.js";

/** A function that says for the n-th word of the Quran how much more evidence each kind of mistake needs there. */
export async function loadHard() {
  const r = await fetch(`model/hard.bin?${model.version}`);
  if (!r.ok) throw new Error(`${r.status} fetching the list of hard words`);
  const b = new Uint8Array(await r.arrayBuffer());
  const at = (i) => (b[i >> 1] >> (4 * (i & 1))) & 15;
  return (n) => Object.fromEntries(KINDS.map((kind, k) => [kind, at(n * KINDS.length + k)]));
}
