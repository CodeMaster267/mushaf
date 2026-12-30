// The rules for ChatGPT's quizzes, against the real data.
import assert from "node:assert/strict"; import fs from "node:fs";
import { prepare, make, endings, lookalikes, ayahOf, pageSpans } from "../worker/quizmaker.js";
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
console.log("ok");
