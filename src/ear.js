/**
 * Hears a recitation with the voice model, in the background so that the page stays smooth. Every ear hears the same
 * audio slowed down by its own factor. The first ear goes first: words light up as it hears them, and only marks wait
 * for the others.
 */
import * as ort from "onnxruntime-web/all";
import { fetchModel } from "../node_modules/@tilawa/core/dist/runtime/models.js";
import { ortBackend } from "../node_modules/@tilawa/core/dist/runtime/ort.js";
import { createV6StreamListener } from "../node_modules/@tilawa/core/dist/runtime/v6-listener.js";
import { cacheStorage, warmupV6Stream } from "../node_modules/@tilawa/core/dist/runtime/web.js";
import { withBase } from "../node_modules/@tilawa/core/dist/runtime/registry.js";
import { MODEL_REGISTRY } from "@tilawa/core";
import { Slower } from "./pace.js";

const RATE = 16000;
const STEP = 5120; // what the model hears at a time, 0.32 s
const registry = withBase(MODEL_REGISTRY, "https://tilawa.dev/v6/");
const say = (type, more) => postMessage({ type, ...more });

let model; // { manifest, backend }, once loaded
let take = null; // { id, ended, ears: [{ slower, listener, queue, over }] }
let busy = false;

async function load() {
  const { tier, bytes } = await fetchModel({
    tier: "lite",
    registry,
    storage: cacheStorage(),
    onProgress: (n, total) => say("loading", { fraction: n / total }),
  });
  ort.env.wasm.wasmPaths = new URL("ort/", location.href).href;
  ort.env.wasm.numThreads = 1;
  const backend = await ortBackend(ort, bytes, "wasm", { executionProviders: ["wasm"] });
  await warmupV6Stream(backend, tier.manifest);
  model = { manifest: tier.manifest, backend };
  say("ready");
}

function start({ id, slowed }) {
  take = {
    id,
    ended: false,
    ears: slowed.map((s) => ({ slower: new Slower(s), listener: createV6StreamListener(model.manifest, model.backend, { topK: model.manifest.vocabSize }), queue: [], over: false })),
  };
}

function hear(pcm) {
  for (const ear of take.ears) {
    const x = ear.slower.push(pcm);
    for (let i = 0; i < x.length; i += STEP) ear.queue.push(x.slice(i, i + STEP));
  }
}

function end() {
  for (const ear of take.ears) {
    const x = ear.slower.rest();
    if (x.length) ear.queue.push(x);
  }
  take.ended = true;
}

/** Seconds of audio that the ears still have to hear. */
const left = (t) => t.ears.reduce((n, e) => n + e.queue.reduce((m, x) => m + x.length, 0), 0) / RATE;

async function work() {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const t = take;
      const i = t ? t.ears.findIndex((e) => e.queue.length || (t.ended && !e.over)) : -1;
      if (i < 0) break;
      const ear = t.ears[i];
      let chunks;
      if (ear.queue.length) chunks = await ear.listener.pushAudio(ear.queue.shift(), RATE);
      else {
        ear.over = true;
        chunks = await ear.listener.end();
      }
      if (chunks.length || ear.over) say("heard", { id: t.id, ear: i, evidence: chunks.map((c) => c.evidence), left: left(t) });
      if (t.ended && t.ears.every((e) => e.over)) {
        say("ended", { id: t.id });
        if (take === t) take = null;
      }
      await new Promise((r) => setTimeout(r)); // lets new audio in
    }
  } finally {
    busy = false;
  }
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "load") return await load();
    if (data.type === "start") start(data);
    else if (take?.id !== data.id) return;
    else if (data.type === "audio") hear(data.pcm);
    else if (data.type === "end") end();
    await work();
  } catch (e) {
    say("failed", { message: String(e?.message ?? e) });
  }
};
