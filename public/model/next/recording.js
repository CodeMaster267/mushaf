/**
 * Keeps the last take on this device, so a reload doesn't lose it. A new take replaces the old one.
 * If the browser refuses storage (private browsing), the take still lives in the page until it is closed.
 */
import { wav } from "./wav.js";

const RATE = 16000;
/** A microphone that is on gives more than this (-80 dB), even in a quiet room. */
const NOTHING = 1e-4;
/** How loud it is gets measured over so many samples, 50 ms, and only in the first five seconds. */
const STEP = RATE / 20;
const FIRST = 100;
/** At least this loud right from the start, next to how loud the recitation mostly is: that is a voice, not the room. */
const LOUD = 0.5;

const open = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open("recitation", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("take", { autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
let db;
async function store(work) {
  try {
    db ??= await open();
    const t = db.transaction("take", "readwrite");
    const r = work(t.objectStore("take"));
    return await new Promise((resolve, reject) => ((t.oncomplete = () => resolve(r?.result)), (t.onerror = t.onabort = () => reject(t.error))));
  } catch (e) {
    console.warn("Recording not kept on this device:", e);
  }
}

export class Recording {
  constructor(name = "") {
    this.name = name;
    this.chunks = [];
    this.stored = 0;
    this.on = false; // whether the microphone has given anything yet
    this.from = 0; // and when it began to, in seconds
    this.levels = []; // how loud it was from then on
    this.power = this.count = 0;
  }
  static async start(name) {
    await store((s) => (s.clear(), s.add(name)));
    return new Recording(name);
  }
  static async last() {
    const [name, ...chunks] = (await store((s) => s.getAll())) ?? [];
    const r = new Recording(name);
    r.chunks = chunks;
    r.stored = chunks.length;
    return r;
  }
  push(pcm) {
    this.chunks.push(pcm.slice());
    let i = 0;
    if (!this.on) {
      i = pcm.findIndex((x) => Math.abs(x) > NOTHING);
      this.on = i >= 0;
      if (!this.on) i = pcm.length;
      this.from += i / RATE;
    }
    for (; i < pcm.length && this.levels.length < FIRST; i++) {
      this.power += pcm[i] ** 2;
      if (++this.count < STEP) continue;
      this.levels.push(Math.sqrt(this.power / STEP));
      this.power = this.count = 0;
    }
  }
  /** Whether the reader was reciting already when the microphone came on. */
  get begun() {
    const [a, b] = this.levels;
    const usual = [...this.levels].sort((x, y) => x - y)[Math.floor(0.7 * this.levels.length)];
    return this.levels.length > 20 && Math.min(a, b) > LOUD * usual;
  }
  /** What was recorded from one second to another, in pieces. */
  sound(from, to) {
    const out = [];
    let at = 0;
    for (const c of this.chunks) {
      const a = Math.max(0, Math.round(from * RATE) - at);
      const b = Math.min(c.length, Math.round(to * RATE) - at);
      if (b > a) out.push(c.subarray(a, b));
      at += c.length;
    }
    return out;
  }
  /** The same as a playable file. */
  cut(from, to) {
    return new Blob([wav(this.sound(from, to), RATE)], { type: "audio/wav" });
  }
  /** How many seconds there are so far. */
  get length() {
    return this.chunks.reduce((n, c) => n + c.length, 0) / RATE;
  }
  /** Writes what was added since the last call. */
  keep() {
    const fresh = this.chunks.slice(this.stored);
    this.stored = this.chunks.length;
    return fresh.length ? store((s) => void fresh.forEach((c) => s.add(c))) : undefined;
  }
  file() {
    return new File([wav(this.chunks, RATE)], `recitation-${this.name}.wav`, { type: "audio/wav" });
  }
}
