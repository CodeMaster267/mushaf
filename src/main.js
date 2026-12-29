import { createTilawa, prepareMicrophone, decodeWav } from "@tilawa/core/web";
import surahNames from "./surahs.json";

const $ = (id) => document.getElementById(id);
const key = (r) => `${r.surah}:${r.ayah}:${r.word}`;
const LABEL = { wrong_word: ["wrong", "Wrong word"], omitted_word: ["missed", "Missed word"], skipped_passage: ["missed", "Skipped from here"], added_word: ["added", "Extra word near here"] };

let ref; // Quran reference: verbatim Tanzil words, numbered the way the engine numbers them
let ayahs = new Map(); // "surah:ayah" -> [words]
let tilawa;
let run = null; // { session, mic, stopped }
let said = new Set();
let marks = new Map(); // mistake id -> checker event
let order = []; // word keys of the passage, in reading order
let now = null;

const status = (t) => ($("status").textContent = t);
function fail(e) {
  console.error(e);
  const denied = e?.name === "MicrophoneError" && e.reason === "denied";
  $("error").textContent = denied
    ? "The microphone was blocked. Allow it for this site in your browser settings, then tap Start again."
    : `Something went wrong: ${e?.message ?? e}`;
  $("error").hidden = false;
}

function passage() {
  return { surah: +$("surah").value, fromAyah: +$("from").value, toAyah: +$("to").value };
}

function fillAyahs(from = 1, to) {
  const n = surahNames[$("surah").value - 1].ayahs;
  for (const id of ["from", "to"]) $(id).replaceChildren(...Array.from({ length: n }, (_, i) => new Option(i + 1, i + 1)));
  $("from").value = from;
  $("to").value = to ?? Math.min(n, 7);
}

function drawPassage() {
  said.clear();
  marks.clear();
  order = [];
  now = null;
  const p = passage();
  const box = $("text");
  box.replaceChildren();
  for (let a = p.fromAyah; a <= p.toAyah; a++) {
    ayahs.get(`${p.surah}:${a}`).forEach((w, i) => {
      const s = document.createElement("span");
      s.className = "w";
      s.dataset.k = `${p.surah}:${a}:${i + 1}`;
      s.textContent = w;
      order.push(s.dataset.k);
      box.append(s, " ");
    });
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = `﴿${a.toLocaleString("ar-EG")}﴾`;
    box.append(n, " ");
  }
  paint();
}

/** A skipped passage names only its first word, so mark on from there up to the next word that was said. */
function wordsOf(e) {
  const k = key(e.location);
  if (e.errorClass !== "skipped_passage") return [k];
  const out = [];
  for (let i = order.indexOf(k); i >= 0 && i < order.length && !(out.length && said.has(order[i])); i++) out.push(order[i]);
  return out;
}

function paint() {
  const cls = new Map();
  for (const e of marks.values()) for (const k of wordsOf(e)) cls.set(k, LABEL[e.errorClass][0]);
  for (const s of $("text").querySelectorAll(".w")) {
    const k = s.dataset.k;
    s.className = `w ${cls.get(k) ?? (said.has(k) ? "said" : "")}${k === now ? " now" : ""}`;
  }
  const list = [...marks.values()].sort((a, b) => order.indexOf(key(a.location)) - order.indexOf(key(b.location)));
  $("count").textContent = `Mistakes: ${list.length}`;
  $("list").replaceChildren(
    ...list.map((e) => {
      const [c, label] = LABEL[e.errorClass];
      const li = document.createElement("li");
      li.className = c;
      const left = document.createElement("span");
      const b = document.createElement("b");
      b.textContent = label;
      const small = document.createElement("small");
      small.textContent = `Ayah ${e.location.ayah}, word ${e.location.word}`;
      left.append(b, small);
      const word = document.createElement("bdi");
      word.lang = "ar";
      word.textContent = ayahs.get(`${e.location.surah}:${e.location.ayah}`)?.[e.location.word - 1] ?? "";
      li.append(left, word);
      return li;
    }),
  );
}

export function onEvent(e) {
  if (e.type === "position" && e.state === "locked" && e.observed[0]) {
    for (const w of e.withdrawn ?? []) said.delete(key(w));
    const { span, word } = e.observed[0];
    const a = order.indexOf(key(span.start));
    const b = order.indexOf(key(word));
    if (b >= 0) {
      for (let i = Math.max(a, 0); i <= b; i++) said.add(order[i]);
      if (now !== order[b]) {
        now = order[b];
        document.querySelector(`[data-k="${now}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
    paint();
  } else if (e.type === "checker" && LABEL[e.errorClass]) {
    // "due" is a missed word the reader has gone past. It is taken down again if they go back and say it.
    if (e.state === "confirmed" || (e.state === "suspected" && e.due)) marks.set(e.id, e);
    else if (e.state !== "suspected") marks.delete(e.id);
    paint();
  }
}

async function load() {
  if (tilawa) return;
  tilawa = await createTilawa({
    reference: ref,
    wasmPaths: new URL("ort/", location.href).href,
    telemetry: false,
    onProgress: (p) => status(p.stage === "model" && !p.fromCache ? `Downloading the voice model, once only: ${Math.round(p.fraction * 100)}%` : "Getting ready…"),
  });
}

function lock(on) {
  for (const id of ["surah", "from", "to", "sample"]) $(id).disabled = on;
}

function begin() {
  $("error").hidden = true;
  lock(true);
  drawPassage();
}

function newSession() {
  const session = tilawa.startMemorization(passage(), { confirm: { after: "next-word" } });
  session.subscribe(onEvent);
  return session;
}

function finish() {
  run = null;
  lock(false);
  $("go").textContent = "Start";
  $("go").className = "";
  $("go").disabled = false;
  $("meter").firstElementChild.style.width = 0;
}

async function start() {
  const prepared = prepareMicrophone(); // must run inside the tap on iPhone
  begin();
  $("go").disabled = true;
  try {
    await load();
    const session = newSession();
    const mic = await tilawa.listen(session, {
      prepared,
      onLevel: (db) => ($("meter").firstElementChild.style.width = `${Math.max(0, Math.min(100, (db + 60) * 2))}%`),
      onError: fail,
    });
    run = { mic };
    $("go").disabled = false;
    $("go").textContent = "Stop";
    $("go").className = "stop";
    status("Listening. Recite the passage.");
  } catch (e) {
    prepared.release();
    fail(e);
    status("Not listening.");
    finish();
  }
}

async function stop() {
  $("go").disabled = true;
  status("Checking the last words…");
  try {
    await run.mic.stop();
    status(`Finished. ${marks.size ? "The marked words are below." : "No mistakes found."}`);
  } catch (e) {
    fail(e);
  }
  finish();
}

/** Feeds a recording with ayah 3 removed through the same engine, to tell engine problems from microphone ones. */
async function sample() {
  $("surah").value = 36;
  fillAyahs(1, 5);
  begin();
  $("go").disabled = true;
  try {
    await load();
    const { samples, sampleRate } = decodeWav(new Uint8Array(await (await fetch("sample.wav")).arrayBuffer()));
    const session = newSession();
    const cut = [9.55 * sampleRate, 15.45 * sampleRate];
    const step = Math.round(sampleRate * 0.3);
    const t0 = performance.now();
    status("Playing the recording into the checker…");
    let sent = 0;
    for (let i = 0; i < samples.length; i += step) {
      if (i >= cut[0] && i < cut[1]) continue;
      await session.pushAudio(samples.subarray(i, i + step), sampleRate);
      sent += step / sampleRate;
    }
    await session.end();
    const took = (performance.now() - t0) / 1000;
    status(`Finished: ${sent.toFixed(0)} s of audio checked in ${took.toFixed(1)} s. Ayah 3 was cut out.`);
  } catch (e) {
    fail(e);
    status("The recording check didn't finish.");
  }
  finish();
}

async function init() {
  $("go").disabled = $("sample").disabled = true;
  ref = await (await fetch("ref.json")).json();
  for (const [s, a, words] of ref.packedAyahs) ayahs.set(`${s}:${a}`, words.map((i) => ref.dict[i][0]));
  $("surah").replaceChildren(...surahNames.map((s, i) => new Option(`${i + 1}. ${s.name}`, i + 1)));
  fillAyahs(1, 7);
  $("text").classList.toggle("hide", $("hide").checked);
  drawPassage();
  $("surah").onchange = () => (fillAyahs(), drawPassage());
  $("from").onchange = () => {
    if (+$("to").value < +$("from").value) $("to").value = $("from").value;
    drawPassage();
  };
  $("to").onchange = () => {
    if (+$("to").value < +$("from").value) $("from").value = $("to").value;
    drawPassage();
  };
  $("hide").onchange = () => $("text").classList.toggle("hide", $("hide").checked);
  $("go").onclick = () => (run ? stop() : start());
  $("sample").onclick = sample;
  $("go").disabled = $("sample").disabled = false;
}

init().catch(fail);
if (location.hostname === "localhost") window.__test = { onEvent, status };
