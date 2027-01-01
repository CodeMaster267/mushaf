// Stands in for the app's who.js in the practice copy: two made-up readers with sample data of their own. It never looks at who the real app is for.
import { READERS } from "../../app/src/readers.js";
const KEY = "practice.who", [one, two] = READERS.map((r) => r.id);
export let who = one;
try { if (localStorage.getItem(KEY) === two) who = two; } catch {}
export const switchTo = (id) => { try { localStorage.setItem(KEY, id); } catch {} location.reload(); };
export const mine = (key) => (who === one ? key : key.replace("practice.", `practice.${who}.`));
