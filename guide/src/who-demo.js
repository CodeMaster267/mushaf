// Stands in for the app's who.js in the practice copy, which keeps one set of sample data and can't change who the real app is for.
import { READERS } from "../../app/src/readers.js";
export let who = READERS[0].id;
try { const v = localStorage.getItem("quran.who"); if (READERS.some((r) => r.id === v)) who = v; } catch {}
export const switchTo = () => { throw Error("This is the practice copy, so that's switched off here."); };
export const mine = (key) => key;
