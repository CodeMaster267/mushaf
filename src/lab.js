import { createTilawa } from "@tilawa/core/web";
let t;
window.heard = async (surah, from, to, urls) => {
  t ??= await createTilawa({ reference: await (await fetch("ref.json")).json(), wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true });
  const ctx = new OfflineAudioContext(1, 16000, 16000);
  const s = t.startMemorization({ surah, fromAyah: from, toAyah: to }, { confirm: { after: "next-word" } });
  const marks = [];
  s.subscribe((e) => e.type === "checker" && marks.push([e.state, e.errorClass, e.location.ayah, e.location.word]));
  for (const u of urls) {
    const b = await ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
    await s.pushAudio(b.getChannelData(0), b.sampleRate);
    await s.pushAudio(new Float32Array(6400), 16000);
  }
  await s.end();
  const ph = s.evidence().flatMap((e) => e.phonemes);
  const out = { surah, from, to, p: ph.map((x) => x.p).join(""), c: ph.map((x) => Math.round(x.conf * 9)).join(""), marks: marks.filter((m) => m[0] === "confirmed") };
  s.dispose();
  return out;
};
