// Recitation. One <audio> element plays ayah files (and generated silence between them) so it carries on with the phone locked.
import { get, set } from "./state.js";
import { surah, gid, fromGid, ref } from "./book.js";
const API = "https://api.quran.com/api/v4/";
// Quran.com reciters have word timings. The EveryAyah ones highlight the whole ayah.
const Q = [["q10", "Saud ash-Shuraim"], ["q2", "Abdul Basit, Murattal"], ["q1", "Abdul Basit, Mujawwad"], ["q3", "Abdurrahman as-Sudais"], ["q4", "Abu Bakr ash-Shatri"], ["q5", "Hani ar-Rifai"], ["q6", "Mahmoud al-Husary"], ["q12", "Mahmoud al-Husary, Muallim"], ["q7", "Mishari al-Afasy"], ["q9", "Siddiq al-Minshawi, Murattal"], ["q8", "Siddiq al-Minshawi, Mujawwad"], ["q11", "Muhammad at-Tablawi"]];
const E = [["Maher_AlMuaiqly_64kbps", "Maher al-Muaiqly"], ["Yasser_Ad-Dussary_128kbps", "Yasser ad-Dussary"], ["Ghamadi_40kbps", "Saad al-Ghamdi"], ["ahmed_ibn_ali_al_ajamy_128kbps", "Ahmed al-Ajamy"], ["Hudhaify_128kbps", "Ali al-Hudhaify"], ["Muhammad_Ayyoub_128kbps", "Muhammad Ayyub"], ["Muhammad_Jibreel_128kbps", "Muhammad Jibreel"], ["Abdullaah_3awwaad_Al-Juhaynee_128kbps", "Abdullah al-Juhany"], ["Salah_Al_Budair_128kbps", "Salah al-Budair"], ["Nasser_Alqatami_128kbps", "Nasser al-Qatami"], ["Abdullah_Basfar_192kbps", "Abdullah Basfar"], ["Abdullah_Matroud_128kbps", "Abdullah al-Matrood"], ["Ibrahim_Akhdar_64kbps", "Ibrahim al-Akhdar"], ["Husary_128kbps_Mujawwad", "Mahmoud al-Husary, Mujawwad"], ["Fares_Abbad_64kbps", "Fares Abbad"], ["Ali_Jaber_64kbps", "Ali Jaber"], ["Muhsin_Al_Qasim_192kbps", "Muhsin al-Qasim"], ["Salaah_AbdulRahman_Bukhatir_128kbps", "Salah Bukhatir"], ["Khaalid_Abdullaah_al-Qahtaanee_192kbps", "Khalid al-Qahtani"], ["Mustafa_Ismail_48kbps", "Mustafa Ismail"], ["mahmoud_ali_al_banna_32kbps", "Mahmoud Ali al-Banna"], ["khalefa_al_tunaiji_64kbps", "Khalifa al-Tunaiji"], ["Muhammad_AbdulKareem_128kbps", "Muhammad Abdul Kareem"], ["Ahmed_Neana_128kbps", "Ahmed Neana"], ["Ali_Hajjaj_AlSuesy_128kbps", "Ali Hajjaj as-Suesy"], ["Sahl_Yassin_128kbps", "Sahl Yassin"], ["Yaser_Salamah_128kbps", "Yaser Salamah"], ["Akram_AlAlaqimy_128kbps", "Akram al-Alaqimy"], ["aziz_alili_128kbps", "Aziz Alili"], ["Ayman_Sowaid_64kbps", "Ayman Suwaid"], ["Karim_Mansoori_40kbps", "Karim Mansoori"], ["Parhizgar_48kbps", "Shahriar Parhizgar"]];
export const RECITERS = [...Q.map(([id, name]) => ({ id, name, words: true })), ...E.map(([id, name]) => ({ id: "e" + id, name, words: false }))];
export const reciter = () => RECITERS.find((r) => r.id === get("set:reciter")) || RECITERS[0];
const pad = (n) => String(n).padStart(3, "0"), files = new Map();
async function file(s, a, r = reciter()) {
  if (!r.words) return { url: `https://everyayah.com/data/${r.id.slice(1)}/${pad(s)}${pad(a)}.mp3` };
  const key = r.id + ":" + s;
  if (!files.has(key)) files.set(key, fetch(`${API}quran/recitations/${r.id.slice(1)}?chapter_number=${s}&fields=segments`).then((x) => { if (!x.ok) throw Error(x.status); return x.json(); }).then((j) => new Map(j.audio_files.map((f) => [f.verse_key, f]))).catch((e) => { files.delete(key); throw e; }));
  const f = (await files.get(key)).get(`${s}:${a}`);
  if (!f) throw Error("no recording");
  const url = f.url.startsWith("//") ? "https:" + f.url : /^https?:/.test(f.url) ? f.url : "https://verses.quran.com/" + f.url;
  return { url, segments: f.segments || [] };
}
/** Where words m to n of an ayah are in its recording, in seconds. Words count from 1, and a few have no timing of their own. */
export function span(segments, m, n) {
  const l = segments.map((x) => x.map(Number)), find = (k) => l.find((x) => x[1] === k), a = find(m), z = find(n), before = find(m - 1), after = find(n + 1);
  const from = a?.[2] ?? before?.[3], to = z?.[3] ?? after?.[2]; if (from == null || to == null || to <= from) return null;
  return { from: Math.max(0, from - 30, before ? before[3] - 30 : 0) / 1000, to: (after ? Math.min(to + 60, after[2] + 20) : to + 400) / 1000, at: (k) => ((find(k)?.[2] ?? from) - from) / 1000 };
}
/** A few words as the reader's reciter says them, or ash-Shuraim if theirs has no word timings. words: [surah, ayah, word] in order. Returns what to play: [{url, from, to, words}] */
export async function someWords(words) {
  const r = reciter(), groups = []; for (const w of words) { const g = groups.at(-1); if (g && g[0][0] === w[0] && g[0][1] === w[1]) g.push(w); else groups.push([w]); }
  for (const who of r.words ? [r, RECITERS[0]] : [RECITERS[0]]) {
    const out = await Promise.all(groups.map(async (g) => { const f = await file(g[0][0], g[0][1], who), x = span(f.segments, g[0][2], g.at(-1)[2]); return x && { url: f.url, name: who.name, ...x, words: g }; }));
    if (out.every(Boolean)) return out;
  }
  throw Error("no timings");
}
let silent = {};
function silence(sec) { // 8 kHz, 8 bit, mono
  sec = Math.max(0.5, Math.round(sec * 2) / 2);
  if (silent.sec === sec) return silent.url;
  if (silent.url) URL.revokeObjectURL(silent.url);
  const n = sec * 8000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), str = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, "data"); v.setUint32(40, n, true);
  silent = { sec, url: URL.createObjectURL(new Blob([b], { type: "audio/wav" })) };
  return silent.url;
}
const el = new Audio(); el.preload = "auto"; el.preservesPitch = true;
const next = new Audio(); next.preload = "auto"; next.muted = true;
export const player = { on: false, playing: false, loading: false, error: "", range: null, at: 0, round: 1, word: null, gap: false, listeners: new Set() };
const tell = () => player.listeners.forEach((f) => f(player));
export const current = () => (player.on ? fromGid(player.at) : null);
let priming = false; // iPhone only lets sound start inside the tap, so a blank clip starts there and the ayah replaces it
let ticket = 0, segs = [], secs = 0;

async function load(g, autoplay = true) {
  const mine = ++ticket; player.at = g; player.gap = false; player.word = null; player.error = ""; player.loading = true; tell();
  try {
    const [s, a] = fromGid(g), f = await file(s, a);
    if (mine !== ticket) return;
    segs = f.segments || []; priming = false; el.src = f.url; el.playbackRate = el.defaultPlaybackRate = get("set:speed");
    media();
    if (autoplay) await el.play();
    const n = g < player.range[1] ? g + 1 : player.range[0];
    if (n !== g) file(...fromGid(n)).then((x) => { if (mine === ticket) next.src = x.url; }).catch(() => {});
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
el.addEventListener("ended", () => {
  if (!player.on || priming) return;
  const gap = get("set:gap");
  if (!player.gap && gap && secs) { player.gap = true; player.word = null; ticket++; el.src = silence((secs / get("set:speed")) * gap + 0.4); el.playbackRate = el.defaultPlaybackRate = 1; el.play().catch(() => step(1)); tell(); return; }
  step(1);
});
el.addEventListener("loadedmetadata", () => { if (!player.gap && !priming) secs = el.duration; });
el.addEventListener("playing", () => { if (priming) return; player.playing = true; player.loading = false; tell(); tick(); });
el.addEventListener("pause", () => { if (!el.ended && !priming) { player.playing = false; tell(); } });
el.addEventListener("waiting", () => { player.loading = true; tell(); });
el.addEventListener("error", () => { if (!player.on || !el.src) return; player.loading = player.playing = false; player.error = navigator.onLine === false ? "No internet. Recitation needs a connection." : "This recording didn't load. Try again or pick another reciter."; tell(); });
let raf;
function tick() {
  cancelAnimationFrame(raf);
  if (!player.on || el.paused) return;
  if (!player.gap && segs.length) {
    const ms = el.currentTime * 1000 + 40; let w = null;
    for (const s of segs) { if (s[2] <= ms) w = s[1] - 1; else break; }
    if (w !== player.word) { player.word = w; tell(); }
  }
  raf = requestAnimationFrame(tick);
}
export function play(from, to) { // global ayah numbers
  player.on = true; player.range = [from, Math.max(from, to)]; player.round = 1; if (el.paused) { priming = true; el.src = silence(1); el.play().catch(() => {}); } load(from);
}
export function toggle() { if (el.paused) { if (player.error) load(player.at); else el.play().catch(() => load(player.at)); } else el.pause(); }
export function stop() { ticket++; cancelAnimationFrame(raf); player.on = player.playing = player.loading = false; player.word = null; player.error = ""; el.pause(); el.removeAttribute("src"); next.removeAttribute("src"); if (navigator.mediaSession) navigator.mediaSession.playbackState = "none"; tell(); }
export const skip = (d) => player.on && (d > 0 && player.at >= player.range[1] && get("set:times") && player.round >= get("set:times") ? stop() : step(d));
export function speed(v) { set("set:speed", v); if (!player.gap) el.playbackRate = el.defaultPlaybackRate = v; tell(); }
export function changeReciter(id) { set("set:reciter", id); if (player.on) load(player.at, player.playing); }
function media() {
  const m = navigator.mediaSession; if (!m) return;
  const [s, a] = fromGid(player.at);
  m.metadata = new MediaMetadata({ title: ref(s, a), artist: reciter().name, album: "Quran", artwork: [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }] });
  for (const [k, f] of [["play", toggle], ["pause", () => el.pause()], ["nexttrack", () => skip(1)], ["previoustrack", () => skip(-1)]]) try { m.setActionHandler(k, f); } catch {}
}
export { surah, gid };
