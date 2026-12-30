// The listener, shared by "Jump by voice" and "Recite". It runs on the phone, downloads once, and sends nothing anywhere.
import { createTilawa, prepareMicrophone } from "@tilawa/core/web";
import { loadReferenceIndex } from "@tilawa/core";
let ready, say, ref;
/** Every word's legal pronunciations, by "surah:ayah:word". */
export const reference = () => (ref ??= (async () => {
  const asset = await (await fetch("ref.json")).json(), index = loadReferenceIndex(asset), at = new Map(index.words.map((w, i) => [`${w.surah}:${w.ayah}:${w.word}`, i]));
  return { asset, tokens: asset.inventory.compact_tokens, forms: (key) => index.wordForms[at.get(key)] };
})().catch((e) => { ref = null; throw e; }));
export const prepare = prepareMicrophone; // has to be called inside the tap on iPhone
export function load(onStatus) {
  say = onStatus; say("Getting ready");
  return (ready ??= (async () => {
    const { asset, tokens, forms } = await reference();
    const tilawa = await createTilawa({
      reference: asset, wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true,
      onProgress: (p) => say(p.stage === "model" && !p.fromCache ? `Downloading the listener, once only: ${Math.round(p.fraction * 100)}%` : "Getting ready"),
    });
    return { tilawa, tokens, forms };
  })().catch((e) => { ready = null; throw e; }));
}
