/** The page's side of ear.js. */
export class Ears {
  #ahead;
  #worker;
  #loaded;
  #id = 0;
  #count = 0;
  #open = new Map(); // number -> { heard, left, over, done, fail }
  #held = new Float32Array(1600); // the microphone gives a few samples at a time; they go on in tenths of a second
  #fill = 0;

  /** ahead: whether these ears also hear what comes after a sound, or only follow the reader. */
  constructor(ahead) {
    this.#ahead = ahead;
  }

  /** Downloads the voice model (once, it is kept on the device) and gets it ready. */
  load(onProgress = () => {}) {
    return (this.#loaded ??= new Promise((resolve, reject) => {
      const fail = (e) => {
        this.#loaded = undefined;
        this.#worker?.terminate();
        reject(e);
        for (const ear of this.#open.values()) ear.fail(e);
      };
      this.#worker = new Worker(new URL("ear.js", location.href), { type: "module" });
      this.#worker.onerror = (e) => fail(new Error(e.message || "The voice model couldn't start"));
      this.#worker.onmessage = ({ data }) => {
        if (data.type === "loading") return onProgress(data.fraction);
        if (data.type === "ready") return resolve();
        if (data.type === "failed") return fail(new Error(data.message));
        const ear = data.id === this.#id && this.#open.get(data.ear);
        if (!ear) return;
        ear.left = data.left;
        for (const e of data.evidence) ear.heard(e);
        if (data.over) ear.done();
      };
      this.#worker.postMessage({ type: "load", ahead: this.#ahead });
    }));
  }

  #tell(type, more, transfer) {
    this.#worker.postMessage({ type, id: this.#id, ...more }, transfer ?? []);
  }

  /** Starts a new take. */
  start() {
    this.#id++;
    this.#count = 0;
    this.#fill = 0;
    this.#open.clear();
    this.#tell("start");
  }

  /**
   * Opens an ear, which hears the take from its beginning, slowed down. heard(evidence) is called as it goes. Returns
   * { left: seconds to go, over: a promise }.
   */
  open(slowed, heard) {
    const ear = this.#add(heard);
    this.#tell("open", { ear: ear.number, slowed });
    return ear;
  }

  /**
   * The same for an ear that hears only these seconds of the take, slower and with the voice lower. Its turn comes when the
   * others have nothing to do.
   */
  again({ slower, lower }, pcm, heard) {
    const ear = this.#add(heard);
    this.#tell("again", { ear: ear.number, slower, lower, pcm }, [pcm.buffer]);
    return ear;
  }

  #add(heard) {
    const number = this.#count++;
    const ear = { number, heard, left: 0 };
    ear.over = new Promise((done, fail) => Object.assign(ear, { done, fail }));
    ear.over.catch(() => {});
    this.#open.set(number, ear);
    return ear;
  }

  close(ear) {
    this.#open.delete(ear.number);
    this.#tell("close", { ear: ear.number });
  }

  /** Audio of the take, 16 kHz. */
  push(pcm) {
    for (let i = 0; i < pcm.length; ) {
      const piece = pcm.subarray(i, i + this.#held.length - this.#fill);
      this.#held.set(piece, this.#fill);
      this.#fill += piece.length;
      i += piece.length;
      if (this.#fill === this.#held.length) this.#pass();
    }
  }

  #pass() {
    const pcm = this.#held.slice(0, this.#fill);
    this.#fill = 0;
    this.#tell("audio", { pcm }, [pcm.buffer]);
  }

  /** No more audio. */
  end() {
    this.#pass();
    this.#tell("end");
  }
}
