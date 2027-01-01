// Asks who is reading, once on each phone, and then starts the app itself.
import { READERS } from "./readers.js";
import { who, choose } from "./who.js";
import { el, fit } from "./ui.js";

const app = () => import("./main.js");
if (who) app(); else ask();

function ask() {
  fit(); addEventListener("resize", fit);
  const name = ({ id, name }) => el("button", { type: "button", "aria-label": `I'm ${name}`, onclick: (e) => pick(id, e.currentTarget) }, name), [a, b] = READERS.map(name);
  const box = el("section", { class: "who", role: "dialog", "aria-label": `Are you ${READERS[0].name} or ${READERS[1].name}?` }, el("p", {}, "Are you"), a, el("div", { class: "or", "aria-hidden": "true" }, el("i", {}, "or")), b, el("small", {}, "It asks once on this phone. You can switch under More."));
  async function pick(id, button) {
    if (box.classList.contains("picked")) return;
    choose(id); button.classList.add("on"); box.classList.add("picked"); removeEventListener("resize", fit);
    try { const seen = new Promise((r) => setTimeout(r, 320)); await (await app()).ready; await seen; } catch { location.reload(); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => { box.classList.add("out"); setTimeout(() => box.remove(), 420); }));
  }
  document.getElementById("phone").append(box);
}
