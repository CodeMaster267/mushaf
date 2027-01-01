// The rules for ChatGPT's quizzes, against the real data.
import assert from "node:assert/strict"; import fs from "node:fs";
import { HELP } from "../worker/help.js"; import { plain } from "../src/alike.js"; import { ends } from "../src/ends.js";
import { prepare, make, endings, lookalikes, swaps, TYPES, ayahOf, pageSpans } from "../worker/quizmaker.js";
const J = (n) => JSON.parse(fs.readFileSync(new URL(`../public/data/${n}.json`, import.meta.url))), d = prepare(J("text/hafs"), J("similar"), J("index"));
let fair = 0, three = 0;
for (const k of Object.keys(d.similar)) {
  const [s, a] = ayahOf(d, k), e = endings(d, s, a); if (!e) continue; fair++; if (e.others.length > 1) three++;
  const { questions: [q] } = make(d, [{ type: "similar_ayahs", ayah: k }]), text = (o) => d.words(...o.ayah).slice(...o.only).join(" ");
  assert.deepEqual(q.options[q.answer].ayah, [s, a], k); assert.equal(q.options[q.answer].only[0], q.only[1], k);
  assert.equal(new Set(q.options.map(text)).size, q.options.length, `${k}: two options read the same`); assert.ok(q.options.every((o) => text(o)), `${k}: an option is empty`); assert.ok(q.only[1] > 0);
  const first = q.options.map((o) => d.words(...o.ayah)[o.only[0]]); assert.ok(first.every((w, i) => i === q.answer || w !== first[q.answer]), `${k}: a wrong ending starts like the right one`);
}
console.log(`${fair} ayahs make a similar-ayahs question, ${three} with three endings`); assert.ok(fair > 500);
const bad = (q, re) => { const r = make(d, [q]); assert.ok(r.errors && re.test(r.errors[0]), JSON.stringify([q, r])); };
bad({ type: "trivia", ayah: "18:1" }, /Other kinds/); bad({ type: "what_comes_next", ayah: "18:1", question: "What does Al-Kahf mean?" }, /remove "question"/);
bad({ type: "what_comes_next", ayah: "18:111" }, /real one/); bad({ type: "which_page", ayah: "115:1" }, /real one/); bad({ type: "which_page", ayah: "0:1" }, /real one/); bad({ type: "what_comes_next", ayah: "18:110" }, /only 0 ayahs/);
bad({ type: "carry_on", ayah: "18:108", count: 3 }, /only 2 ayahs/); bad({ type: "what_comes_next", ayah: "55:13" }, /word for word/); bad({ type: "which_page", ayah: "2:1" }, /word for word/); bad({ type: "similar_ayahs", ayah: "1:1" }, /find_similar_ayahs/); bad({ type: "which_page", ayah: "2:255", count: 2 }, /only for carry_on/); bad(null, /needs a type/);
assert.match(make(d, [{ type: "which_page", ayah: "2:255" }, { type: "which_page", ayah: "2:255" }]).errors[0], /Question 2.*already/);
assert.deepEqual(make(d, [{ type: "carry_on", ayah: "18:1" }]).questions, [{ type: "recite", ayah: [18, 1], count: 3 }]);
bad({ type: "what_comes_before", ayah: "18:1" }, /first ayah/); bad({ type: "put_in_order", ayah: "18:108" }, /only 3 ayahs are left/); bad({ type: "put_in_order", ayah: "26:105", count: 6 }, /3 to 5/); bad({ type: "missing_words", ayah: "2:255", hide: 5 }, /10 to 100/); bad({ type: "missing_words", ayah: "103:1" }, /too few/); bad({ type: "which_page", ayah: "2:255", hide: 50 }, /only for missing_words/); bad({ type: "which_surah", ayah: "2:255" }, /no look-alike|find_similar/);
assert.deepEqual(make(d, [{ type: "what_comes_before", ayah: "18:5" }, { type: "missing_words", ayah: "2:255" }, { type: "put_in_order", ayah: "18:1", count: 3 }]).questions, [{ type: "before", ayah: [18, 5] }, { type: "gaps", ayah: [2, 255], hide: 50 }, { type: "order", ayah: [18, 1], count: 3 }]);
let surahs = 0; for (const k of Object.keys(d.similar)) { const at = ayahOf(d, k); if (!lookalikes(d, ...at).length) continue; surahs++; const q = make(d, [{ type: "which_surah", ayah: k }]).questions[0]; assert.equal(q.from[q.answer].join(":"), k); assert.equal(new Set(q.options).size, q.options.length, k); assert.ok(q.options.length > 1 && q.why.includes(k)); }
console.log(`${surahs} ayahs make a which-surah question`);
const seen = new Set(); for (let i = 0; i < 60; i++) seen.add(make(d, [{ type: "similar_ayahs", ayah: "2:8" }]).questions[0].answer); assert.ok(seen.size > 1, "the right answer moves around");
assert.deepEqual(pageSpans(d, "indopak")[2], [[2, 1], [2, 5]]);
// The newer kinds, over the whole Quran.
const text = (o) => plain(d.words(...o.ayah).slice(...(o.one != null ? [o.one, o.one + 1] : o.only))).join(" "), count = {};
for (let s = 1; s <= 114; s++) for (let a = 1; a <= d.index.surahs[s - 1][3]; a++) for (const type of TYPES.slice(0, 10)) {
  const x = make(d, [{ type, ayah: `${s}:${a}` }]).questions?.[0]; if (!x) continue; count[type] = (count[type] || 0) + 1; const n = d.words(s, a).length;
  if (type === "scrambled_words") assert.ok(n >= 4 && n <= 40); if (type === "finish_the_ayah") assert.ok(x.only[1] >= 2 && x.only[1] < n - 1);
  if (type === "which_word") { const o = x.options.map(text); assert.equal(new Set(o).size, o.length, `${s}:${a}`); assert.deepEqual([x.options[x.answer].ayah, x.options[x.answer].one], [[s, a], x.gap]); if (x.only) assert.ok(x.gap >= x.only[0] && x.gap < x.only[1]); }
  if (type === "pick_what_comes_next") { const o = x.options.map(text); assert.equal(o.length, 3); assert.equal(new Set(o).size, 3, `${s}:${a} ${o}`); assert.deepEqual(x.options[x.answer].ayah, [s, a + 1]); }
  if (type === "match_endings") for (let i = 0; i < 3; i++) { const m = d.words(s, a + i).length, [p, e, z] = ends(m); assert.ok(p >= 2 && e >= p && z === m && e < z); }
}
console.log(count); for (const t of TYPES.slice(0, 10)) assert.ok(count[t] > 500, t); assert.ok(!swaps(d, 37, 130));
bad({ type: "scrambled_words", ayah: "2:282" }, /4 to 40/); bad({ type: "which_word", ayah: "108:1" }, /which_word true/); bad({ type: "pick_what_comes_next", ayah: "2:286" }, /last ayah/); bad({ type: "match_endings", ayah: "2:1", count: 5 }, /3 to 4|word for word/); bad({ type: "scrambled_words", ayah: "2:5", count: 3 }, /count is only/);
// Every button the help names is really in the app.
const src = ["main", "quiz", "recite", "puzzle"].map((f) => fs.readFileSync(new URL(`../src/${f}.js`, import.meta.url), "utf8")).join("\n"); let named = 0;
for (const [k, t] of Object.entries(HELP)) for (const [, name] of t.matchAll(/“([^”]+)”/g)) { named++; assert.ok(src.includes(`"${name}"`) || src.includes(`"${name},`) || src.includes("`" + name + " ${"), `help.${k}: nothing in the app is called "${name}"`); }
console.log(`${named} names in the help are in the app`);
console.log("ok");
