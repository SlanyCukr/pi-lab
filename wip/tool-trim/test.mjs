// node wip/tool-trim/test.mjs [path-to-index.ts]: the system text is trimmed in every payload shape.
import assert from "node:assert/strict";
const mod = await import(process.argv[2] ?? new URL("./index.ts", import.meta.url).href);
let handler;
mod.default({ on: (ev, fn) => { if (ev === "before_provider_request") handler = fn; } });
const sys = "Intro\nAvailable tools:\n- read: Read files\n- bash: Run\n\nGuidelines:\n- Use bash for file operations like ls, rg, find\n<available_skills>\n  <skill>\n    <name>pi-lens-ast-grep</name>\n    <description>use ast-grep</description>\n  </skill>\n  <skill>\n    <name>diagnose</name>\n  </skill>\n</available_skills>";
const clean = (t) => !t.includes("pi-lens-ast-grep") && !t.includes("Available tools:") && !t.includes("Use bash for file operations") && t.includes("<name>diagnose</name>") && t.startsWith("Intro");
const cases = {
	anthropic: { system: [{ type: "text", text: sys }], messages: [{ role: "user", content: "hi" }] },
	codex: { instructions: sys, input: [{ role: "user", content: "hi" }] },
	chat: { messages: [{ role: "system", content: sys }, { role: "user", content: "hi" }] },
	responses: { input: [{ role: "developer", content: sys }, { role: "user", content: [{ type: "input_text", text: "Available tools:\n- x: y\n" }] }] },
	responsesParts: { input: [{ role: "developer", content: [{ type: "input_text", text: sys }] }] },
	// Google interactions (pi's `google-interactions` API, provider google-ai-ultra): a string beside user-only `input`
	googleInteractions: { system_instruction: sys, input: [{ role: "user", content: [{ type: "text", text: "hi" }] }], tools: [] },
};
const get = {
	anthropic: (p) => p.system[0].text, codex: (p) => p.instructions, chat: (p) => p.messages[0].content,
	responses: (p) => p.input[0].content, responsesParts: (p) => p.input[0].content[0].text,
	googleInteractions: (p) => p.system_instruction,
};
for (const [name, payload] of Object.entries(cases)) {
	const out = handler({ payload });
	assert.ok(clean(get[name](out)), `${name}: system text not trimmed: ${JSON.stringify(get[name](out))}`);
}
// only the leading system item is touched; user text that quotes the list stays as sent
const r = handler({ payload: cases.responses });
assert.deepEqual(r.input[1], cases.responses.input[1]);
assert.equal(r.input.length, 2);
// a payload whose first input item is a user message passes through unchanged
const u = { input: [{ role: "user", content: sys }] };
assert.equal(handler({ payload: u }).input[0].content, sys);
// pi 1.10, `openai/*`: the tools are `input` items of type additional_tools (the first one before the system text, a
// later one after a tool change) and the payload has no `tools` key. Both get the short tool texts, the system text
// behind the first one is trimmed, and a developer message later in the conversation stays as sent.
const rawTool = (name) => ({ type: "function", name, description: "host text", parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] }, strict: true });
const at = { model: "m", input: [{ type: "additional_tools", role: "developer", tools: [rawTool("bash"), rawTool("unknown_tool")] }, { role: "developer", content: sys }, { role: "user", content: [{ type: "input_text", text: "hi" }] }, { role: "developer", content: sys }, { type: "additional_tools", role: "developer", tools: [rawTool("edit")] }] };
const ato = handler({ payload: at });
assert.ok(clean(ato.input[1].content), "additional_tools: system text not trimmed");
assert.ok(ato.input[0].tools[0].description.includes("Not for changing an existing file") && ato.input[0].tools[0].strict === true && ato.input[0].type === "additional_tools");
assert.deepEqual(ato.input[0].tools[1], rawTool("unknown_tool"));
assert.ok(ato.input[4].tools[0].description.includes("an edit to unread lines is refused"));
assert.deepEqual([ato.input[2], ato.input[3], ato.input.length, "tools" in ato], [at.input[2], at.input[3], 5, false]);
assert.equal(JSON.stringify(handler({ payload: at })), JSON.stringify(ato));
// tool declarations with no system text behind them: the user message stays as sent
assert.equal(handler({ payload: { input: [at.input[0], { role: "user", content: sys }] } }).input[1].content, sys);
// deterministic: the same payload gives byte-identical output (prompt cache)
assert.equal(JSON.stringify(handler({ payload: cases.responses })), JSON.stringify(handler({ payload: cases.responses })));
// hidden params leave the schema (and `required`); the others stay. pi-web-access 0.47: fetch_content.redirects, web_search.model
const prop = (names) => Object.fromEntries(names.map((n) => [n, { type: "string", description: n }]));
const fetchTool = mod.trimTool({ name: "fetch_content", description: "x", input_schema: { type: "object", properties: prop(["url", "urls", "prompt", "mode", "auth", "proxy", "redirects"]), required: ["url", "redirects"] } });
assert.deepEqual(Object.keys(fetchTool.input_schema.properties), ["url", "urls", "prompt", "mode"]);
assert.deepEqual(fetchTool.input_schema.required, ["url"]);
const searchTool = mod.trimTool({ name: "web_search", description: "x", input_schema: { type: "object", properties: prop(["query", "queries", "category", "provider", "model"]) } });
assert.deepEqual(Object.keys(searchTool.input_schema.properties), ["query", "queries", "category"]);
// pi 1.5.0 renders the list as a `<tools>` section (system-prompt.js): the whole section goes, the sections around it stay
const sys15 =
	"You are a coding assistant running inside pi.\n\n<tools>\n- read: Read file contents\n- bash: Execute bash commands (ls, grep, find, etc.)\n\nAdditional tools may be available.\n</tools>\n\n<rules>\n- Use bash for file operations like ls, rg, find\n- You can inspect PI_* environment variables\n</rules>\n\n<cwd>\n/tmp\n</cwd>";
const out15 = mod.trimSystemText(sys15);
assert.equal(out15, "You are a coding assistant running inside pi.\n\n<rules>\n- You can inspect PI_* environment variables\n</rules>\n\n<cwd>\n/tmp\n</cwd>");
// the trailer pi-web's older pi wrote, and a section with no tools listed (left alone)
assert.equal(mod.trimSystemText("P\n\n<tools>\n- a: b\n\nIn addition to the tools above, you may have access to other custom tools depending on the project.\n</tools>\n\n<cwd>\n/x\n</cwd>"), "P\n\n<cwd>\n/x\n</cwd>");
assert.equal(mod.trimSystemText("P\n\n<tools>\n(none)\n\nAdditional tools may be available.\n</tools>"), "P\n\n<tools>\n(none)\n\nAdditional tools may be available.\n</tools>");
// the subagent description keeps the host's agent list and carries when to delegate (2026-11-21: moved out of the
// system prompt); a description without the list marker is left as the host wrote it
const sub = mod.trimTool({ name: "subagent", description: "Long intro.\nCustom agents:\n- Explore: finds code\n- reviewer: reviews\n\nMore host text.", input_schema: { type: "object", properties: prop(["prompt", "model"]) } });
assert.ok(sub.description.includes("- Explore: finds code\n- reviewer: reviews\n"), sub.description);
for (const part of ["sees none of this conversation", "Not worth it for one known file", "Brief it as you would", "leave the method to it"]) assert.ok(sub.description.includes(part), part);
assert.ok(!sub.description.includes("More host text") && !("model" in sub.input_schema.properties));
assert.equal(mod.trimTool({ name: "subagent", description: "No list here.", input_schema: { type: "object", properties: {} } }).description, "No list here.");
// 2026-11-21: when-to-use text lives in the descriptions, and the guideline lines that said the same are dropped
const desc = (name) => mod.trimTool({ name, description: "host text", input_schema: { type: "object", properties: {} } }).description;
assert.ok(desc("bash").includes("Not for changing an existing file") && desc("bash").includes("background: true is for waiting") && desc("bash").includes("`gh` CLI"));
assert.ok(desc("edit").includes("an edit to unread lines is refused") && desc("write").includes("A change to part of a file goes through edit"));
assert.ok(desc("advisor").includes("Worth a call when you are stuck") && desc("advisor").includes("Its advice is an opinion"));
assert.equal(mod.trimSystemText("P\n\n<rules>\n- Use read to examine files instead of cat or sed.\n- Use write only for new files or complete rewrites.\n- You can inspect PI_* environment variables\n</rules>"), "P\n\n<rules>\n- You can inspect PI_* environment variables\n</rules>");
console.log("tool-trim: all payload shapes trimmed, hidden params dropped, 1.5 tools section dropped, subagent and when-to-use descriptions, additional_tools items (30 checks)");
