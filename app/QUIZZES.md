# Quizzes and reports

Claude's daily check uses the signed-in browser. All of these are on the app's own address.

- `GET /api/inbox` lists reports (`kind`: bug, feature, quiz; `status`: new or done) and the quizzes already there.
- `GET /api/progress` lists page grades (`grade:<mushaf>:<page>`, `g`: 3 smooth, 2 shaky, 1 forgot, 0 known) and answers so far (`quiz:<surah>:<ayah>`, `ok` and `miss` counts).
- `POST /api/reports/answer` `{id, status: "done", reply}` shows the reply under the report.
- `GET /api/clips` lists marks the reader says are wrong, with what was heard and expected. `GET /api/clips/audio?id=` is the sound around it (16-bit, 16 kHz, one channel; `about.at` is where the word starts, in seconds). `POST /api/clips/remove` `{id}` once it's been used. It's the reader's voice: keep it out of the repository and out of any other service.
- `POST /api/quizzes` `{id, title, note, questions: [...]}` adds or replaces a quiz. `POST /api/quizzes/remove` `{id}` removes one.

A question: `{q, ayah?: [surah, ayah], only?: [from, to], options: [...], answer, why?}`. `only` picks words, counted from 0, end not included. An option is plain text or `{ayah: [surah, ayah], only?}`. Refer to ayahs by number so the app draws them from the mushaf; never type Quran text. Check every reference against `public/data/text/hafs.json` first.

More question types, which the app writes itself: `{type: "recite", ayah, count}` shows the ayah and asks for the next `count` ayahs, `{type: "before", ayah}` asks for the one before it, `{type: "page", ayah}` asks which page it's on, `{type: "gaps", ayah, hide}` hides `hide` percent of its words (new ones each time), and `{type: "order", ayah, count}` mixes up that many ayahs from there.

What makes a good quiz (Numair: "good quizzes like about the ayahs not what does kahf mean"): test the ayahs themselves. How an ayah goes on, which of two similar ayahs belongs to which surah, what comes before or after, where a wording changes between two places. No vocabulary questions and no trivia about surah names. Wrong options should be real ayahs someone could plausibly mix up.

## Claude's daily check

`/claude` is a second MCP server, for Claude only, so the check needs no laptop. The owner gets a code under More, Backup, Claude's daily check, and types it once on this service's own page. `worker/claude.js` holds its tools: list and answer reports, fetch and remove recordings, and the quiz tools it shares with ChatGPT. Its sign-in, tables and tokens are separate from ChatGPT's (`DOORS` in `worker/oauth.js`), and neither can use the other's. Test: `node test/claude.mjs` on a fresh `wrangler dev --port 8790`.

## ChatGPT

The owner's ChatGPT can make quizzes too, through `/mcp`. `worker/oauth.js` lets it in: the owner gets a one-time code in the app (More, Connect ChatGPT) and types it on this service's own page. Only chatgpt.com addresses can receive a token, connecting again replaces the old connection, and Disconnect or resetting the owner ends it.

`worker/mcp.js` has seven tools. `get_progress`, `get_answers`, `get_page_activity`, `find_similar_ayahs` and `compare_ayahs` only read. `save_quiz` adds a quiz. `mark_pages` marks pages, and works only while the reader has "Let it mark pages" on. For a quiz ChatGPT sends only question types and ayah numbers. `worker/quizmaker.js` checks each one, refuses anything unfair or off the list, and builds the question, so ChatGPT never writes a question, an answer or Quran text. The newest 20 of its quizzes are kept.

What it reads, written by `src/log.js`:

- `log:<day>:<device>` is every test answer that day: `{t, s, a, ok, k, ...}`, where `k` is the kind of question. `p` is the ayah picked by mistake, `g` the page guessed, `w` the words marked while reciting aloud, `q`, `r` and `i` the quiz, run and question. Kept for 180 days. Every answer in `src/quiz.js` goes through `note()`, which writes it.
- `seen:<device>:<page>` is how often a page was opened, `{n, at, day, since}`. It counts after five seconds on the page, outside tests. ChatGPT gets it only when `gpt:sees` is true. Someone who connected before this existed is asked once, when the app opens.

After tools are added or renamed, ChatGPT needs its Quran plugin refreshed to see them.

Tests: `node test/quizmaker.mjs`, then `node test/chatgpt.mjs` and `node test/coach.mjs`, each on a fresh `wrangler dev --port 8790`.
