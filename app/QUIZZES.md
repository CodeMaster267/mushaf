# Quizzes and reports

Claude's daily check uses the signed-in browser. All of these are on the app's own address.

- `GET /api/inbox` lists reports (`kind`: bug, feature, quiz; `status`: new or done) and the quizzes already there.
- `GET /api/progress` lists page grades (`grade:<mushaf>:<page>`, `g`: 3 smooth, 2 shaky, 1 forgot, 0 known) and answers so far (`quiz:<surah>:<ayah>`, `ok` and `miss` counts).
- `POST /api/reports/answer` `{id, status: "done", reply}` shows the reply under the report.
- `GET /api/clips` lists marks the reader says are wrong, with what was heard and expected. `GET /api/clips/audio?id=` is the sound around it (16-bit, 16 kHz, one channel; `about.at` is where the word starts, in seconds). `POST /api/clips/remove` `{id}` once it's been used. It's the reader's voice: keep it out of the repository and out of any other service.
- `POST /api/quizzes` `{id, title, note, questions: [...]}` adds or replaces a quiz. `POST /api/quizzes/remove` `{id}` removes one.

A question: `{q, ayah?: [surah, ayah], only?: [from, to], options: [...], answer, why?}`. `only` picks words, counted from 0, end not included. An option is plain text or `{ayah: [surah, ayah], only?}`. Refer to ayahs by number so the app draws them from the mushaf; never type Quran text. Check every reference against `public/data/text/hafs.json` first.

Two more question types, which the app writes itself: `{type: "recite", ayah, count}` shows the ayah and asks for the next `count` ayahs, and `{type: "page", ayah}` asks which page it's on.

What makes a good quiz (Numair: "good quizzes like about the ayahs not what does kahf mean"): test the ayahs themselves. How an ayah goes on, which of two similar ayahs belongs to which surah, what comes before or after, where a wording changes between two places. No vocabulary questions and no trivia about surah names. Wrong options should be real ayahs someone could plausibly mix up.

## ChatGPT

The owner's ChatGPT can make quizzes too, through `/mcp`. `worker/oauth.js` lets it in: the owner gets a one-time code in the app (More, Connect ChatGPT) and types it on this service's own page. Only chatgpt.com addresses can receive a token, connecting again replaces the old connection, and Disconnect or resetting the owner ends it.

`worker/mcp.js` has three tools: `get_progress`, `find_similar_ayahs` and `save_quiz`. ChatGPT sends only question types and ayah numbers. `worker/quizmaker.js` checks each one, refuses anything unfair or off the list, and builds the question, so ChatGPT never writes a question, an answer or Quran text. The newest 20 of its quizzes are kept.

Tests: `node test/quizmaker.mjs`, and `node test/chatgpt.mjs` (needs `wrangler dev --port 8790`).
