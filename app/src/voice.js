// Recite a few words and find the ayah.
import { load } from "./recite/engine.js";
/** prepared: the microphone, from mic.js, opened in the tap. */
export function listen({ prepared, onStatus, onFound, onError, onLevel }) {
  let mic, over = false, seen = new Map();
  const stop = async () => { if (over) return; over = true; try { mic ? await mic.stop() : prepared.release(); } catch {} };
  (async () => {
    try {
      const { tilawa } = await load((t) => !over && onStatus(t));
      if (over) return;
      const session = tilawa.startFreeRecitation();
      session.subscribe((e) => {
        if (over || e.type !== "position" || !e.observed?.[0]) return;
        const { surah, ayah } = e.observed[0].word, k = surah * 1000 + ayah;
        const n = (seen.get(k) || 0) + 1; seen.set(k, n);
        if (e.state === "locked" && n >= 2) { stop(); onFound(surah, ayah); }
      });
      onStatus("Starting the microphone"); await prepared.heard((t) => !over && onStatus(t)); if (over) return; const { context, stream, release } = prepared;
      mic = await tilawa.listen(session, { prepared: { context, stream, release }, onLevel, onError: (e) => { stop(); onError(e); } });
      if (over) { await mic.stop(); return; }
      onStatus("Listening. Recite any ayah.");
    } catch (e) { if (!over) { over = true; try { prepared.release(); } catch {} onError(e); } }
  })();
  return stop;
}
