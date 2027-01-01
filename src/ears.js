/** The page's side of ear.js. */
export class Ears {
  #worker;
  #loaded;
  #id = 0;
  #heard = () => {};
  #ended;

  /** Downloads the voice model (once, it is kept on the device) and gets it ready. */
  load(onProgress = () => {}) {
    return (this.#loaded ??= new Promise((resolve, reject) => {
      const fail = (e) => {
        this.#loaded = undefined;
        this.#worker?.terminate();
        reject(e);
        this.#ended?.reject(e);
      };
      this.#worker = new Worker(new URL("ear.js", location.href), { type: "module" });
      this.#worker.onerror = (e) => fail(new Error(e.message || "The voice model couldn't start"));
      this.#worker.onmessage = ({ data }) => {
        if (data.type === "loading") onProgress(data.fraction);
        else if (data.type === "ready") resolve();
        else if (data.type === "failed") fail(new Error(data.message));
        else if (data.id !== this.#id) return;
        else if (data.type === "heard") this.#heard(data);
        else if (data.type === "ended") this.#ended?.resolve();
      };
      this.#worker.postMessage({ type: "load" });
    }));
  }

  /** Starts a new take. slowed: how many times slower each ear hears it. heard({ ear, evidence, left }): called as they go. */
  start(slowed, heard) {
    this.#heard = heard;
    this.#ended = Promise.withResolvers?.() ?? deferred();
    this.#ended.promise.catch(() => {});
    this.#worker.postMessage({ type: "start", id: ++this.#id, slowed });
  }

  /** Audio of the take, 16 kHz. */
  push(pcm) {
    const copy = Float32Array.from(pcm);
    this.#worker.postMessage({ type: "audio", id: this.#id, pcm: copy }, [copy.buffer]);
  }

  /** No more audio. Resolves once every ear has heard all of it. */
  end() {
    this.#worker.postMessage({ type: "end", id: this.#id });
    return this.#ended.promise;
  }
}

function deferred() {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
}
