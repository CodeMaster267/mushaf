// What the guide teaches, in order. demo(box) builds what's touched on this page; steps are for the practice copy.
import * as D from "./demos.js";
const doc = (t) => t.doc, q = (t, s) => doc(t).querySelector(s), title = (t) => q(t, ".sheet.in h2")?.textContent || "";
const shown = (t) => { const v = t.H.hiddenOn(t.app.page); return v.shown.size; };
export const CHAPTERS = [
  { id: "turn", title: "Turn and find pages", short: "Swipe, zoom, jump by name or by voice", demo: D.turn,
    lead: "Drag the page to the right for the next one, the way a printed mushaf turns.",
    also: ["Tap the page to bring up the controls. Tap again and only the page is left.", "Pinch to zoom in on small writing.", "The app opens on the page you left."],
    steps: [
      { say: "Drag the page to the right to go to the next one.", from: (t) => t.pager.n, ok: (t, was) => t.pager.n !== was },
      { say: "Tap the page once to bring up the controls.", ok: (t) => q(t, ".dock.in") },
      { say: "Tap Go to, then choose Al-Kahf from the list.", ok: (t) => t.B.index && t.app.page?.first.s === 18 },
    ] },
  { id: "hide", title: "Hide words", short: "Test your memory on any page", demo: D.hide,
    lead: "Set it to 100% and keep the first word of each ayah. Recite from those, and tap a gap when you're stuck.",
    also: ["Swipe up on the page to bring up the slider.", "Every visit to a page hides different words, so you can't learn the gaps."],
    steps: [
      { say: "Swipe up on the page to bring up the slider.", ok: (t) => title(t) === "Hide words" },
      { say: "Drag the slider to 30% or more.", ok: (t) => t.get("set:hide") >= 30 },
      { say: "Close the panel, then tap a gap to see its word.", from: (t) => (t.app.page ? shown(t) : 0), ok: (t, was) => t.app.page && shown(t) > was && !q(t, ".sheet.in") },
    ] },
  { id: "hold", title: "Hold an ayah", short: "Translation, meanings, bookmarks", demo: D.hold,
    lead: "Press and hold any word. A menu opens for that ayah and that word.",
    also: ["Tap the word at the top of the menu for its meaning, root and dictionary form.", "Your three translations open together. You can add any other from Choose translations."],
    steps: [
      { say: "Press and hold any word until the menu opens.", ok: (t) => q(t, ".menu.in") },
      { say: "Tap Translation.", ok: (t) => q(t, ".sheet.in .tr") },
      { say: "Close that, hold an ayah again and tap Bookmark.", from: () => 0, ok: (t) => t.marks() > 0 },
      { say: "Hold a word once more, then tap the word at the top of the menu.", ok: (t) => [...doc(t).querySelectorAll(".sheet.in .lab")].some((x) => x.textContent === "Dictionary form" || x.textContent === "Meaning") },
    ] },
  { id: "listen", title: "Listen and repeat", short: "Shuraim, word by word", demo: D.listen,
    lead: "Each word lights up as Shuraim recites it. Repeat the part you're learning as many times as you like.",
    also: ["Choose Same length under silence, and the app waits after each ayah while you say it back.", "It keeps playing when the phone is locked.", "There are 44 reciters. Twelve light up each word, the others light up the ayah."],
    steps: [
      { say: "Tap the page, then tap Listen.", ok: (t) => title(t) === "Listen" },
      { say: "Under Repeat, choose 3.", ok: (t) => t.get("set:times") === 3 },
      { say: "Tap Play. Turn your sound on.", ok: (t) => t.player.on },
      { say: "Tap the cross at the bottom to stop.", ok: (t) => !t.player.on },
    ] },
  { id: "mark", title: "Mark how well you know it", short: "Smooth, shaky or forgot", demo: D.mark,
    lead: "After reciting a page, tap the page and say how it went. One tap is enough.",
    also: ["More, then Your pages, shows all of them. Choose Shaky or Forgot there to see what has waited longest."],
    steps: [
      { say: "Recite this page, then tap it to bring up the controls.", ok: (t) => q(t, ".dock.in") },
      { say: "Tap Shaky, or whichever is true.", from: (t) => t.grade(), ok: (t, was) => t.grade() !== was && t.grade() },
      { say: "Tap More, then Your pages.", ok: (t) => title(t) === "Your pages" },
    ] },
  { id: "test", title: "Test yourself", short: "Four kinds of test", demo: D.test,
    lead: "The app picks an ayah from the pages you know, and you do the rest from memory.",
    also: ["At the top of Test you choose where the ayahs come from: pages you know, this page, this surah or this juz."],
    steps: [
      { say: "Tap the page, then tap Test.", ok: (t) => title(t) === "Test yourself" },
      { say: "Choose What comes next.", ok: (t) => t.Q.active },
      { say: "Recite the next ayah, then tap Show.", ok: (t) => [...doc(t).querySelectorAll(".bar button")].some((b) => b.textContent === "Got it") },
      { say: "Say how it went: Missed or Got it.", from: (t) => t.answers(), ok: (t, was) => t.answers() > was },
    ] },
  { id: "chatgpt", title: "Get quizzes from ChatGPT", short: "Made from the pages you find hard", demo: D.chatgpt,
    lead: "Your ChatGPT is connected to the app. Ask it for a quiz and it appears under Test.",
    also: ["In the ChatGPT app, start with @Quran.", "It can see the pages you marked and what you missed. It can add quizzes and nothing else.", "Every question is about the ayahs themselves, and the app writes the Quran text, not ChatGPT."],
    steps: [
      { say: "Tap the page, tap Test, and find Made for you.", ok: (t) => title(t) === "Test yourself" },
      { say: "Open one of the sample quizzes.", ok: (t) => t.quizNames().includes(title(t)) },
      { say: "Answer the first question.", ok: (t) => t.answers() > 0 },
    ] },
  { id: "look", title: "Make it yours", short: "Three mushafs, tajweed, light or dark", demo: D.look,
    lead: "Choose the script you read from. Each keeps its own page layout.",
    steps: [
      { say: "Tap the page, then tap More.", ok: (t) => title(t) === "More" },
      { say: "Switch the mushaf to Madani.", ok: (t) => t.get("set:layout") === "madani" },
      { say: "Turn the tajweed colours off.", ok: (t) => t.get("set:tajweed") === false },
    ] },
  { id: "help", title: "Keep it safe, get help", short: "Offline, backup and reporting a bug", demo: D.safe,
    lead: "Most of the app works with no internet, and your marks are backed up.",
    steps: [
      { say: "Tap the page, tap More, then Report a bug or ask for a feature.", ok: (t) => title(t) === "Tell Claude" },
      { say: "Write anything and tap Send. In this copy it isn't sent to anyone.", ok: (t) => t.sent() },
    ] },
];
