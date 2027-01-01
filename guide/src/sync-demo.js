// Stands in for the app's backup service in the practice copy. Nothing leaves the phone.
import { set, keys } from "../../app/src/state.js";
import { who } from "../../app/src/who.js";
import { READERS } from "../../app/src/readers.js";
export const account = { ready: true, signedIn: true, claimed: true, reachable: true, chatgpt: true };
export const changed = new Set();
export let quizzes = [], replies = [];
fetch("quizzes.json").then((r) => r.json()).then((q) => { quizzes = who === READERS[0].id ? q : q.slice(1, 2); changed.forEach((f) => f()); }).catch(() => {});
const no = async () => { throw Error("This is the practice copy, so that's switched off here."); };
export const check = async () => account;
export const enable = no, pairNew = no, pairPoll = no, pairApprove = no, chatgptCode = no, chatgptOff = no, reset = no, sendClip = no, claudeCode = no, claudeOff = no;
export const claude = async () => ({ on: true });
const day = 864e5;
export const chatgpt = async () => ({ on: true, at: Date.now() - 9 * day, used: Date.now() - day });
export async function sync() { for (const k of keys("outbox:")) set(k, null); }
export const soon = () => {};
