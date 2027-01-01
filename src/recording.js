/**
 * Keeps the last take on this device, so a reload doesn't lose it. A new take replaces the old one.
 * If the browser refuses storage (private browsing), the take still lives in the page until it is closed.
 */
import { wav } from "./wav.js";

const RATE = 16000;
/** A microphone that is on gives more than this (-80 dB), even in a quiet room. */
const NOTHING = 1e-4;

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
    if (this.on) return;
    const at = pcm.findIndex((x) => Math.abs(x) > NOTHING);
    this.on = at >= 0;
    this.from += (this.on ? at : pcm.length) / RATE;
  }
  /** What was recorded from one second to another, as a playable file. */
  cut(from, to) {
    const out = [];
    let at = 0;
    for (const c of this.chunks) {
      const a = Math.max(0, Math.round(from * RATE) - at);
      const b = Math.min(c.length, Math.round(to * RATE) - at);
      if (b > a) out.push(c.subarray(a, b));
      at += c.length;
    }
    return new Blob([wav(out, RATE)], { type: "audio/wav" });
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
