// Stands in for "Jump by voice" in the practice copy: it always hears the same ayah, and the microphone stays off.
export function listen({ onStatus, onFound, onLevel }) {
  onStatus("Sample recitation. Your microphone is off in this copy.");
  const beat = setInterval(() => onLevel(-50 + Math.random() * 40), 110), t = setTimeout(() => { stop(); onFound(67, 5); }, 2600), stop = async () => { clearInterval(beat); clearTimeout(t); };
  return stop;
}
