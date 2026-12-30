// node test/mcp.mjs http://localhost:8791
import assert from "node:assert/strict";
const base = process.argv[2] || "http://localhost:8791";
const post = (body) => fetch(base + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const call = async (method, params) => (await post({ jsonrpc: "2.0", id: 1, method, params })).json();
const tool = async (name, args) => (await call("tools/call", { name, arguments: args })).result;

const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "local-test", version: "1" } });
assert.equal(init.result.protocolVersion, "2025-06-18");
assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
const { tools } = (await call("tools/list")).result;
assert.deepEqual(tools.map((t) => [t.name, t.annotations.readOnlyHint]), [["get_sample_question", true], ["save_quiz", false]]);
assert.equal(JSON.parse((await tool("get_sample_question", {})).content[0].text).answer, 1);

const title = `Test <b>quiz</b> ${Date.now()}`;
const good = { title, questions: [{ question: "How many surahs?", options: ["110", "114"], answer: 1 }] };
assert.equal((await tool("save_quiz", good)).isError, false);
assert.equal((await tool("save_quiz", { ...good, questions: [{ ...good.questions[0], answer: 5 }] })).isError, true);
assert.equal((await tool("save_quiz", {})).isError, true);
assert.equal((await call("tools/call", { name: "nope" })).error.code, -32602);
assert.equal((await call("nope")).error.code, -32601);
assert.equal((await post("{")).status, 400);
assert.equal((await fetch(base + "/mcp")).status, 405);

const html = await (await fetch(base + "/")).text();
assert.ok(html.includes(title.replaceAll("<", "&#60;").replaceAll(">", "&#62;")) && !html.includes("<b>quiz"));
console.log("ok");
