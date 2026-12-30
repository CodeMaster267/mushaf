# Quizzes and reports

Claude's daily check uses the signed-in browser. All of these are on the app's own address.

- `GET /api/inbox` lists reports (`kind`: bug, feature, quiz; `status`: new or done) and the quizzes already there.
- `GET /api/progress` lists page grades (`grade:<mushaf>:<page>`, `g`: 3 smooth, 2 shaky, 1 forgot, 0 known) and answers so far (`quiz:<surah>:<ayah>`, `ok` and `miss` counts).
- `POST /api/reports/answer` `{id, status: "done", reply}` shows the reply under the report.
- `POST /api/quizzes` `{id, title, note, questions: [...]}` adds or replaces a quiz. `POST /api/quizzes/remove` `{id}` removes one.

A question: `{q, ayah?: [surah, ayah], only?: [from, to], options: [...], answer, why?}`. `only` picks words, counted from 0, end not included. An option is plain text or `{ayah: [surah, ayah], only?}`. Refer to ayahs by number so the app draws them from the mushaf; never type Quran text. Check every reference against `public/data/text/hafs.json` first.

What makes a good quiz (Numair: "good quizzes like about the ayahs not what does kahf mean"): test the ayahs themselves. How an ayah goes on, which of two similar ayahs belongs to which surah, what comes before or after, where a wording changes between two places. No vocabulary questions and no trivia about surah names. Wrong options should be real ayahs someone could plausibly mix up.
