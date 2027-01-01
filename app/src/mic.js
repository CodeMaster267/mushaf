// The microphone. An iPhone only hands it over well when it's asked for in the tap itself, so it's opened before anything is loaded or waited for.
// After the app has been in the background it can also hand over one that stays silent, or a clock that stands still, and say nothing about it. So nobody is told to recite before real sound has come in.
const WANT = { audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }, TRY = 1200, WAIT = 20000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), soon = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), wait(ms)]), trouble = (reason) => Object.assign(Error(`microphone: ${reason}`), { reason });
/** Has to be called inside the tap, first thing. Returns {context, stream, heard, release}. */
export function open() {
  let context, stream, over = false, ticket = 0;
  const wake = () => { try { context?.close().catch(() => {}); } catch {} context = new (window.AudioContext || window.webkitAudioContext)(); context.resume().catch(() => {}); };
  const ask = () => { const mine = ++ticket; stream = (async () => { if (!navigator.mediaDevices?.getUserMedia) throw trouble("missing"); return navigator.mediaDevices.getUserMedia(WANT); })(); stream.then((s) => (over || mine !== ticket) && shut(s), () => {}); };
  const shut = (s) => s.getTracks().forEach((t) => t.stop());
  /** Whether sound comes in. Even a quiet room is never exactly zero. */
  async function hears(s) {
    let from, tap, mute; const b = new Float32Array(2048), c = context, t0 = c.currentTime, end = performance.now() + TRY;
    try {
      from = c.createMediaStreamSource(s); tap = c.createAnalyser(); tap.fftSize = 2048; mute = c.createGain(); mute.gain.value = 0; from.connect(tap).connect(mute).connect(c.destination);
      while (performance.now() < end && !over) { await wait(50); tap.getFloatTimeDomainData(b); if (c.currentTime > t0 && b.some((v) => v !== 0)) return true; }
      return false;
    } catch { return false; } finally { try { from?.disconnect(); tap?.disconnect(); mute?.disconnect(); } catch {} }
  }
  const allowed = async () => { try { return await Promise.race([stream, wait(WAIT).then(() => { throw trouble("waiting"); })]); } catch (e) { throw e.reason ? e : trouble(/NotAllowed|PermissionDenied|Security/.test(e?.name) ? "denied" : "missing"); } };
  try { wake(); } catch {} ask();
  return {
    get context() { return context; },
    get stream() { return stream; },
    /** Waits until it's allowed and heard. What doesn't come in is started again in the ways that bring it back. */
    async heard(note = () => {}) {
      let settled = false; stream.then(() => (settled = true), () => (settled = true)); await wait(0); if (!settled) note("Allow the microphone"); let s = await allowed();
      for (const fix of [null, () => soon(context.suspend().then(() => context.resume()), 600), () => { wake(); return soon(context.resume(), 600); }, async () => { shut(s); wake(); ask(); s = await allowed(); await soon(context.resume(), 600); }]) {
        if (over) return; if (fix) { note("Starting the microphone"); await fix(); } if (over || (await hears(s))) return;
      }
      throw trouble("silent");
    },
    release() { if (over) return; over = true; stream.then(shut, () => {}); try { context?.close().catch(() => {}); } catch {} },
  };
}
