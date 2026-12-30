// A buzz the reader feels where the phone allows it, and hears everywhere. iPhone gives web apps no vibration without a
// finger on the screen (closed in iOS 26.5), so there it's a short low buzz from the speaker.
let ctx, sw;
/** Has to run inside a tap once, or iPhone keeps the sound off. */
export function ready() {
  try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== "running") ctx.resume().catch(() => {}); } catch {}
  if (!sw && !navigator.vibrate) { sw = document.createElement("label"); sw.innerHTML = '<input type="checkbox" switch tabindex="-1">'; sw.setAttribute("aria-hidden", "true"); sw.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none"; document.body.append(sw); }
}
export function buzz() {
  ready();
  if (navigator.vibrate?.([60, 50, 60])) return;
  sw?.click(); // still taps the finger on iPhones that allow it
  if (!ctx) return;
  const play = () => { for (const at of [0, 0.12]) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.01 + at; o.type = "square"; o.frequency.value = 165; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.008); g.gain.setValueAtTime(0.14, t + 0.06); g.gain.linearRampToValueAtTime(0, t + 0.08); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.09); } };
  ctx.state === "running" ? play() : ctx.resume().then(play).catch(() => {});
}
