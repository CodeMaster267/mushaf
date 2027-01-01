// Recitation. One <audio> element plays ayah files (and generated silence between them) so it carries on with the phone locked.
import { get, set } from "./state.js";
import { surah, gid, fromGid, ref, json } from "./book.js";
import { late } from "./tick.js";
const API = "https://api.quran.com/api/v4/";
// Quran.com reciters have word timings. The EveryAyah ones highlight the whole ayah.
const Q = [["q10", "Saud ash-Shuraim"], ["q2", "Abdul Basit, Murattal"], ["q1", "Abdul Basit, Mujawwad"], ["q3", "Abdurrahman as-Sudais"], ["q4", "Abu Bakr ash-Shatri"], ["q5", "Hani ar-Rifai"], ["q6", "Mahmoud al-Husary"], ["q12", "Mahmoud al-Husary, Muallim"], ["q7", "Mishari al-Afasy"], ["q9", "Siddiq al-Minshawi, Murattal"], ["q8", "Siddiq al-Minshawi, Mujawwad"], ["q11", "Muhammad at-Tablawi"]];
const E = [["Maher_AlMuaiqly_64kbps", "Maher al-Muaiqly"], ["Yasser_Ad-Dussary_128kbps", "Yasser ad-Dussary"], ["Ghamadi_40kbps", "Saad al-Ghamdi"], ["ahmed_ibn_ali_al_ajamy_128kbps", "Ahmed al-Ajamy"], ["Hudhaify_128kbps", "Ali al-Hudhaify"], ["Muhammad_Ayyoub_128kbps", "Muhammad Ayyub"], ["Muhammad_Jibreel_128kbps", "Muhammad Jibreel"], ["Abdullaah_3awwaad_Al-Juhaynee_128kbps", "Abdullah al-Juhany"], ["Salah_Al_Budair_128kbps", "Salah al-Budair"], ["Nasser_Alqatami_128kbps", "Nasser al-Qatami"], ["Abdullah_Basfar_192kbps", "Abdullah Basfar"], ["Abdullah_Matroud_128kbps", "Abdullah al-Matrood"], ["Ibrahim_Akhdar_64kbps", "Ibrahim al-Akhdar"], ["Husary_128kbps_Mujawwad", "Mahmoud al-Husary, Mujawwad"], ["Fares_Abbad_64kbps", "Fares Abbad"], ["Ali_Jaber_64kbps", "Ali Jaber"], ["Muhsin_Al_Qasim_192kbps", "Muhsin al-Qasim"], ["Salaah_AbdulRahman_Bukhatir_128kbps", "Salah Bukhatir"], ["Khaalid_Abdullaah_al-Qahtaanee_192kbps", "Khalid al-Qahtani"], ["Mustafa_Ismail_48kbps", "Mustafa Ismail"], ["mahmoud_ali_al_banna_32kbps", "Mahmoud Ali al-Banna"], ["khalefa_al_tunaiji_64kbps", "Khalifa al-Tunaiji"], ["Muhammad_AbdulKareem_128kbps", "Muhammad Abdul Kareem"], ["Ahmed_Neana_128kbps", "Ahmed Neana"], ["Ali_Hajjaj_AlSuesy_128kbps", "Ali Hajjaj as-Suesy"], ["Sahl_Yassin_128kbps", "Sahl Yassin"], ["Yaser_Salamah_128kbps", "Yaser Salamah"], ["Akram_AlAlaqimy_128kbps", "Akram al-Alaqimy"], ["aziz_alili_128kbps", "Aziz Alili"], ["Ayman_Sowaid_64kbps", "Ayman Suwaid"], ["Karim_Mansoori_40kbps", "Karim Mansoori"], ["Parhizgar_48kbps", "Shahriar Parhizgar"]];
export const RECITERS = [...Q.map(([id, name]) => ({ id, name, words: true })), ...E.map(([id, name]) => ({ id: "e" + id, name, words: false }))];
export const reciter = () => RECITERS.find((r) => r.id === get("set:reciter")) || RECITERS[0];
const pad = (n) => String(n).padStart(3, "0"), files = new Map();
async function file(s, a, r = reciter()) {
  if (!r.words) return { url: `https://everyayah.com/data/${r.id.slice(1)}/${pad(s)}${pad(a)}.mp3` };
  // Where ash-Shuraim's words are comes with the app: every word, also where he goes back over a phrase, found by listening to all of it (app/tools/shuraim). Quran.com's own list misses some and has others wrong.
  const own = r === RECITERS[0] && (await json(`shuraim/${s}`).catch(() => null))?.[a - 1];
  if (own) return { url: `https://verses.quran.com/Shuraym/mp3/${pad(s)}${pad(a)}.mp3`, segments: Array.from({ length: own.length / 3 }, (_, i) => [0, ...own.slice(3 * i, 3 * i + 3)]), exact: true };
  const key = r.id + ":" + s;
  if (!files.has(key)) files.set(key, fetch(`${API}quran/recitations/${r.id.slice(1)}?chapter_number=${s}&fields=segments`).then((x) => { if (!x.ok) throw Error(x.status); return x.json(); }).then((j) => new Map(j.audio_files.map((f) => [f.verse_key, f]))).catch((e) => { files.delete(key); throw e; }));
  const f = (await files.get(key)).get(`${s}:${a}`);
  if (!f) throw Error("no recording");
  const url = f.url.startsWith("//") ? "https:" + f.url : /^https?:/.test(f.url) ? f.url : "https://verses.quran.com/" + f.url;
  return { url, segments: f.segments || [] };
}
const inOrder = (segments) => segments.map((x) => x.map(Number)).filter((x) => x.length > 3).sort((x, y) => x[2] - y[2]);
/** The shortest stretch of a recording from word m to word n, as places in l. A reciter can go back over a phrase, and then a word is there twice. */
function stretch(l, m, n) {
  let best = null, a = -1;
  l.forEach((x, i) => { if (x[1] === m) a = i; if (x[1] === n && a >= 0 && (!best || x[3] - l[a][2] < l[best[1]][3] - l[best[0]][2])) best = [a, i]; });
  return best;
}
/** Where words m to n of an ayah are in its recording, in seconds. Words count from 1, and a few have no timing of their own. */
export function span(segments, m, n, exact = false) {
  const l = inOrder(segments), find = (k) => l.find((x) => x[1] === k), both = stretch(l, m, n), a = both ? l[both[0]] : find(m), z = both ? l[both[1]] : find(n), before = both ? l[both[0] - 1] : find(m - 1), after = both ? l[both[1] + 1] : find(n + 1);
  const from = a?.[2] ?? before?.[3], to = z?.[3] ?? after?.[2]; if (from == null || to == null || to <= from) return null;
  const at = (k) => ((l.find((x) => x[1] === k && x[2] >= from) ?? [0, 0, from])[2] - from) / 1000;
  return exact ? { from: from / 1000, to: to / 1000, at } : { from: Math.max(0, from - 30, before ? before[3] - 30 : 0) / 1000, to: (after ? Math.min(to + 60, after[2] + 20) : to + 400) / 1000, at };
}
/** A few words as the reader's reciter says them, or ash-Shuraim if theirs has no word timings. words: [surah, ayah, word] in order. Returns what to play: [{url, from, to, words}] */
export async function someWords(words) {
  const r = reciter(), groups = []; for (const w of words) { const g = groups.at(-1); if (g && g[0][0] === w[0] && g[0][1] === w[1]) g.push(w); else groups.push([w]); }
  for (const who of r.words ? [r, RECITERS[0]] : [RECITERS[0]]) {
    const out = await Promise.all(groups.map(async (g) => { const f = await file(g[0][0], g[0][1], who), x = span(f.segments, g[0][2], g.at(-1)[2], f.exact); return x && { url: f.url, name: who.name, ...x, words: g }; }));
    if (out.every(Boolean)) return out;
  }
  throw Error("no timings");
}
/** Where the part of an ayah between two words (from 1; null for its very start or end) is in its recording, in seconds. A word without a timing of its own brings the word beside it along, so what was asked for is always heard. */
export function between(segments, m, n, exact = false) {
  const l = inOrder(segments), has = (k) => l.some((x) => x[1] === k), top = Math.max(0, ...l.map((x) => x[1]));
  while (m != null && !has(m)) if (--m < 1) m = null; while (n != null && !has(n)) if (++n > top) n = null; if (m != null && m <= 1) m = null; if (n != null && n >= top) n = null;
  let i = 0, j = l.length - 1; if (m != null && n != null) [i, j] = stretch(l, m, n) ?? [l.findIndex((x) => x[1] === m), l.findLastIndex((x) => x[1] === n)]; else if (m != null) i = l.findLastIndex((x) => x[1] === m); else if (n != null) j = l.findIndex((x) => x[1] === n);
  const inside = l.slice(i, j + 1), from = m == null || !inside.length ? 0 : Math.max(0, inside[0][2] - (exact ? 0 : 30)) / 1000, to = n == null || !inside.length ? Infinity : (inside.at(-1)[3] + (exact ? 0 : 50)) / 1000;
  return { from, to, segments: inside.map((x) => [x[0], x[1], Math.max(0, x[2] - from * 1000), x[3] - from * 1000]) };
}
// A part of an ayah has to stop right after its last word, also with the phone locked when nothing here can watch the clock. So that part is cut out into a short recording of its own.
const cuts = new Map(), downloads = new Map(), RATE = 44100;
function download(url) {
  if (!downloads.has(url)) { downloads.set(url, fetch(url).then((r) => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).catch((e) => { downloads.delete(url); throw e; })); while (downloads.size > 3) downloads.delete(downloads.keys().next().value); }
  return downloads.get(url);
}
const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error("too slow")), ms))]);
function cut(url, { from, to }) {
  const key = `${url} ${from} ${to}`;
  if (!cuts.has(key)) {
    cuts.set(key, (async () => {
      const b = await download(url), pcm = await within(15e3, new OfflineAudioContext(1, 1, RATE).decodeAudioData(b.slice(0))), off = await late(), at = (t) => Math.max(0, Math.round((Math.min(t, 1e5) + off) * RATE)), a = from ? at(from) : 0, z = Math.min(pcm.length, at(to)), n = z - a; if (n < RATE / 50) throw Error("no sound");
      const ends = z < pcm.length, out = wav(RATE, 16, n + (ends ? RATE * 0.35 : 0)), v = new DataView(out.buffer), all = Array.from({ length: pcm.numberOfChannels }, (_, i) => pcm.getChannelData(i)), up = RATE * 0.025, down = RATE * 0.05, soft = (t) => (t >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * t));
      for (let i = 0; i < n; i++) { let x = 0; for (const c of all) x += c[a + i]; x = (x / all.length) * (a ? soft(i / up) : 1) * (ends ? soft((n - i) / down) : 1); v.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x)) * 32767, true); }
      return URL.createObjectURL(new Blob([out], { type: "audio/wav" }));
    })().catch((e) => { cuts.delete(key); throw e; }));
    while (cuts.size > 4) { const k = cuts.keys().next().value; cuts.get(k).then((u) => URL.revokeObjectURL(u)).catch(() => {}); cuts.delete(k); }
  }
  return cuts.get(key);
}
/** What to play for an ayah: its recording, or the part of it that was asked for. */
async function source(g) {
  const [from, to] = player.range, [w0, w1] = player.words, r = voice(), f = await file(...fromGid(g), r), m = g === from && w0 != null ? w0 + 1 : null, n = g === to && w1 != null ? w1 + 1 : null;
  if (m == null && n == null) return f;
  const x = between(f.segments, m, n, f.exact); if (x.from === 0 && x.to === Infinity) return f;
  try { return { url: await cut(f.url, x), segments: x.segments }; }
  catch (e) { // The phone couldn't cut it. Then the recording itself is played from there, and stopped as near to the end of the word as can be.
    if (navigator.onLine === false) throw e;
    return { url: `${f.url}#t=${x.from.toFixed(3)}${x.to === Infinity ? "" : `,${x.to.toFixed(3)}`}`, segments: x.segments.map(([k, w, a, z]) => [k, w, a + x.from * 1000, z + x.from * 1000]), from: x.from, to: x.to };
  }
}
/** Gets an ayah ready as soon as a part starts or stops in it, so it's heard sooner after the last tap. */
export const getReady = (g) => file(...fromGid(g), timed()).then((f) => download(f.url)).catch(() => {});
/** One channel of sound that isn't compressed, still silent. */
function wav(rate, bits, n) {
  n = Math.round(n); const bytes = bits / 8, b = new Uint8Array(44 + n * bytes), v = new DataView(b.buffer), str = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0))); if (bits === 8) b.fill(128, 44);
  str(0, "RIFF"); v.setUint32(4, 36 + n * bytes, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * bytes, true); v.setUint16(32, bytes, true); v.setUint16(34, bits, true); str(36, "data"); v.setUint32(40, n * bytes, true); return b;
}
let silent = {};
function silence(sec) {
  sec = Math.max(0.5, Math.round(sec * 2) / 2);
  if (silent.sec === sec) return silent.url;
  if (silent.url) URL.revokeObjectURL(silent.url);
  silent = { sec, url: URL.createObjectURL(new Blob([wav(8000, 8, sec * 8000)], { type: "audio/wav" })) };
  return silent.url;
}
const el = new Audio(); el.preload = "auto"; el.preservesPitch = true;
const next = new Audio(); next.preload = "auto"; next.muted = true;
export const player = { on: false, playing: false, loading: false, error: "", range: null, words: [null, null], at: 0, round: 1, word: null, gap: false, listeners: new Set() };
const tell = () => player.listeners.forEach((f) => f(player));
export const current = () => (player.on ? fromGid(player.at) : null);
/** Who is heard. Starting or stopping inside an ayah takes word timings, so a reciter without them leaves that to ash-Shuraim. */
const timed = () => (reciter().words ? reciter() : RECITERS[0]);
export const voice = () => (player.words.every((w) => w == null) ? reciter() : timed());
/** The word being said, or about to be. */
export const word = () => player.word ?? (player.on && player.at === player.range[0] ? player.words[0] : null);
let priming = false; // iPhone only lets sound start inside the tap, so a blank clip starts there and the ayah replaces it
let ticket = 0, segs = [], secs = 0, piece = null; // piece: where to start and stop, when a part is played out of the whole recording

async function load(g, autoplay = true) {
  const mine = ++ticket; player.at = g; player.gap = false; player.word = null; player.error = ""; player.loading = true; tell();
  try {
    const f = await source(g);
    if (mine !== ticket) return;
    segs = f.segments || []; piece = f.to ? f : null; priming = false; el.src = f.url; el.playbackRate = el.defaultPlaybackRate = get("set:speed");
    media();
    if (autoplay) await el.play();
    const n = g < player.range[1] ? g + 1 : player.range[0];
    if (n !== g) source(n).then((x) => { if (mine === ticket && !x.url.startsWith("blob:")) next.src = x.url; }).catch(() => {});
  } catch (e) {
    if (mine !== ticket || e.name === "AbortError") return; priming = false;
    player.loading = false; player.playing = false;
    player.error = e.name === "NotAllowedError" ? "Tap play to start" : navigator.onLine === false ? "No internet. Recitation needs a connection." : "This recording didn't load. Try again or pick another reciter.";
    tell();
  }
}
function step(dir) {
  const [from, to] = player.range;
  if (dir > 0 && player.at >= to) {
    const times = get("set:times");
    if (times && player.round >= times) return stop();
    player.round++; return load(from);
  }
  load(Math.max(from, Math.min(to, player.at + dir)));
}
el.addEventListener("ended", finished);
function finished() {
  if (!player.on || priming) return; piece = null;
  const gap = get("set:gap");
  if (!player.gap && gap && secs) { player.gap = true; player.word = null; ticket++; el.src = silence((secs / get("set:speed")) * gap + 0.4); el.playbackRate = el.defaultPlaybackRate = 1; el.play().catch(() => step(1)); tell(); return; }
  step(1);
}
const over = () => piece && !el.seeking && el.currentTime >= piece.to - 0.03 && (piece = null, el.pause(), finished(), true);
el.addEventListener("timeupdate", over);
el.addEventListener("loadedmetadata", () => { if (player.gap || priming) return; secs = piece ? Math.min(piece.to, el.duration) - piece.from : el.duration; if (piece && Math.abs(el.currentTime - piece.from) > 0.3) el.currentTime = piece.from; });
el.addEventListener("playing", () => { if (priming) return; player.playing = true; player.loading = false; tell(); tick(); });
el.addEventListener("pause", () => { if (!el.ended && !priming && !over()) { player.playing = false; tell(); } });
el.addEventListener("waiting", () => { player.loading = true; tell(); });
el.addEventListener("error", () => { if (!player.on || !el.src) return; player.loading = player.playing = false; player.error = navigator.onLine === false ? "No internet. Recitation needs a connection." : "This recording didn't load. Try again or pick another reciter."; tell(); });
let raf;
function tick() {
  cancelAnimationFrame(raf);
  if (!player.on || el.paused || over()) return;
  if (!player.gap && segs.length) {
    const ms = el.currentTime * 1000 + 40; let w = null;
    for (const s of segs) { if (s[2] <= ms) w = s[1] - 1; else break; }
    if (w !== player.word) { player.word = w; tell(); }
  }
  raf = requestAnimationFrame(tick);
}
/** From and to are global ayah numbers. first and last are words in them, counted from 0, to start or stop inside an ayah. */
export function play(from, to, first = null, last = null) {
  player.on = true; player.range = [from, Math.max(from, to)]; player.words = [first, last]; player.round = 1; prime(); load(from);
}
/** iPhone lets this element make sound from now on, if it's called inside a tap. */
export function prime() { if (el.paused) { priming = true; el.src = silence(1); el.play().catch(() => {}); } }
export function toggle() { if (el.paused) { if (player.error) load(player.at); else el.play().catch(() => load(player.at)); } else el.pause(); }
export function stop() { ticket++; cancelAnimationFrame(raf); player.on = player.playing = player.loading = false; player.word = null; player.error = ""; el.pause(); el.removeAttribute("src"); next.removeAttribute("src"); if (navigator.mediaSession) navigator.mediaSession.playbackState = "none"; tell(); }
export const skip = (d) => player.on && (d > 0 && player.at >= player.range[1] && get("set:times") && player.round >= get("set:times") ? stop() : step(d));
export function speed(v) { set("set:speed", v); if (!player.gap) el.playbackRate = el.defaultPlaybackRate = v; tell(); }
export function changeReciter(id) { set("set:reciter", id); if (player.on) load(player.at, player.playing); }
function media() {
  const m = navigator.mediaSession; if (!m) return;
  const [s, a] = fromGid(player.at);
  m.metadata = new MediaMetadata({ title: ref(s, a), artist: voice().name, album: "Quran", artwork: [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }] });
  for (const [k, f] of [["play", toggle], ["pause", () => el.pause()], ["nexttrack", () => skip(1)], ["previoustrack", () => skip(-1)]]) try { m.setActionHandler(k, f); } catch {}
}
export { surah, gid };
