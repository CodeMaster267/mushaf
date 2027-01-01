// Who is using the app on this phone. It's settled before anything else starts and stays put until the next start, so one person's marks can never land with the other's.
import { READERS } from "./readers.js";
const KEY = "quran.who";
export let who = null;
try { const v = localStorage.getItem(KEY); if (READERS.some((r) => r.id === v)) who = v; } catch {}
const put = (id) => { try { localStorage.setItem(KEY, id); } catch {} };
export const choose = (id) => { who = id; put(id); };
export const switchTo = (id) => { put(id); location.reload(); };
const first = () => !who || who === READERS[0].id; // Muhammad used the app before it asked, so theirs are the plain names
/** The name something of this person's is kept under on the phone. */
export const mine = (key) => (first() ? key : key.replace("quran.", `quran.${who}.`));
/** Where this person's backup is on the server. */
export const api = (path) => `api/${first() ? "" : who + "/"}${path}`;
