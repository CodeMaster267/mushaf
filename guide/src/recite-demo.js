// Stands in for the app's recite.js in the guide itself, so a question there can be answered by a made-up recitation. Nothing is listened to.
import { recite } from "./listen-demo.js";
import { someWords } from "../../app/src/audio.js";
import * as sound from "../../app/src/sound.js";
export { open as openMic } from "../../app/src/mic.js";
export const ready = true, checks = { on: false, test: false }, warmSound = sound.ready, lend = sound.lend;
export const warm = async () => ({ recite: (o) => recite({ ...o, clean: true }) });
let speaking; export const quiet = () => { speaking?.stop(); speaking = null; };
/** A reciter says these words, for someone who asks for help. */
export async function speak(words, mine) { const list = await someWords(words); if (!mine()) return; const p = await sound.stretch(list, mine); if (!mine()) return p.stop(); speaking = p; await p.done; speaking = null; }
