/**
 * Hears a recitation with the voice model, in the background so that the page stays smooth. The page has two of these. One
 * follows the reader: it hears only up to the present moment, so words light up as they are said. The other one listens
 * ahead: it also hears what comes after a sound, and answers some seconds later. Either can hear the same audio several
 * times over, slowed down by different amounts: one "ear" for each. An ear can be opened at any time and starts from the
 * beginning of the take, or hears only a few seconds of it once more.
 */
import * as ort from "onnxruntime-web/all";
import { fetchV6Verifier as fetchFile } from "../node_modules/@tilawa/core/dist/runtime/models.js";
import { ortBackend } from "../node_modules/@tilawa/core/dist/runtime/ort.js";
import { createV6StreamListener } from "../node_modules/@tilawa/core/dist/runtime/v6-listener.js";
import { cacheStorage, warmupV6Stream } from "../node_modules/@tilawa/core/dist/runtime/web.js";
import { MODEL_REGISTRY } from "@tilawa/core";
import { createWideListener } from "./wide.js";
import { Slower, join, lowered } from "./pace.js";
import model from "./model.json";

const RATE = 16000;
const say = (type, more) => postMessage({ type, ...more });

let listener; // makes a new listener, once the model is loaded
let step; // how much audio it hears at a time
let take = null; // { id, audio: everything recorded so far, ended, ears: Map of number -> { slowed, slower, listener, rest, queue, over, alone } }
let busy = false;

/** A file of the voice model. It is downloaded once and then kept on the device. */
const file = (name, onProgress) =>
  fetchFile({ verifier: { id: name, version: model.version, file: `${name}.onnx`, base: new URL("model/", location.href).href, ...model[name] }, storage: cacheStorage("voice-model"), onProgress }).then((r) => r.bytes);

async function load(ahead) {
  ort.env.wasm.wasmPaths = new URL("ort/", location.href).href;
  ort.env.wasm.numThreads = 1;
  const follow = await file("follow", (n, total) => say("loading", { fraction: n / total }));
  if (ahead) {
    // To listen ahead, the same model is wired up differently: that file takes the weights from the other one.
    const backend = await ortBackend(ort, await file("ahead"), "wasm", { executionProviders: ["wasm"], externalData: [{ path: "follow.onnx", data: follow }] });
    listener = (stretch) => createWideListener(model.tokens, backend, stretch);
    step = RATE;
    const first = listener(); // the first run is slow
    await first.pushAudio(new Float32Array(RATE));
    await first.end();
  } else {
    const { manifest } = MODEL_REGISTRY.tiers.find((t) => t.tier === "lite");
    const backend = await ortBackend(ort, follow, "wasm", { executionProviders: ["wasm"] });
    await warmupV6Stream(backend, manifest);
    listener = () => createV6StreamListener(manifest, backend, { topK: manifest.vocabSize });
    step = 5120;
  }
  say("ready");
}

/** Puts audio in an ear's queue, in pieces of one step. last: also what is left at the end. */
function queue(ear, pcm, last = false) {
  const x = join([ear.rest, pcm]);
  let i = 0;
  for (; i + step <= x.length || (last && i < x.length); i += step) ear.queue.push(x.slice(i, i + step));
  ear.rest = x.slice(i);
}

const ear = (slowed, stretch) => ({ slowed, slower: new Slower(slowed), listener: listener(stretch), rest: new Float32Array(0), queue: [], over: false });

function open({ ear: n, slowed }) {
  const e = ear(slowed);
  for (const pcm of take.audio) queue(e, e.slower.push(pcm));
  if (take.ended) queue(e, e.slower.rest(), true);
  take.ears.set(n, e);
}

/** An ear for these seconds alone. */
function again({ ear: n, slower, lower, pcm }) {
  const e = { ...ear(slower, Infinity), slowed: slower * lower, alone: true };
  queue(e, lowered(join([e.slower.push(pcm), e.slower.rest()]), lower), true);
  take.ears.set(n, e);
}

const whole = () => [...take.ears.values()].filter((e) => !e.alone);

function hear(pcm) {
  take.audio.push(pcm);
  for (const e of whole()) queue(e, e.slower.push(pcm));
}

function end() {
  take.ended = true;
  for (const e of whole()) queue(e, e.slower.rest(), true);
}

/** Seconds of the recording that an ear still has to hear. */
const left = (ear) => ear.queue.reduce((n, x) => n + x.length, 0) / RATE / ear.slowed;

/** The ear to serve next. The one opened first comes first: the page follows the reader by it. */
const next = (t) => [...t.ears].find(([, e]) => e.queue.length || ((t.ended || e.alone) && !e.over));

async function work() {
  if (busy) return;
  busy = true;
  try {
    for (let t, found; (t = take) && (found = next(t)); ) {
      const [n, ear] = found;
      let chunks;
      if (ear.queue.length) chunks = await ear.listener.pushAudio(ear.queue.shift(), RATE);
      else {
        ear.over = true;
        chunks = await ear.listener.end();
      }
      if (t.ears.get(n) === ear && (chunks.length || ear.over)) say("heard", { id: t.id, ear: n, evidence: chunks.map((c) => c.evidence), left: left(ear), over: ear.over });
      await new Promise((r) => setTimeout(r)); // lets new audio in
    }
  } finally {
    busy = false;
  }
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "load") return await load(data.ahead);
    if (data.type === "start") take = { id: data.id, audio: [], ended: false, ears: new Map() };
    else if (take?.id !== data.id) return;
    else if (data.type === "open") open(data);
    else if (data.type === "again") again(data);
    else if (data.type === "close") take.ears.delete(data.ear);
    else if (data.type === "audio") hear(data.pcm);
    else if (data.type === "end") end();
    await work();
  } catch (e) {
    say("failed", { message: String(e?.message ?? e) });
  }
};
