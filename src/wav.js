/** 16-bit mono WAV file bytes from chunks of float samples. */
export function wav(chunks, rate) {
  const n = chunks.reduce((t, c) => t + c.length, 0);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, n * 2, true);
  let at = 44;
  for (const c of chunks) for (const x of c) v.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true), (at += 2);
  return v.buffer;
}
