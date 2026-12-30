// Recite a few words and find the ayah. The listening model runs on the phone; nothing is sent anywhere.
import { createTilawa, prepareMicrophone } from "@tilawa/core/web";
let tilawa;
export function listen({ onStatus, onFound, onError, onLevel }) {
  const prepared = prepareMicrophone(); // has to happen inside the tap on iPhone
  let mic, over = false, seen = new Map();
  const stop = async () => { if (over) return; over = true; try { mic ? await mic.stop() : prepared.release(); } catch {} };
  (async () => {
    try {
      if (!tilawa) {
        onStatus("Getting ready");
        tilawa = await createTilawa({
          reference: await (await fetch("ref.json")).json(), wasmPaths: new URL("ort/", location.href).href, telemetry: false,
          onProgress: (p) => !over && onStatus(p.stage === "model" && !p.fromCache ? `Downloading the listener, once only: ${Math.round(p.fraction * 100)}%` : "Getting ready"),
        });
      }
      if (over) return;
      const session = tilawa.startFreeRecitation();
      session.subscribe((e) => {
        if (over || e.type !== "position" || !e.observed?.[0]) return;
        const { surah, ayah } = e.observed[0].word, k = surah * 1000 + ayah;
        const n = (seen.get(k) || 0) + 1; seen.set(k, n);
        if (e.state === "locked" && n >= 2) { stop(); onFound(surah, ayah); }
      });
      mic = await tilawa.listen(session, { prepared, onLevel, onError: (e) => { stop(); onError(e); } });
      if (over) { await mic.stop(); return; }
      onStatus("Listening. Recite any ayah.");
    } catch (e) { if (!over) { over = true; try { prepared.release(); } catch {} onError(e); } }
  })();
  return stop;
}
