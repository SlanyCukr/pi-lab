/**
 * tool-trim — shorter tool definitions on the wire.
 *
 * Tool schemas ride along on every request. Most of their size was usage lectures and
 * optional parameters this setup never uses (0 calls in 169 sessions: video frames, proxies,
 * browser-cookie auth, LSP call hierarchy, analyzer tuning, sub-agent
 * model/thinking overrides). This rewrites the request payload only:
 *   - replaces tool descriptions and some parameter descriptions with plain, short ones;
 *   - hides unused optional parameters (the tool itself still accepts them; the model
 *     just no longer sees them);
 *   - drops the system prompt's "Available tools:" list, which repeats the tool
 *     descriptions the API already carries;
 *   - drops the pi-lens skills from the skills list (they competed with the tools).
 * The rewrite is a pure function of the payload, so the cached prefix stays byte-stable.
 * Unknown tools and unknown parameters pass through untouched.
 *
 * Handles Anthropic (`tools[].input_schema`), OpenAI chat (`tools[].function.parameters`)
 * and OpenAI responses (`tools[].parameters`) shapes. The system text sits in `system`
 * (Anthropic), `instructions` (Codex), `messages[0]` (chat) or the first developer message of
 * `input` (OpenAI responses: every `openai/*` session; untrimmed until 2026-10-15, when all 42
 * runner reviews of a day ran `ast-grep` from the pi-lens skill and 20 of those calls failed).
 * pi 1.10 sends the tools of an `openai/*` session as `input` items `{type: "additional_tools",
 * role: "developer", tools}`, the first one before the system text, and no `tools` key: from
 * 2026-12-12 to 12-21 those sessions (the loop's reviewer and finder) got pi's own tool texts
 * and the untrimmed system text; 27 of a day's 28 reviews read the pi-lens skills and looked
 * for `ast-grep`.
 * Env: PI_TOOL_TRIM=0 turns it off.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

interface Trim {
	description?: string;
	/** Rewrites a description that has dynamic parts; returns undefined to keep the original. */
	rewrite?: (original: string) => string | undefined;
	drop?: string[];
	params?: Record<string, string>;
}

// When to delegate lives here, not in the system prompt (2026-11-21). Anthropic's Fable 5.2 guide: a sub-agent tool's
// description states what a sub-agent costs, when delegation is worth it and when not, and how to brief one; its
// context-engineering post: instructions for a tool go in its description, once. The append's "Delegation" list said
// `Explore` "handles" all searching beyond open files, a standing order written when Explore was the cheap model.
const subagentRewrite = (original: string): string | undefined => {
	const lines = original.split("\n");
	const start = lines.findIndex((l) => l.trim() === "Custom agents:");
	if (start < 0) return undefined;
	const agents: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (!line.startsWith("- ")) break;
		agents.push(line);
	}
	if (agents.length === 0) return undefined;
	return [
		"Run a sub-agent with fresh context on a self-contained task. Agent types:",
		...agents,
		"A sub-agent sees none of this conversation and returns only its report: what it reads stays out of your context, and it costs its own tokens and a round trip. Worth it for a search or a read across many files when you need only the conclusion, for independent questions sent as parallel calls, and for a reviewer's fresh look at a risky change. Not worth it for one known file, a file you are about to edit, a fact one grep answers, or a second check of routine work.",
		"Brief it as you would a capable colleague who has no context: what the work is for and what hangs on the answer, the user's own words on what matters, what you already know (marked as yours, not as checked) and where to look. Then leave the method to it: a numbered list of checks or a report template makes it work to the list and miss what the list did not foresee, and its type already has a report format. A limit comes with its reason. A long spec goes in a file; pass the path. Its report is evidence to check; its full transcript is at the output path in its result.",
		"Foreground calls run one at a time; run_in_background: true returns an id at once and you are notified when it finishes.",
		"get_subagent_result reads a result, steer_subagent redirects a running agent, resume continues one. Results come back as text.",
	].join("\n");
};

const TRIMS: Record<string, Trim> = {
	// find-gaps sessions passed space-separated lists ("frontend backend/x") 17 times in a day: "Path not found".
	grep: { params: { path: "One directory or file to search (a single path, not a list; default: current directory). Narrow with glob." } },
	find: { params: { path: "One directory to search in (a single path, not a list; default: current directory)." } },
	read: {
		description:
			"Read a file. Text: at most 2000 lines or 50 KB per call; continue with offset/limit. Images (jpg, png, gif, webp, bmp) come back as attachments.",
	},
	// Since 2026-11-21 each tool's when-to-use text is here once, not also in the system prompt (Anthropic's
	// context-engineering post: instructions for a tool go in its description). Moved in: the append's "Tool use"
	// section (filter output, gh, edit instead of sed), bg-bash's two guideline lines (background, monitor), pi's
	// write guideline and the read-before-edit line. Explorers have no bash or edit, so they no longer carry any of it.
	bash: {
		description:
			"Run a bash command in the working directory. Returns stdout and stderr, the last 2000 lines or 50 KB; when cut, the full output is saved to a temp file. timeout is in seconds. " +
			"The output stays in your context for the rest of the session: filter at the source (grep, head, tail, jq, wc, quiet flags) and send long output to a file you then search.\n" +
			"Not for changing an existing file: `sed -i`, a heredoc or a script rewrite skips the diagnostics that edit and write run, and fails silently when nothing matches. Generated files, formatter or codemod runs and scratch files under /tmp are fine. " +
			"GitHub goes through the logged-in `gh` CLI (`gh pr`, `gh run`, `gh api`, with `--json` and `-q` to filter), not curl or a web tool: it is authenticated, sees private repos and returns structured data.\n" +
			"background: true is for waiting on something slow (CI, a long build, a deploy): run one command that exits when the thing is done (`gh run watch <id> --exit-status`, `until grep -q Ready app.log; do sleep 2; done`) instead of a sleep-and-check loop. It returns at once and you are woken with the output when the command exits (in a sub-agent it is ignored; a command still running after 240 s returns its output so far, continue with `pi-bg-wait <id>`).\n" +
			"monitor: true (main session) is for reacting to a stream of events (new review comments, CI state changes, errors in a log): each stdout line wakes you, batched about 1 s, until timeout (default 300 s, max 3600 s). persistent: true is for session-long watches: until `pi-bg-stop <id>` or the session ends, and it wakes you at most every 5 minutes, with the lines since then together. Print only lines you would act on, failures included, and make the output line-buffered (grep --line-buffered, stdbuf -oL, python -u); more than 120 lines a minute stops the monitor.\n" +
			"`pi-bg-stop <id>` stops a background command, watch or loop without a message.",
	},
	write: {
		description:
			"Write a whole file: a new file or a complete rewrite. A change to part of a file goes through edit. Creates parent directories and overwrites an existing file. Diagnostics for the file come back with the result.",
	},
	edit: {
		description:
			"Edit one file by exact text replacement. Read the lines you will change with read first (offset/limit is enough): an edit to unread lines is refused. Each edits[].oldText must match one unique region of the original file (edits are not applied one after another) and must not overlap another. Several changes to one file go in one call; merge nearby changes into one edit and keep oldText short. Diagnostics for the file come back with the result.",
		params: { edits: "Replacements, each {oldText, newText}, all matched against the original file." },
	},
	schedule_wakeup: {
		description:
			"Wake yourself later with a prompt: to continue a self-paced /loop, or to re-check external state no command can report (CI run, deploy, review). One wake-up is pending at a time; a new call replaces it, stop: true cancels it and ends the loop. " +
			"Pick the delay from how fast the state changes (one check at ~480 s for an 8-minute CI run; 1200-1800 s when nothing specific). Each wake-up is a full turn. Background commands and monitors wake you themselves.",
		params: {
			prompt: "Task to run when woken (the same text each time for a /loop).",
			stop: "Cancel the pending wake-up and end the loop.",
		},
	},
	loop: {
		description:
			'Recurring prompts in this session. create: run prompt every interval (minimum 60 s, ends after 7 days), first run after one interval unless runNow. list: loops and wake-ups. cancel: by id or "all". Each run is a full turn: use the longest interval that works, and a bash monitor when a command can report the event.',
	},
	web_search: {
		description:
			"Search the web (OpenAI, Exa) and return source-linked results. For research, pass 2-4 queries with different angles in queries. includeContent also fetches the full pages in the background.",
		// model: only works together with the hidden provider
		drop: ["provider", "workflow", "proxy", "model"],
		params: {
			query: "One search query.",
			queries: "2-4 queries with different angles, searched concurrently.",
		},
	},
	fetch_content: {
		description:
			"Fetch URL(s). mode: readable (default; markdown), raw (exact body), answer (answers prompt from the page only). Handles GitHub repositories, PDFs, images and YouTube transcripts.",
		// redirects (pi-web-access 0.47): a one-value enum for the hidden auth profiles; Opus filled it with "null",
		// which pi's validation rejects before any tool_call hook (2 of the first 5 calls, 2026-11-09)
		drop: ["forceClone", "answerModel", "timestamp", "frames", "model", "auth", "proxy", "redirects"],
		params: {
			prompt: "Question for answer mode or a video.",
			mode: "readable (default), raw or answer.",
		},
	},
	lens_diagnostics: {
		description:
			'pi-lens diagnostics for paths or the workspace. source "session" reads the cache (empty is not proof of clean); source "lsp" probes the files now. Example: {source: "lsp", scope: "paths", paths: ["src/app.ts"]}.',
		drop: ["file", "filePath", "analysisRoot", "refreshRunners", "concurrency", "includeGenerated", "maxLspFiles", "maxProjectFiles", "serverScope"],
		params: {
			severity: "Lowest severity shown: error, warning, information, hint, all (default).",
			source: "session (cache) or lsp (active probe).",
			mode: "delta (this turn), all (cache), full (LSP scan of paths).",
			scope: "paths or workspace.",
		},
	},
	lsp_navigation: {
		drop: ["file", "filePath", "view", "callHierarchyItem", "command", "commandArguments", "apply", "newFilePath", "kinds", "topLevelOnly", "endLine", "endCharacter"],
		params: {
			operation:
				"definition, typeDefinition, declaration, references, hover, signatureHelp, documentSymbol, findSymbol, workspaceSymbol, implementation, rename (preview), codeAction, workspaceDiagnostics.",
		},
	},
	advisor: {
		// "a stronger reviewer model" until 2026-11-21: false in a Fable session, where the advisor (Opus 5.5) is the smaller model
		// when-to-use moved here from advisor.json's promptGuidelines (2026-11-21), same content. One guideline stays there
		// (repeat the advice in the reply): it is about the reply, and an empty list makes the package fall back to its
		// own seven lines ("Call `advisor` BEFORE substantive work").
		description:
			"Ask a second model for guidance, then continue. It reads your whole conversation with a fresh view and answers with one recommendation; no parameters. " +
			"Worth a call when you are stuck (recurring errors, no convergence), before a hard-to-reverse decision (architecture, contract change, deleting code you did not write), when two readings of the task lead to different work, and once on a long task before declaring done, after the deliverable is saved. Not for a routine step whose next action follows from the last tool output. " +
			"Its advice is an opinion: primary evidence (the file says X, the command printed Y) outranks it, and a disagreement goes back to it in one more call.",
	},
	subagent: {
		rewrite: subagentRewrite,
		drop: ["model", "thinking", "max_turns"],
		params: {
			description: "3-5 word label shown in the UI.",
			run_in_background: "Return an id at once; you are notified when it finishes.",
			inherit_context: "Fork this conversation into the agent instead of a fresh context.",
			resume: "Agent id to continue.",
		},
	},
	get_subagent_result: { description: "Status and result of a background sub-agent." },
	steer_subagent: { description: "Send a message to a running background sub-agent; it arrives after its current tool call." },
};

/** A provider request payload or a part of it: untyped JSON from pi-ai, shape checked at each use. */
interface Json {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	[key: string]: any;
}

/** Where name, description and JSON schema live for each API's tool shape. */
const toolParts = (tool: Json): { holder: Json; schemaKey: string } | undefined => {
	if (tool?.function && typeof tool.function === "object") return { holder: tool.function, schemaKey: "parameters" };
	if (tool && typeof tool.name === "string") return { holder: tool, schemaKey: tool.input_schema ? "input_schema" : "parameters" };
	return undefined;
};

export const trimTool = (tool: Json): Json => {
	const parts = toolParts(tool);
	const trim = parts ? TRIMS[String(parts.holder.name).toLowerCase()] : undefined;
	if (!parts || !trim) return tool;
	const holder: Json = { ...parts.holder };
	if (trim.description) holder.description = trim.description;
	else if (trim.rewrite && typeof holder.description === "string") holder.description = trim.rewrite(holder.description) ?? holder.description;
	const schema = holder[parts.schemaKey];
	if (schema?.properties && typeof schema.properties === "object") {
		const properties: Json = {};
		for (const [key, value] of Object.entries<Json>(schema.properties)) {
			if (trim.drop?.includes(key)) continue;
			const text = trim.params?.[key];
			properties[key] = text && value && typeof value === "object" && "description" in value ? { ...value, description: text } : value;
		}
		const required = Array.isArray(schema.required) ? schema.required.filter((k: string) => k in properties) : schema.required;
		holder[parts.schemaKey] = { ...schema, properties, ...(schema.required !== undefined ? { required } : {}) };
	}
	return tool.function ? { ...tool, function: holder } : holder;
};

// "Available tools:" list rendered into the system prompt: one "- name: snippet" line per tool
const TOOL_LIST = /\n?Available tools:\n(?:- [^\n]*\n)+\n?(?:In addition to the tools above[^\n]*\n\n?)?/;
// pi >= 1.5 renders the same list as its own `<tools>` section (system-prompt.js buildSections), which the pattern above
// no longer matched: the list went out again on every request from the 1.5.0 update (2026-11-09) on. The whole section
// goes, with the blank line that joins it to the section before.
const TOOLS_SECTION =
	/(?:\n\n)?<tools>\n(?:- [^\n]*\n)+\n(?:Additional tools may be available\.|In addition to the tools above[^\n]*)\n<\/tools>/;
// Skills the model should not see. pi-lens re-adds its skills from its extension
// (`resources_discover`), which pi merges without any settings filter
// (resource-loader.js extendResources), so they are dropped here instead. They pushed
// ast-grep and LSP over the tools the prompt names; `/skill:<name>` still works.
const HIDDEN_SKILL = /\n[ \t]*<skill>\s*<name>pi-lens-[^<]*<\/name>[\s\S]*?<\/skill>/g;
// pi's built-in guideline lines, matched exactly. "" drops the line. The edit and write lines repeat the
// tool descriptions above; "use read instead of cat or sed" contradicted "filter with grep/head/tail"
// (ignored in 2078 bash calls a week), and the rule that matters, pi-lens's read-before-edit guard
// (10 refused edits a week), is in the edit description since 2026-11-21. The last two come from the
// pi-permission-system patch and repeat the append's style rules.
const GUIDELINES: Record<string, string> = {
	"- Use bash for file operations like ls, rg, find": "",
	"- Use read to examine files instead of cat or sed.": "",
	"- Use write only for new files or complete rewrites.": "",
	"- Use edit for precise changes (edits[].oldText must match exactly)": "",
	"- When changing multiple separate locations in one file, use one edit call with multiple entries in edits[] instead of multiple edit calls": "",
	"- Each edits[].oldText is matched against the original file, not after earlier edits are applied. Do not emit overlapping or nested edits. Merge nearby changes into one edit.": "",
	"- Keep edits[].oldText as small as possible while still being unique in the file. Do not pad with large unchanged regions.": "",
	// pi 1.5.0 wording of the same two edit rules (the edit description above already says them)
	"- Use edit for targeted changes. Batch changes to one file in a single call.": "",
	"- Each edits[].oldText must exactly and uniquely match the original file. Keep matches short and non-overlapping; merge nearby changes without including large unchanged regions.": "",
	"- Be concise in your responses": "",
	"- Show file paths clearly when working with files": "",
};
const rewriteGuidelines = (text: string): string =>
	text
		.split("\n")
		.flatMap((line) => {
			const next = GUIDELINES[line];
			if (next === undefined) return [line];
			return next ? [next] : [];
		})
		.join("\n");
export const trimSystemText = (text: string): string =>
	rewriteGuidelines(text.replace(TOOL_LIST, "\n").replace(TOOLS_SECTION, "").replace(HIDDEN_SKILL, ""));

const trimSystem = (payload: Json): Json => {
	if (Array.isArray(payload.system)) {
		return { ...payload, system: payload.system.map((b: Json) => (typeof b?.text === "string" ? { ...b, text: trimSystemText(b.text) } : b)) };
	}
	// A plain string: Anthropic `system`, Codex `instructions`, Google interactions `system_instruction` (the default main
	// model since 2026-12-16; its system text went out untrimmed until 2026-12-18).
	for (const key of ["system", "instructions", "system_instruction"]) {
		if (typeof payload[key] === "string") return { ...payload, [key]: trimSystemText(payload[key]) };
	}
	for (const key of ["messages", "input"]) {
		const list = payload[key];
		if (!Array.isArray(list)) continue;
		// the first item that is not a tool declaration
		const at = list.findIndex((m: Json) => m?.type !== "additional_tools");
		const first = list[at];
		if (!first || (first.role !== "system" && first.role !== "developer")) continue;
		const content =
			typeof first.content === "string"
				? trimSystemText(first.content)
				: Array.isArray(first.content)
					? first.content.map((c: Json) => (typeof c?.text === "string" ? { ...c, text: trimSystemText(c.text) } : c))
					: first.content;
		return { ...payload, [key]: [...list.slice(0, at), { ...first, content }, ...list.slice(at + 1)] };
	}
	return payload;
};

const trimTools = (payload: Json): Json => {
	const out = Array.isArray(payload.tools) ? { ...payload, tools: payload.tools.map(trimTool) } : payload;
	if (!Array.isArray(out.input) || !out.input.some((m: Json) => m?.type === "additional_tools")) return out;
	const input = out.input.map((m: Json) => (m?.type === "additional_tools" && Array.isArray(m.tools) ? { ...m, tools: m.tools.map(trimTool) } : m));
	return { ...out, input };
};

export default function (pi: ExtensionAPI) {
	if (process.env.PI_TOOL_TRIM === "0") return;
	pi.on("before_provider_request", (event: any) => {
		const payload = event.payload;
		if (!payload || typeof payload !== "object") return undefined;
		return trimSystem(trimTools(payload));
	});
}
