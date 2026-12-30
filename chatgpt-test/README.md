# ChatGPT connection test

Throwaway test, separate from the Quran app. It shows whether a ChatGPT account can use a custom MCP server, and whether it can save through one.

- `/mcp` is the MCP server (streamable HTTP, no sign-in): `get_sample_question` only reads, `save_quiz` writes.
- `/` lists saved quizzes and the latest calls.

Live at https://quiz-connection-test.hfkhan001.workers.dev; pushes to `claude/project-thread-ahgewm` deploy it.

It has no sign-in, so nothing private belongs here. It keeps the newest 20 quizzes and 40 calls. Delete the Worker `quiz-connection-test` when the test is over.

Test: `npx wrangler dev --port 8791`, then `node test/mcp.mjs http://localhost:8791`.
