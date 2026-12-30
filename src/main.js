import { createTilawa, prepareMicrophone, decodeWav } from "@tilawa/core/web";
import { loadReferenceIndex } from "@tilawa/core";
import { compare } from "./compare.js";
import { Listener, SLIP_CLASSES, markSlips } from "./vowels.js";
import { net } from "./net.js";
import { Pacer, agree, join, secondFactor, slower } from "./pace.js";
import { Recording } from "./recording.js";
import surahNames from "./surahs.json";

const $ = (id) => document.getElementById(id);
const key = (r) => `${r.surah}:${r.ayah}:${r.word}`;
const LABEL = { wrong: "Wrong word", missed: "Missed word", added: "Extra words after this", slip: "Wrong harakah" };
const NAME = { a: "fatha (a)", i: "kasra (i)", u: "damma (u)" };
const MAX_AYAHS = 30; // keeps the live comparison quick on a phone

let ref; // Quran reference: verbatim Tanzil words, numbered the way the engine numbers them
let ayahs = new Map(); // "surah:ayah" -> [words]
let tilawa;
let run = null; // { session, mic, stopped }
let words = []; // the passage: { key, forms: legal pronunciations }
let index; // word key -> position in the engine's reference
let result = { words: [], extras: [] };
let now = null;
let listener; // the sounds heard in this take
let noted = new Map(); // word key -> pronunciation class Tilawa itself noticed
let pacer; // slows a fast reader down for the voice model
let take = new Recording(); // the last recitation, kept on this device until the next one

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

function clampAyahs(changed) {
  const from = +$("from").value;
  const to = +$("to").value;
  if (changed === "from" && (to < from || to - from >= MAX_AYAHS)) $("to").value = Math.min($("to").length, from + (to < from ? 0 : MAX_AYAHS - 1));
  if (changed === "to" && (to < from || to - from >= MAX_AYAHS)) $("from").value = to < from ? to : to - MAX_AYAHS + 1;
}

function drawPassage() {
  words = [];
  result = { words: [], extras: [] };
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
      words.push({ key: s.dataset.k, forms: ref.index.wordForms[index.get(s.dataset.k)] });
      box.append(s, " ");
    });
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = `﴿${a.toLocaleString("ar-EG")}﴾`;
    box.append(n, " ");
  }
  paint();
}

/** Shows heard sounds as Arabic letters and vowel marks. */
const SHOW = { a: "\u064e", i: "\u0650", u: "\u064f", ā: "\u064eا", ī: "\u0650ي", ū: "\u064fو" };
const readable = (p) => [...p].map((c, i) => (i === 0 && "aiu".includes(c) ? "ـ" : "") + (SHOW[c] ?? c)).join("");

/** Says what changed inside a word, in words. */
function explain(slip) {
  if (slip.unsure) return slip.kind === "vowel" ? "A harakah sounded different" : "A letter sounded different";
  if (slip.kind === "letter" && slip.expected === undefined) return "A letter sounded different";
  if (slip.kind === "letter") return slip.heard ? `Should be ${slip.expected}, heard ${slip.heard}` : `${slip.expected} wasn't heard`;
  return `${slip.last ? "Ending should" : "Should"} be ${NAME[slip.expected]}, ${slip.heard ? `heard ${NAME[slip.heard]}` : "but it wasn't heard"}`;
}

function row(c, k, heard, slip, before) {
  const [surah, ayah, word] = k.split(":");
  const li = document.createElement("li");
  li.className = c;
  const left = document.createElement("span");
  const b = document.createElement("b");
  b.textContent = slip?.kind === "letter" ? "Wrong letter" : before ? "Extra word before this" : LABEL[c];
  const small = document.createElement("small");
  small.textContent = `Ayah ${ayah}, word ${word}`;
  left.append(b, small);
  if (slip) {
    const why = document.createElement("small");
    why.className = "why";
    why.textContent = explain(slip);
    left.append(why);
  }
  const right = document.createElement("span");
  right.className = "ar";
  const w = document.createElement("bdi");
  w.lang = "ar";
  w.textContent = ayahs.get(`${surah}:${ayah}`)?.[word - 1] ?? "";
  right.append(w);
  if (heard) {
    const h = document.createElement("small");
    h.append("Heard: ");
    const t = document.createElement("bdi");
    t.lang = "ar";
    t.textContent = readable(heard);
    h.append(t);
    right.append(h);
  }
  li.append(left, right);
  return li;
}

function paint() {
  const cls = new Map(result.words.map((w) => [w.key, w.state === "said" ? (w.slip ? "slip" : "said") : w.settled ? w.state : ""]));
  for (const e of result.extras) if (cls.get(e.after) === "said") cls.set(e.after, "added");
  now = result.words.findLast((w) => w.state !== "missed")?.key ?? null;
  for (const s of $("text").querySelectorAll(".w")) s.className = `w ${cls.get(s.dataset.k) ?? ""}${s.dataset.k === now ? " now" : ""}`;
  const rows = [];
  for (const w of result.words) {
    if (w.settled && w.state !== "said") rows.push(row(w.state, w.key, w.heard));
    else if (w.slip) rows.push(row("slip", w.key, "", w.slip));
    for (const e of result.extras) if (e.after === w.key) rows.push(row("added", e.after, e.heard, undefined, e.before));
  }
  $("count").textContent = `Mistakes: ${rows.length}`;
  $("list").replaceChildren(...rows);
  return rows.length;
}

/** Compares everything heard so far with the passage. */
function check(session, done = false) {
  listener.take(session.evidence());
  if (!done) pacer?.follow(listener.sounds);
  const before = now;
  result = compare(words, listener.heard, { done });
  markSlips(result, words, listener, noted);
  const count = paint();
  if (now !== before) document.querySelector(`[data-k="${now}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return count;
}

/** One line for the end of a recitation. */
function verdict(count) {
  const at = result.words.findLastIndex((w) => w.state === "said");
  if (at < 0) return "I couldn't match that to this passage. Check the surah and ayahs, then try again.";
  const [, ayah] = words[at].key.split(":");
  const found = count ? "The mistakes are listed below." : "No mistakes found.";
  return at >= words.length - 1 ? `Finished. ${found}` : `You stopped in ayah ${ayah}, before the end. ${found}`;
}

async function load() {
  if (tilawa) return;
  tilawa = await createTilawa({
    reference: ref.asset,
    wasmPaths: new URL("ort/", location.href).href,
    telemetry: false,
    recordEvidence: true,
    onProgress: (p) => status(p.stage === "model" && !p.fromCache ? `Downloading the voice model, once only: ${Math.round(p.fraction * 100)}%` : "Getting ready…"),
  });
}

function lock(on) {
  for (const id of ["surah", "from", "to", "sample"]) $(id).disabled = on;
  $("phone").classList.toggle("live", on);
}

function begin() {
  $("error").hidden = true;
  $("save").hidden = true;
  $("verdict").hidden = true;
  lock(true);
  drawPassage();
}

function newSession() {
  const session = tilawa.startMemorization(passage(), { confirm: { after: "next-word" }, pronunciation: { classes: SLIP_CLASSES } });
  listener = new Listener(ref.asset.inventory.compact_tokens, net);
  noted = new Map();
  session.subscribe((e) => {
    if (e.type === "checker" && e.state === "confirmed" && SLIP_CLASSES.includes(e.errorClass)) noted.set(key(e.location), e.errorClass);
  });
  const heard = listener;
  session.onAudio((pcm) => heard.hear(pcm));
  return session;
}

/** Listens again to a whole fast recitation, slowed down from its first word. Live, it was only slowed once it was fast. */
async function again(pcm, factor) {
  const slow = slower(pcm, factor);
  const session = newSession();
  const step = 16000;
  for (let i = 0; i < slow.length; i += step) {
    status(`That was fast, so I'm checking it again more slowly: ${Math.round((100 * i) / slow.length)}%`);
    await new Promise((r) => setTimeout(r)); // lets the page show it
    await session.pushAudio(slow.subarray(i, i + step), 16000);
  }
  await session.end();
  return session;
}

/** Hands the last take to the phone's share sheet, or downloads it. Nothing is sent unless the person picks somewhere. */
async function save() {
  const file = take.file();
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch((e) => e.name !== "AbortError" && fail(e));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function finish() {
  run = null;
  lock(false);
  $("go").textContent = "Start";
  $("go").className = "";
  $("go").disabled = false;
  $("meter").firstElementChild.style.width = 0;
  $("save").hidden = !take.chunks.length;
}

async function start() {
  const prepared = prepareMicrophone(); // must run inside the tap on iPhone
  begin();
  $("go").disabled = true;
  try {
    await load();
    const session = newSession();
    const p = passage();
    take = await Recording.start(`${p.surah}-${p.fromAyah}-${p.toAyah}`);
    const push = session.pushAudio.bind(session);
    pacer = new Pacer();
    session.pushAudio = async (pcm, rate) => {
      take.push(pcm);
      const heard = pacer.push(pcm);
      return heard.length ? push(heard, rate) : [];
    };
    const mic = await tilawa.listen(session, {
      prepared,
      onLevel: (db) => ($("meter").firstElementChild.style.width = `${Math.max(0, Math.min(100, (db + 60) * 2))}%`),
      onError: fail,
    });
    run = { mic, session, timer: setInterval(() => (check(session), take.keep()), 600) };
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
    clearInterval(run.timer);
    await run.mic.stop();
    await take.keep();
    let count = check(run.session, true);
    const factor = secondFactor(pacer.overall(listener.sounds));
    if (factor > 1) {
      const first = result;
      check(await again(join(take.chunks), factor), true);
      result = agree(result, first);
      count = paint();
    }
    const end = verdict(count);
    status(end);
    $("verdict").textContent = end;
    $("verdict").hidden = false;
  } catch (e) {
    fail(e);
  }
  finish();
  $("results").scrollIntoView({ block: "start" }); // after the pickers and the save button are back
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
    check(session, true);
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
  const asset = await (await fetch("ref.json")).json();
  ref = { asset, index: loadReferenceIndex(asset) };
  index = new Map(ref.index.words.map((w, i) => [key(w), i]));
  for (const [s, a, list] of asset.packedAyahs) ayahs.set(`${s}:${a}`, list.map((i) => asset.dict[i][0]));
  $("surah").replaceChildren(...surahNames.map((s, i) => new Option(`${i + 1}. ${s.name}`, i + 1)));
  fillAyahs(1, 7);
  $("text").classList.toggle("hide", $("hide").checked);
  drawPassage();
  $("surah").onchange = () => (fillAyahs(), drawPassage());
  $("from").onchange = () => {
    clampAyahs("from");
    drawPassage();
  };
  $("to").onchange = () => {
    clampAyahs("to");
    drawPassage();
  };
  $("hide").onchange = () => $("text").classList.toggle("hide", $("hide").checked);
  $("go").onclick = () => (run ? stop() : start());
  $("sample").onclick = sample;
  $("save").onclick = save;
  $("go").disabled = $("sample").disabled = false;
  take = await Recording.last();
  $("save").hidden = !take.chunks.length || !!run;
}

init().catch(fail);
if (location.hostname === "localhost") window.__test = { show: (heard, done) => ((result = compare(words, heard, { done })), paint()), words: () => words };
