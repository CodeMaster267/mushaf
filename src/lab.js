import { loadReferenceIndex } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/web";
import { compare, distance, fold, weight } from "./compare.js";

let seed = 11;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const asset = () => fetch("ref.json").then((r) => r.json());
const make = async (reference) => createTilawa({ reference, wasmPaths: new URL("ort/", location.href).href, telemetry: false, recordEvidence: true });

window.heard = async (t, surah, from, to, urls) => {
  const ctx = new OfflineAudioContext(1, 16000, 16000);
  const s = t.startMemorization({ surah, fromAyah: from, toAyah: to }, { confirm: { after: "next-word" } });
  const marks = [];
  s.subscribe((e) => e.type === "checker" && e.state === "confirmed" && marks.push(e.location.ayah + ":" + e.location.word));
  for (const u of urls) {
    const b = await ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
    await s.pushAudio(b.getChannelData(0), b.sampleRate);
    await s.pushAudio(new Float32Array(6400), 16000);
  }
  await s.end();
  const p = s.evidence().flatMap((e) => e.phonemes).map((x) => x.p).join("");
  s.dispose();
  return { surah, from, to, p, marks };
};
window.make = make;
window.asset = asset;

const wordsOf = (ix, r) => ix.words.flatMap((w, i) => (w.surah === r.surah && w.ayah >= r.from && w.ayah <= r.to ? [{ key: `${w.ayah}:${w.word}`, forms: ix.wordForms[i] }] : []));
const apart = (a, b) => Math.min(...a.map((f) => distance(fold(f), fold(b)) / Math.max(weight(fold(f)), 1.6)));

/** Marks on correct recitation, and how often a word that differs from the expected one is caught. */
window.evaluate = async (R) => {
  const ix = loadReferenceIndex(await asset());
  const out = {};
  for (const level of ["normal", "strict"])
    for (const noisy of [0, 1]) {
      const n = { words: 0, falseMarks: 0, different: 0, differentCaught: 0, similar: 0, similarCaught: 0, neighbours: 0, dropped: 0, droppedCaught: 0, falseList: [] };
      for (const r of R.filter((x) => !!x.noisy === !!noisy)) {
        const W = wordsOf(ix, r);
        const c = compare(W, r.p, { level, done: true });
        n.words += W.length;
        const bad = c.words.filter((w) => w.state !== "said");
        n.falseMarks += bad.length + c.extras.length + W.length - c.words.length;
        n.falseList.push(...bad.map((w) => `${r.r?.slice(0, 5)} ${r.surah}:${w.key} ${w.state} ${w.heard}`), ...c.extras.map((e) => `${r.r?.slice(0, 5)} extra ${r.surah}:${e.after} ${e.heard}`));
        for (let k = 1; k < W.length; k += 2)
          for (const kind of ["different", "similar"]) {
            let f;
            for (let i = 0; i < 4000 && !f; i++) {
              const j = Math.floor(rnd() * ix.words.length);
              const d = apart(ix.wordForms[j], W[k].forms[0]);
              if (kind === "different" ? d > 0.55 : d > 0.2 && d < 0.5) f = ix.wordForms[j];
            }
            if (!f) continue;
            const x = compare(W.map((w, i) => (i === k ? { ...w, forms: f } : w)), r.p, { level, done: true });
            n[kind]++;
            if ((x.words.find((w) => w.key === W[k].key)?.state ?? "missed") !== "said") n[kind + "Caught"]++;
            if (kind === "different") n.neighbours += x.words.filter((w, i) => i !== k && w.state !== "said").length - bad.length;
          }
      }
      out[`${level}${noisy ? " phone-like" : " clean"}`] = n;
    }
  return out;
};

/** The same recordings against a passage where every sixth word was replaced, for Tilawa's own checker. */
window.swapped = async (passages) => {
  const a = await asset();
  const ix = loadReferenceIndex(a);
  const at = [];
  for (const [s, from, to] of passages) {
    let k = 0;
    for (const row of a.packedAyahs)
      if (row[0] === s && row[1] >= from && row[1] <= to) {
        row[2] = row[2].slice();
        row[2].forEach((d, i) => {
          if (++k % 6 || i === row[2].length - 1) return;
          let j;
          do j = Math.floor(rnd() * a.dict.length);
          while (apart([a.dict[j][1]], a.dict[d][1]) <= 0.55);
          row[2][i] = j;
          at.push(`${s}:${row[1]}:${i + 1}`);
        });
      }
  }
  return { t: await make(a), at, ix: loadReferenceIndex(a) };
};
window.compareWith = (ix, r, level) => compare(wordsOf(ix, r), r.p, { level, done: true });
