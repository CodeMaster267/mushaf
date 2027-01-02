import { prepareMicrophone, startMicrophone, decodeWav } from "@tilawa/core/web";
import { loadReferenceIndex } from "@tilawa/core";
import { fold } from "./compare.js";
import { Ears } from "./ears.js";
import { Hearing, around, doubts, joinAyahs, verdict } from "./verdict.js";
import { AGAIN, join, slowedFor, startOver } from "./pace.js";
import { loadHard } from "./hard.js";
import { Recording } from "./recording.js";
import surahNames from "./surahs.json";

const $ = (id) => document.getElementById(id);
const key = (r) => `${r.surah}:${r.ayah}:${r.word}`;
const LABEL = { wrong: "Wrong word", missed: "Missed word", added: "Extra words after this", slip: "Wrong harakah" };
const NAME = { a: "fatha (a)", i: "kasra (i)", u: "damma (u)", ā: "a long a", ī: "a long i", ū: "a long u" };
const MAX_WORDS = 1700; // Al-Kahf in one go; keeps the live comparison quick

let ref; // Quran reference: verbatim Tanzil words, numbered the way the engine numbers them
let ayahs = new Map(); // "surah:ayah" -> [words]
const following = new Ears(false); // hears the reader as they go
const ahead = new Ears(true); // hears what comes after a sound as well, some seconds later
let live; // what the ear that follows the reader has heard: { slowed, hearing, ears, ear }
let judges = []; // the same for the two hearings that decide about mistakes: one of each kind
let looks = []; // the seconds around marks, heard again: { from, to, marks, hearings, ears, over }
let run = null; // { mic, timer }
let words = []; // the passage: { key, forms: legal pronunciations, hard: see hard.js }
let index; // word key -> position in the engine's reference
let lexicon; // every word of the Quran, as it is pronounced
let hard; // says which words trip the voice model
let result = { words: [], extras: [] };
let now = null;
let take = new Recording(); // the last recitation, kept on this device until the next one
let heard = take; // what the marks on the page are about: the last recitation, or the built-in recording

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

/** The furthest ayah that fits in one passage with this one. step: 1 on, -1 back. */
function reach(ayah, step) {
  const wordsIn = (a) => ayahs.get(`${$("surah").value}:${a}`)?.length ?? Infinity;
  let n = wordsIn(ayah);
  while ((n += wordsIn(ayah + step)) <= MAX_WORDS) ayah += step;
  return ayah;
}

function clampAyahs(changed) {
  const from = +$("from").value;
  const to = +$("to").value;
  if (changed === "from") $("to").value = Math.min(Math.max(to, from), reach(from, 1));
  else $("from").value = Math.max(Math.min(from, to), reach(to, -1));
}

function drawPassage() {
  words = [];
  result = { words: [], extras: [] };
  now = null;
  $("verdict").hidden = true;
  const p = passage();
  const box = $("text");
  box.replaceChildren();
  for (let a = p.fromAyah; a <= p.toAyah; a++) {
    ayahs.get(`${p.surah}:${a}`).forEach((w, i) => {
      const s = document.createElement("span");
      s.className = "w";
      s.dataset.k = `${p.surah}:${a}:${i + 1}`;
      s.textContent = w;
      words.push({ key: s.dataset.k, text: ref.index.wordText[index.get(s.dataset.k)], forms: [...ref.index.wordForms[index.get(s.dataset.k)]] });
      box.append(s, " ");
    });
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = `﴿${a.toLocaleString("ar-EG")}﴾`;
    box.append(n, " ");
  }
  joinAyahs(words);
  paint();
}

/** Shows heard sounds as Arabic letters and vowel marks. */
const SHOW = { a: "\u064e", i: "\u0650", u: "\u064f", ā: "\u064eا", ī: "\u0650ي", ū: "\u064fو" };
const readable = (p) => [...fold(p)].map((c, i) => (i === 0 && "aiu".includes(c) ? "ـ" : "") + (SHOW[c] ?? c)).join("");

/** Says what changed inside a word, in words. */
function explain(slip) {
  if (slip.kind === "prefix") return `Heard ${slip.heard[0]} before it`;
  if (slip.kind === "insert") return `Heard ${NAME[slip.heard]} after ${slip.after}, should be sukun`;
  if (slip.kind === "letter") return slip.heard ? `Should be ${slip.expected}, heard ${slip.heard}` : `${slip.expected} wasn't heard`;
  return `${slip.last ? "Ending should" : "Should"} be ${NAME[slip.expected]}, ${slip.heard ? `heard ${NAME[slip.heard]}` : "but it wasn't heard"}`;
}

const player = new Audio();
/** Plays what was said there, with the words around it. */
function play([from, to]) {
  URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(heard.cut(from - 1, to + 1));
  player.play().catch(fail);
}

/** One line of the list. c: what kind of mistake, k: the word, said: the sounds heard instead, time: when. */
function row(c, k, said, slip, time) {
  const [surah, ayah, word] = k.split(":");
  const li = document.createElement("li");
  li.className = c;
  const again = document.createElement("button");
  again.type = "button";
  again.className = "play";
  again.setAttribute("aria-label", "Play what you said");
  again.onclick = () => play(time);
  const left = document.createElement("span");
  const b = document.createElement("b");
  b.textContent = slip?.kind === "letter" ? "Wrong letter" : slip?.kind === "prefix" ? "Extra letter" : "āīū".includes(slip?.expected) ? "Wrong long vowel" : LABEL[c];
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
  if (said) {
    const h = document.createElement("small");
    h.append("Heard: ");
    const t = document.createElement("bdi");
    t.lang = "ar";
    t.textContent = readable(said);
    h.append(t);
    right.append(h);
  }
  li.append(again, left, right);
  return li;
}

function paint() {
  const cls = new Map(result.words.map((w) => [w.key, w.state === "said" ? (w.slip ? "slip" : "said") : w.settled ? w.state : ""]));
  for (const e of result.extras) if (cls.get(e.after) === "said") cls.set(e.after, "added");
  now = result.now ?? null;
  for (const s of $("text").querySelectorAll(".w")) s.className = `w ${cls.get(s.dataset.k) ?? ""}${s.dataset.k === now ? " now" : ""}`;
  const rows = [];
  for (const w of result.words) {
    if (w.settled && w.state !== "said") rows.push(row(w.state, w.key, w.heard, null, w.time));
    else if (w.slip) rows.push(row("slip", w.key, "", w.slip, w.time));
    for (const e of result.extras) if (e.after === w.key) rows.push(row("added", e.after, e.heard, null, e.time));
  }
  $("count").textContent = `Mistakes: ${rows.length}`;
  $("list").replaceChildren(...rows);
  return rows.length;
}

/** An ear with what it hears. slowed: how many times slower than recited. */
function listenAt(ears, slowed) {
  const hearing = new Hearing(ref.asset.inventory.compact_tokens, slowed);
  return { slowed, hearing, ears, ear: ears.open(slowed, (e) => hearing.take(e)) };
}

/** Gets ready for a new take. */
function listen() {
  for (const w of words) w.hard = hard(index.get(w.key));
  for (const ears of [following, ahead]) ears.start();
  live = listenAt(following, 1);
  judges = [];
  looks = [];
}

/** More of the take, 16 kHz. */
function hear(pcm) {
  heard.push(pcm);
  for (const ears of [following, ahead]) ears.push(pcm);
}

/** Picks the hearings that decide, once the reader's pace is known. Another pace later on means starting them over. */
function pickJudges(done) {
  const pace = done ? live.hearing.roughPace : live.hearing.pace;
  if (!pace && !done) return;
  const slowed = slowedFor(pace);
  if (judges.length && !startOver(judges[0].slowed, slowed, live.hearing.sounds.length, done)) return;
  for (const j of judges) if (j !== live) j.ears.close(j.ear);
  judges = slowed === 1 ? [live, listenAt(ahead, 1)] : [listenAt(following, slowed), listenAt(ahead, slowed)];
}

/** Hears the seconds around every new mark again. Returns the marks that wait for that. */
function lookCloser(marks, done) {
  // A look is at the marks it was made for, and at what comes up in the middle of the same seconds later on.
  const at = (l, { id, time }) => l.marks.some((m) => m.id === id && Math.abs(m.time[0] - time[0]) < 1) || (l.over && l.from + 1.5 < time[0] && time[1] + 1 < l.to);
  for (const d of around(marks.filter((m) => !looks.some((l) => at(l, m))))) {
    if (!done && d.to > heard.length) continue;
    const pcm = join(heard.sound(d.from, d.to));
    const look = { ...d, hearings: [], ears: [], over: false };
    for (const { slower, lower } of AGAIN) {
      const way = { slower: judges[0].slowed * slower, lower };
      const hearing = new Hearing(ref.asset.inventory.compact_tokens, way.slower * lower, true);
      look.hearings.push(hearing);
      look.ears.push(ahead.again(way, pcm.slice(), (e) => hearing.take(e)));
    }
    Promise.all(look.ears.map((e) => e.over)).then(() => (look.over = true), () => {});
    looks.push(look);
  }
  return new Set(marks.filter((m) => !looks.some((l) => l.over && at(l, m))).map((m) => m.id));
}

/** Judges everything heard so far. last: nothing is heard again any more. Returns the number of mistakes. */
function check(done = false, last = false) {
  if (!done) pickJudges();
  const before = now;
  const closer = looks.filter((l) => l.over).flatMap((l) => l.hearings.map((hearing) => ({ ...l, hearing })));
  const found = verdict(words, judges.map((j) => j.hearing), { done, lexicon, lead: done ? undefined : live.hearing, from: heard.from, begun: heard.begun, closer });
  // A mark is shown once the seconds around it were heard again, and it is still there.
  const waiting = last ? new Set() : lookCloser(doubts(found), done);
  const shown = (w) => (waiting.has(w.key) ? { ...w, state: "said", slip: undefined } : w);
  result = { ...found, words: found.words.map(shown), extras: found.extras.filter((e) => !waiting.has(`${e.after}+`)), waiting: waiting.size };
  const count = paint();
  if (now !== before) document.querySelector(`[data-k="${now}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  return count;
}

/** Checks again and again while the reader recites, less often when a long passage makes it slow. */
function keepChecking() {
  const again = () => {
    const t0 = performance.now();
    check();
    timer = setTimeout(again, Math.max(600, 4 * (performance.now() - t0)));
  };
  let timer = setTimeout(again, 600);
  return () => clearTimeout(timer);
}

/** After the last word: waits until the hearings that decide have everything, then judges it. Returns the number of mistakes. */
async function hearOut() {
  for (const ears of [following, ahead]) ears.end();
  await live.ear.over;
  pickJudges(true);
  const left = () => judges.reduce((n, j) => n + j.ear.left, 0);
  let total = 0;
  const timer = setInterval(() => {
    total = Math.max(total, left());
    if (total > 3) status(`Checking it once more: ${Math.round(100 * (1 - left() / total))}%`);
  }, 300);
  await Promise.all(judges.map((j) => j.ear.over)).finally(() => clearInterval(timer));
  // A mark that goes can uncover another one next to it, but not for long.
  for (let n = 0; n < 4; n++) {
    const count = check(true);
    if (!result.waiting) return count;
    status("Listening once more to what sounded like a mistake…");
    await Promise.all(looks.flatMap((l) => l.ears.map((e) => e.over)));
  }
  return check(true, true);
}

/** One line for the end of a recitation. */
function summary(count) {
  const spoken = result.words.filter((w) => w.state !== "missed" && !w.cut);
  const right = spoken.filter((w) => w.state === "said" && !w.slip).length;
  if (!result.words.some((w) => w.state === "said") || spoken.length > 2 * right + 1) return "I couldn't match that to this passage. Check the surah and ayahs, then try again.";
  const at = result.words.findLastIndex((w) => w.state !== "missed"); // the last word can be a wrong one
  const ayah = (i) => words[i].key.split(":")[1];
  const from = ayah(result.words.findIndex((w) => w.state !== "missed"));
  const n = result.notHeard;
  const late = n ? ` The microphone came on after you had begun, so the first ${n > 1 ? `${n} words weren't` : "word wasn't"} checked.` : "";
  const found = (from === ayah(0) ? "" : `You began with ayah ${from}. `) + (count ? "The mistakes are listed below." : "No mistakes found.") + late;
  return at >= words.length - 1 ? `Finished. ${found}` : `You stopped in ayah ${ayah(at)}, before the end. ${found}`;
}

let starting = false; // somebody is waiting for the voice model
/** Gets the voice model ready: first to follow, which downloads it, then to listen ahead. */
async function prepare() {
  hard ??= await loadHard();
  await following.load((f) => starting && status(`Downloading the voice model, once only: ${Math.round(f * 100)}%`));
  if (starting) status("Getting ready…");
  await ahead.load();
}
/** The same when somebody is waiting for it. A device that has the model already gets ready as soon as the page opens. */
async function load() {
  starting = true;
  await prepare().finally(() => (starting = false));
  try {
    localStorage.setItem("voice", "1");
  } catch {} // private browsing
}

function lock(on) {
  for (const id of ["surah", "from", "to", "sample"]) $(id).disabled = on;
  $("phone").classList.toggle("live", on);
}

function begin() {
  player.pause();
  $("error").hidden = true;
  $("save").hidden = true;
  lock(true);
  drawPassage();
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
    status("Getting ready…");
    await load();
    listen();
    const p = passage();
    take = heard = await Recording.start(`${p.surah}-${p.fromAyah}-${p.toAyah}`);
    const sink = {
      state: "active",
      pushAudio: async (pcm) => (hear(pcm), []),
      end: async () => [],
    };
    const mic = await startMicrophone(sink, {
      prepared,
      vad: false,
      onLevel: (db) => ($("meter").firstElementChild.style.width = `${Math.max(0, Math.min(100, (db + 60) * 2))}%`),
      onError: fail,
    });
    const rest = [keepChecking(), ((t) => () => clearInterval(t))(setInterval(() => take.keep(), 1000))];
    run = { mic, rest };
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
    run.rest.forEach((stop) => stop());
    await run.mic.stop();
    await take.keep();
    const end = summary(await hearOut());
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
    heard = new Recording();
    listen();
    const cut = [9.55 * sampleRate, 15.45 * sampleRate];
    const step = Math.round(sampleRate * 0.3);
    const t0 = performance.now();
    status("Playing the recording into the checker…");
    let sent = 0;
    for (let i = 0; i < samples.length; i += step) {
      if (i >= cut[0] && i < cut[1]) continue;
      hear(samples.subarray(i, i + step));
      sent += step / sampleRate;
    }
    const rest = keepChecking();
    await hearOut().finally(rest);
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
  lexicon = new Set(ref.index.wordForms.flat());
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
  try {
    if (localStorage.getItem("voice")) prepare().catch(() => {});
    caches.delete("tilawa-models-v6").catch(() => {}); // the 42 MB this page kept on the device until January 2027
  } catch {}
  take = await Recording.last();
  $("save").hidden = !take.chunks.length || !!run;
}

init().catch(fail);
