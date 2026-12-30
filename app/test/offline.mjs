// Offline reading, and the order things play in with repeats and silences.
import { serve, chromium } from "./shot.mjs";
const s = await serve(8126), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); let bad = 0; const ok = (n, v, x = "") => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n, x); };
const c = await b.newContext({ viewport: { width: 440, height: 956 } }), p = await c.newPage(); p.on("pageerror", (e) => ok("no errors", false, e.stack));
const n = 8000 * 0.4, wav = Buffer.alloc(44 + n, 128); wav.write("RIFF"); wav.writeUInt32LE(36 + n, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(n, 40);
await c.route(/api\.quran|jsdelivr/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); return r.fulfill({ json: { audio_files: Array.from({ length: 7 }, (_, i) => ({ verse_key: `1:${i + 1}`, url: `X/${i + 1}.mp3`, segments: [[0, 1, 0, 150], [1, 2, 150, 390]] })) }, headers: { "access-control-allow-origin": "*" } }); }); await c.route(/verses\.quran/, (r) => r.fulfill({ body: wav, contentType: "audio/wav" }));
await p.goto("http://localhost:8126/"); await p.waitForTimeout(600);
const log = await p.evaluate(async () => { const { player, set } = __t, out = []; set("set:times", 2); set("set:gap", 1); let last; player.listeners.add((x) => { const k = x.on ? `${x.at}${x.gap ? "g" : ""}` : "end"; if (k !== last) out.push((last = k)); }); const w = new Promise((r) => player.listeners.add((x) => !x.on && setTimeout(r, 50))); __t.play(1, 2); await w; set("set:times", 1); set("set:gap", 0); return out.join(" "); });
ok("range of 2 played twice with silences", log === "1 1g 2 2g 1 1g 2 2g end", log);
await p.waitForFunction(async () => { for (const k of await caches.keys()) if (k.startsWith("data-") && (await (await caches.open(k)).keys()).length >= 149) return true; }, null, { timeout: 25000, polling: 500 }); ok("mushaf kept on the phone", true);
await c.setOffline(true); s.closeAllConnections(); s.close();
await p.reload(); await p.waitForTimeout(700); await p.evaluate(() => __t.go(500)); await p.waitForTimeout(500); ok("opens offline at any page", await p.evaluate(() => __t.app.page?.n === 500));
ok("word meanings offline", await p.evaluate(async () => (await __t.B.json("words/45")).length > 0));
console.log(bad ? `${bad} FAILED` : "all passed"); await b.close();
