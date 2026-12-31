/**
 * arg-fixes — repair tool arguments the model gets wrong in a predictable way, before the tool runs.
 *
 * 1. Placeholder strings in optional arguments. Opus 5.5 fills optional parameters it means to
 *    leave unset, and for a string-typed one it sometimes writes the text "null". pi-subagents
 *    then rejects `thinking: "null"` ("Invalid thinking level", by design) and would look for a
 *    model or session literally named "null"; the model retries without it, costing a turn.
 *    Seen 2026-09-22/23. The same habit hits `lens_diagnostics` (run to 2026-10-11: 7 calls with
 *    `path: "null"`; the `todo` tool had it too until rpiv-todo was removed on 2026-11-11). Only free-text fields are listed: pi validates arguments
 *    before `tool_call`, so an enum field such as `status: "null"` fails there and never reaches us.
 *
 * 2. `\uXXXX` escapes in edit text. In non-ASCII files (Czech strings, typographic dashes) Opus
 *    writes `edits[].oldText` with the characters as literal six-character escapes (`Spojen\u00e9`
 *    for `Spojené`), so the text is not found. 2026-10-07/08 in the find-gaps loop: 20 of 29
 *    failed edits (509 edits), one retry turn each. When oldText as written is not in the file
 *    but its decoded form is, the edit gets the decoded oldText. newText is decoded more narrowly,
 *    since nothing checks it against the file: only escapes of non-ASCII characters (an intended
 *    `\u000a` or `\u0022` stays), never after a backslash (`\\u00e9` stays), and only when the
 *    file itself writes no non-ASCII character as an escape. Text found as written is never touched.
 *
 * 3. Control characters in edit or write text. Next to a non-ASCII letter, Opus sometimes emits a
 *    broken JSON escape instead of the letter: `Zpravodajov\b\b\b\b`, `Upozorn\fd`. Over the find-gaps
 *    run to 2026-10-10, 56 edit calls carried a backspace, form feed or similar: 43 failed with a
 *    misleading "text not found" (often retried unchanged, up to 3 times), and 13 wrote the control
 *    characters into files (ledger, tests, source). Such a call is now blocked with a reason that
 *    names the character and the text before it, unless the file already contains that character.
 *    Tab, newline and carriage return are never blocked. One broken form is repaired instead: a
 *    carriage return before `u` and four hex digits (`Zpr\ru00e1vy` for `Zprávy`, `\ru2265` for `≥`) is
 *    the escape `\uXXXX` with its backslash eaten; to 2026-10-12, 11 edit calls had it, 9 failed as
 *    "not found" and 2 wrote it into files. Only non-ASCII code points, and only when the file does
 *    not already contain that exact sequence.
 *
 * 4. Tabs in edit text. The same broken escape often comes out as a tab: `shrnut\t\u00ed`, `po pra\tsk`,
 *    `RFC 9116 \t\t\u00a72.5.5`. To 2026-10-19, 65 edit calls with a mid-line tab failed as "not found" (13 in
 *    one day, retried up to 4 times unchanged), and 15 wrote the tab into a file. An edit whose oldText or
 *    newText has a tab is blocked when the file has no tab at all (Makefile, *.mk, *.go, *.tsv never are).
 *
 * 5. Placeholder newText. While stuck on such a line, Opus ends the edit with `newText: "x"` (also `X`,
 *    `XX`, `PLACEHOLDER`, `unused`). Over the run 281 such calls; 51 matched (a fuzzy match drops a
 *    trailing tab, an escape decodes) and replaced real text with "x", e.g. a cs.json key cut to
 *    `x\u00e9m\u011b\u0159` (19 JSON errors), then 1-3 repair edits. An edit whose newText is only such a
 *    word, replacing a longer oldText, is blocked.
 *
 * 6. A `src` directory the tree does not have. Next.js projects usually keep code in `frontend/src/`, so Opus
 *    and Sonnet write `frontend/src/lib/...` in a repo whose code sits in `frontend/lib/...`. find-gaps 2026-10-22:
 *    29 of 91 tool errors (19 grep, 7 find, 3 ls), mostly in Explore sub-agents, though the discovery briefs said
 *    "there is NO frontend/src". When a read/grep/find/ls path does not exist and exactly one form of it without one `src`
 *    segment does, the call uses that path and its result starts with a note naming both.
 *
 * 7. grep patterns rg cannot parse. The model writes code it searches for as a regex: `fetch(`, `disabled={`, `${source}`,
 *    `onClick={() => window|router.push`. find-gaps to 2026-10-22: 39 of 62 grep regex errors (unclosed group, bad
 *    repetition, unclosed class), one retry turn each. When rg rejects the whole pattern, each `|` alternative it cannot
 *    parse alone is searched as literal text (escaping only the stray `{` would leave `()` an empty group that matches
 *    nothing), and the result starts with a note. Look-around and backreferences (the other 23) need no fix here: the
 *    `~/.pi/agent/bin/rg` wrapper (`rg-wrapper.sh`) runs such patterns with `--engine=auto` (PCRE2), and the check
 *    below goes through the same wrapper.
 *
 * 8. `pgrep -f`/`pkill -f` patterns that match their own command. The bash tool runs `bash -c <command>`, so a pattern
 *    written in the command is also in that shell's command line (and in any `timeout … bash -c` around it): pgrep
 *    finds the shell itself, `until ! pgrep -f X` never ends, and `pkill -f X` kills the shell (exit 143). find-gaps to
 *    2026-11-02: 14 blocking waits ran to their timeout (about 5 h; c464 waited 81 min on three full pytest runs of
 *    5-9 min each), more ran on in the background. When the pattern matches the command, one letter of each `|`
 *    alternative is bracketed (`fg_full_py` -> `[f]g_full_py`): the same processes match, the command text no longer
 *    does. Only calls at command position count, also inside a `bash -c '...'` script; quoted text (a commit message,
 *    an `echo` into a README) and heredoc bodies stay as written. The result starts with a note.
 *
 * 9. A bash call that needs a file an earlier call of the same message makes. pi starts all calls of a message together, so
 *    `cat > /tmp/x.sh` and `bash /tmp/x.sh` side by side end in "No such file or directory", or the second one reads the
 *    old file and nobody notices. The system prompt asks for separate messages; 2026-12-23..26 it still failed 395 times
 *    on msa2. Such a call now waits until the earlier one has ended (its command starts with a one-line wait). It counts
 *    as needing it when it names a path that the earlier `write`, `edit` or bash call writes (`madePaths`); all other
 *    calls still run together.
 *
 * 10. `read` on a folder or on a missing file. Agents that have only `read` cannot list a folder, so they guess file names
 *    until one fails (`judge/02.txt`, `judge/03.txt`, `judge`, `objections.json`). 2026-12-24..27 on msa2: 450 of 8,418
 *    reads failed this way. The error now ends with the names in that folder, or in the nearest one that exists.
 *
 * 11. A bash call without a time limit in an unattended run (`pi -p`). pi has no default, so a command that hangs holds the
 *    agent until its own runner ends it: 2026-12-30 a browser script hung for 2 h 41 min, and the results of five finished
 *    designers waited for it; 12-24 twice, 73 and 87 minutes. Such a call gets 30 minutes, and the error says so. Of 22,250
 *    calls without a limit on msa2 (12-23..12-31) three others took longer, all in the crowded night of 12-24. Not where
 *    bg-bash runs: there a slow command is handed off.
 *
 * `tool_call` handlers may mutate `event.input` before the tool runs (no re-validation follows);
 * the assistant message in the session keeps what the model wrote, so the prompt cache is not
 * touched.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// tool -> optional string parameters where "null" / "undefined" / "" / "none" can only mean "not set"
const FIELDS: Record<string, readonly string[]> = {
	subagent: ["model", "thinking", "resume"],
	lens_diagnostics: ["path", "severity"], // pi-lens >= 4.4.9 rejects an unknown severity; 5 "null" seen by 2026-11-09
};
const PLACEHOLDER = /^\s*(null|undefined|none|)\s*$/i;

/** Deletes placeholder strings from the tool's optional free-text fields; returns how many. Exported for the test. */
export function dropPlaceholders(toolName: string, input: any): number {
	let dropped = 0;
	for (const field of FIELDS[toolName] ?? []) {
		if (typeof input?.[field] === "string" && PLACEHOLDER.test(input[field])) {
			delete input[field];
			dropped++;
		}
	}
	return dropped;
}

const HAS_ESCAPE = /\\u[0-9a-fA-F]{4}/;
const decode = (s: string) => s.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
// Escapes of non-ASCII characters not preceded by a backslash: the model's transport habit, not source syntax.
const NON_ASCII_HEX = "(00[89a-fA-F][0-9a-fA-F]|0[1-9a-fA-F][0-9a-fA-F]{2}|[1-9a-fA-F][0-9a-fA-F]{3})";
const NON_ASCII_ESCAPE = new RegExp(`(?<!\\\\)\\\\u${NON_ASCII_HEX}`, "g");
const decodeNonAscii = (s: string) => s.replace(NON_ASCII_ESCAPE, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
// A `\uXXXX` escape whose backslash became a carriage return.
const CR_ESCAPE = new RegExp(`\\ru${NON_ASCII_HEX}`, "g");

// The same loosening pi's edit tool applies before it gives up (edit-diff.js normalizeForFuzzyMatch),
// so "found" here means "the edit tool would find it".
const loose = (s: string) =>
	s
		.replace(/\r\n?/g, "\n")
		.normalize("NFKC")
		.split("\n")
		.map((line) => line.trimEnd())
		.join("\n")
		.replace(/[\u2018\u2019\u201A\u201B]/g, "'")
		.replace(/[\u201C\u201D\u201E\u201F]/g, '"')
		.replace(/[\u2010-\u2015\u2212]/g, "-")
		.replace(/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, " ");

function fileText(path: unknown, cwd: string): string | undefined {
	if (typeof path !== "string" || !path) return undefined;
	const p = path.replace(/^@/, "").replace(/^~(?=\/|$)/, homedir());
	try {
		return readFileSync(isAbsolute(p) ? p : resolve(cwd, p), "utf8");
	} catch {
		return undefined; // missing file: the edit tool reports it
	}
}

/** Decodes escaped edits in place; returns how many were changed. Exported for the test. */
export function fixEscapedEdits(input: any, cwd: string): number {
	const edits: any[] = Array.isArray(input?.edits) ? input.edits : typeof input?.oldText === "string" ? [input] : [];
	const escaped = edits.filter((e) => typeof e?.oldText === "string" && HAS_ESCAPE.test(e.oldText));
	if (escaped.length === 0) return 0;
	const text = fileText(input.path, cwd);
	if (text === undefined) return 0;
	const looseText = loose(text);
	const has = (s: string) => text.includes(s) || looseText.includes(loose(s));
	const fileUsesEscapes = new RegExp(NON_ASCII_ESCAPE.source).test(text);
	let fixed = 0;
	for (const e of escaped) {
		if (has(e.oldText)) continue; // the file really contains the escape
		const oldText = decode(e.oldText);
		if (!has(oldText)) continue; // not found either way: let the edit tool say so
		e.oldText = oldText;
		if (typeof e.newText === "string" && !fileUsesEscapes) e.newText = decodeNonAscii(e.newText);
		fixed++;
	}
	return fixed;
}

/** Repairs CR-broken escapes in edit/write text in place; returns how many fields changed. Exported for the test. */
export function fixCrEscapes(toolName: string, input: any, cwd: string): number {
	const slots: [any, string][] =
		toolName === "write"
			? [[input, "content"]]
			: (Array.isArray(input?.edits) ? input.edits : [input]).flatMap((e: any) => [[e, "oldText"], [e, "newText"]] as [any, string][]);
	let text: string | undefined | null = null; // null: not read yet
	let fixed = 0;
	for (const [obj, key] of slots) {
		const value = obj?.[key];
		if (typeof value !== "string" || !value.includes("\r")) continue;
		const next = value.replace(CR_ESCAPE, (m: string, hex: string) => {
			if (text === null) text = fileText(input?.path, cwd);
			return text?.includes(m) ? m : String.fromCharCode(Number.parseInt(hex, 16));
		});
		if (next !== value) {
			obj[key] = next;
			fixed++;
		}
	}
	return fixed;
}

// C0 controls except tab, newline and carriage return, plus DEL.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const NAMES: Record<string, string> = { "\b": "backspace", "\f": "form feed", "\v": "vertical tab", "\u0000": "NUL", "\u001B": "escape", "\u007F": "delete" };

/** Why an edit/write call carries a stray control character, or undefined. Exported for the test. */
export function controlCharProblem(toolName: string, input: any, cwd: string): string | undefined {
	const fields: [string, unknown][] =
		toolName === "write"
			? [["content", input?.content]]
			: (Array.isArray(input?.edits) ? input.edits : [input]).flatMap((e: any, i: number) => [
					[Array.isArray(input?.edits) ? `edits[${i}].oldText` : "oldText", e?.oldText],
					[Array.isArray(input?.edits) ? `edits[${i}].newText` : "newText", e?.newText],
				]);
	let text: string | undefined | null = null; // null: not read yet
	for (const [name, value] of fields) {
		if (typeof value !== "string") continue;
		for (const m of value.matchAll(CONTROL)) {
			if (text === null) text = fileText(input?.path, cwd);
			if (text?.includes(m[0])) continue; // the file already has this one: may be intended
			const code = `U+${m[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
			const before = JSON.stringify(value.slice(Math.max(0, m.index - 30), m.index));
			return (
				`${toolName} blocked: ${name} contains the control character ${code}${NAMES[m[0]] ? ` (${NAMES[m[0]]})` : ""} after ${before}, ` +
				"and the file has none. This is a broken escape, usually where a non-ASCII letter (\u00e9, \u0161, \u0159, \u016f) was meant. " +
				"Write the letter itself, or copy the exact text from a fresh read of the file. Nothing was changed."
			);
		}
	}
	return undefined;
}

// Files where a tab is ordinary text even if the current content has none.
const TAB_NATIVE = /(^|\/)(GNUmakefile|Makefile|[^/]*\.(mk|go|tsv))$/i;

/** Why an edit carries a tab its file cannot contain, or undefined. Exported for the test. */
export function tabProblem(input: any, cwd: string): string | undefined {
	const named = Array.isArray(input?.edits);
	const edits: any[] = named ? input.edits : [input];
	let text: string | undefined | null = null; // null: not read yet
	for (const [i, e] of edits.entries()) {
		for (const key of ["oldText", "newText"]) {
			const value = e?.[key];
			if (typeof value !== "string") continue;
			const at = value.indexOf("\t");
			if (at < 0) continue;
			if (text === null) {
				if (typeof input?.path === "string" && TAB_NATIVE.test(input.path)) return undefined;
				text = fileText(input?.path, cwd);
			}
			if (text === undefined || text.includes("\t")) return undefined; // missing file: the tool says so; tabs in use: may be meant
			const before = JSON.stringify(value.slice(Math.max(0, at - 30), at));
			return (
				`edit blocked: ${named ? `edits[${i}].${key}` : key} has a tab after ${before}, and the file has no tab. ` +
				"This is a broken escape, usually where a non-ASCII letter (\u00e9, \u0159, \u00a7) was meant, so the edit cannot match " +
				"or would write a tab into the text. Write the letter itself, or as a \\uXXXX escape (\u00e9 = \\u00e9) " +
				"in oldText and newText: when oldText has one, this tool decodes both. Nothing was changed."
			);
		}
	}
	return undefined;
}

const PLACEHOLDER_TEXT = /^(x{1,3}|zz|placeholder|unused)$/i;

/** Why an edit would replace real text with a placeholder word, or undefined. Exported for the test. */
export function placeholderProblem(input: any): string | undefined {
	const named = Array.isArray(input?.edits);
	const edits: any[] = named ? input.edits : [input];
	for (const [i, e] of edits.entries()) {
		const word = typeof e?.newText === "string" ? e.newText.trim() : undefined;
		if (word === undefined || !PLACEHOLDER_TEXT.test(word) || typeof e?.oldText !== "string") continue;
		if (e.oldText.trim().length < word.length + 3) continue; // a short rename such as `y` -> `x`
		return (
			`edit blocked: ${named ? `edits[${i}].newText` : "newText"} is only ${JSON.stringify(word)}, so the edit would replace ` +
			`${e.oldText.length} characters of real text with a placeholder. Put the full replacement text in newText. ` +
			"Do it in one edit, not through a marker: if the line's non-ASCII letters come out wrong, write them as \\uXXXX escapes " +
			"(\u00e9 = \\u00e9) in oldText and newText: when oldText has one, this tool decodes both. " +
			`If ${JSON.stringify(word)} really is the new text, include a neighbouring word in both oldText and newText. Nothing was changed.`
		);
	}
	return undefined;
}

const MAX_NAMES = 60;
const PATH_TOOLS = new Set(["read", "grep", "find", "ls"]);

/** Points a missing path that has a `src` segment at the one existing path without it; returns the note, or undefined. Exported for the test. */
export function fixSrcPath(input: any, cwd: string): string | undefined {
	const given = input?.path;
	if (typeof given !== "string" || !/(^|\/)src(\/|$)/.test(given)) return undefined;
	const p = given.replace(/^@/, "").replace(/^~(?=\/|$)/, homedir());
	const abs = isAbsolute(p) ? p : resolve(cwd, p);
	if (existsSync(abs)) return undefined;
	const parts = abs.split("/");
	const found = new Set<string>();
	parts.forEach((part, i) => {
		if (part !== "src") return;
		const candidate = [...parts.slice(0, i), ...parts.slice(i + 1)].join("/") || "/";
		if (existsSync(candidate)) found.add(candidate);
	});
	if (found.size !== 1) return undefined;
	const [path] = found;
	input.path = path;
	return `Note: ${given} does not exist, so this call used ${path} (the same path without its "src" directory).`;
}

/** What a failed `read` could have opened: the folder it named, or the nearest folder above a missing file. Exported for the test. */
export function folderNote(given: unknown, cwd: string): string | undefined {
	if (typeof given !== "string" || given === "") return undefined;
	const p = given.replace(/^@/, "").replace(/^~(?=\/|$)/, homedir());
	const asked = isAbsolute(p) ? p : resolve(cwd, p);
	let dir = asked;
	let entries;
	try {
		while (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) dir = dirname(dir);
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return undefined; // a folder this user cannot list
	}
	const all = entries.map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
	// a big folder: only what starts like the missing name
	const start = asked === dir ? "" : asked.slice(dir.length).replace(/^\//, "").slice(0, 3).toLowerCase();
	const near = all.length > MAX_NAMES && start ? all.filter((n) => n.toLowerCase().startsWith(start)) : all;
	const shown = near.slice(0, MAX_NAMES);
	const count = `${all.length} ${all.length === 1 ? "entry" : "entries"}`;
	const which = shown.length === all.length ? "" : near.length < all.length ? `, those starting with "${start}"` : `, the first ${shown.length}`;
	return `${dir} has ${count}${which}${shown.length ? `: ${shown.join(", ")}` : ""}`;
}

const PI_RG = join(homedir(), ".pi/agent/bin/rg");

/** Whether rg, as pi's grep tool runs it, accepts the pattern. */
export function rgParses(pattern: string): boolean {
	const r = spawnSync(existsSync(PI_RG) ? PI_RG : "rg", ["--no-config", "-q", "--", pattern], { input: "", timeout: 5000 });
	return !(r.status === 2 && String(r.stderr).includes("regex parse error"));
}

const escapeMeta = (s: string) => s.replace(/\\.|[.+*?()[\]{}^$|]/gs, (m) => (m.length === 2 ? m : `\\${m}`));

/** Searches each `|` alternative rg cannot parse as literal text; returns the note, or undefined. Exported for the test. */
export function fixGrepPattern(input: any, parses: (p: string) => boolean = rgParses): string | undefined {
	const given = input?.pattern;
	// Look-around and backreferences are regex on purpose; the rg wrapper handles them.
	if (typeof given !== "string" || input.literal === true || !/[([{?*+]/.test(given) || /\(\?<?[=!]|\\[1-9]|\\k</.test(given) || parses(given)) return undefined;
	const alts = given.split(/(?<!\\)\|/);
	if (alts.some((a) => a === "")) return undefined; // `||` would match every line
	const fixed = alts.map((a) => (parses(a) ? a : escapeMeta(a)));
	const pattern = fixed.join("|");
	if (pattern === given || !parses(pattern)) return undefined;
	input.pattern = pattern;
	const literal = alts.filter((a, i) => fixed[i] !== a).map((a) => JSON.stringify(a));
	return `Note: rg cannot parse ${literal.join(", ")} as a regex, so this call searched it as literal text: pattern ${JSON.stringify(pattern)}.`;
}

const VALUE_SHORT = new Set(["u", "U", "g", "G", "P", "s", "t", "F", "d", "r", "O", "q"]);
const VALUE_LONG = /^--(signal|ns|nslist|older|pidfile|delimiter|pgroup|group|parent|session|terminal|euid|uid|runstates|env|cgroup|queue)$/;
const SIGNAL = /^-(\d+|(SIG)?[A-Z]{2,}\d*)$/;
const KEYWORDS = new Set(["do", "then", "else", "elif", "if", "while", "until", "time", "!", "{"]);
const WRAPPERS = new Set(["timeout", "nohup", "nice", "setsid", "exec", "env", "command", "xargs", "stdbuf", "sudo"]);
type Tok = { start: number; end: number; raw: string; value: string; kind: "single" | "double" | "bare" | "mixed" };
type Call = { at: number; tool: string; to: number };

/** End of the shell word that starts at `i` (quotes and backslashes kept inside it). */
function wordEnd(cmd: string, i: number, to: number): number {
	while (i < to && !/[\s;&|()<>`]/.test(cmd[i]) && !(cmd[i] === "$" && cmd[i + 1] === "(")) {
		if (cmd[i] === "'") {
			const c = cmd.indexOf("'", i + 1);
			i = c < 0 || c >= to ? to : c + 1;
		} else if (cmd[i] === '"') {
			let j = i + 1;
			while (j < to && cmd[j] !== '"') j += cmd[j] === "\\" ? 2 : 1;
			i = Math.min(j + 1, to);
		} else i += cmd[i] === "\\" ? 2 : 1;
	}
	return i;
}

/** `pgrep`/`pkill` calls at command position in cmd[from, to), also inside `bash -c '...'` scripts; quoted text is not code. */
function procCalls(cmd: string, from = 0, to = cmd.length, out: Call[] = []): Call[] {
	let i = from;
	let atCmd = true;
	let wrapper = false;
	let shell: "" | "seen" | "c" = "";
	while (i < to) {
		const ch = cmd[i];
		if (ch === " " || ch === "\t") i++;
		else if (ch === "\\" && cmd[i + 1] === "\n") i += 2;
		else if (ch === "#" && (i === from || /\s/.test(cmd[i - 1]))) {
			const nl = cmd.indexOf("\n", i);
			i = nl < 0 || nl > to ? to : nl;
		} else if (ch === "<" || ch === ">") {
			while (i < to && /[<>&]/.test(cmd[i])) i++;
			while (cmd[i] === " ") i++;
			i = wordEnd(cmd, i, to); // the redirection target
		} else if (/[;&|(){}\n`]/.test(ch) || (ch === "$" && cmd[i + 1] === "(")) {
			atCmd = true;
			wrapper = false;
			shell = "";
			i += ch === "$" ? 2 : 1;
		} else {
			const s = i;
			i = wordEnd(cmd, i, to);
			const w = cmd.slice(s, i);
			if (shell === "c") {
				const q = w[0];
				const inner = w.slice(1, -1);
				if (w.length > 1 && (q === "'" || q === '"') && w.endsWith(q) && !inner.includes(q) && !(q === '"' && /[\\$`]/.test(inner)))
					procCalls(cmd, s + 1, i - 1, out);
				shell = "";
			} else if (shell === "seen") {
				if (/^-\w*c\w*$/.test(w)) shell = "c";
				else if (!w.startsWith("-")) shell = "";
			} else if (atCmd) {
				if (KEYWORDS.has(w) || /^[A-Za-z_]\w*=/.test(w) || (wrapper && (w.startsWith("-") || /^\d/.test(w)))) continue;
				if (WRAPPERS.has(w)) {
					wrapper = true;
					continue;
				}
				atCmd = false;
				wrapper = false;
				if (w === "pgrep" || w === "pkill") out.push({ at: s, tool: w, to });
				else if (w === "bash" || w === "sh") shell = "seen";
			}
		}
	}
	return out;
}

/** Shell words from `from` to the end of the simple command (or `to`). */
function words(cmd: string, from: number, to: number): Tok[] {
	const out: Tok[] = [];
	let i = from;
	while (i < to) {
		while (cmd[i] === " " || cmd[i] === "\t" || (cmd[i] === "\\" && cmd[i + 1] === "\n")) i += cmd[i] === "\\" ? 2 : 1;
		if (i >= to || /[;&|()<>\n`]/.test(cmd[i])) break;
		const start = i;
		let value = "";
		const kinds = new Set<string>();
		while (i < to && !/[\s;&|()<>`]/.test(cmd[i])) {
			const q = cmd[i];
			if (q === "'" || q === '"') {
				const close = cmd.indexOf(q, i + 1);
				if (close < 0 || close >= to) return out; // unbalanced: leave the command alone
				value += cmd.slice(i + 1, close);
				kinds.add(q === "'" ? "single" : "double");
				i = close + 1;
			} else {
				value += q;
				kinds.add("bare");
				i++;
			}
		}
		const kind = kinds.size === 1 ? ([...kinds][0] as Tok["kind"]) : "mixed";
		out.push({ start, end: i, raw: cmd.slice(start, i), value, kind });
	}
	return out;
}

/** The pattern word of a `pgrep`/`pkill` call that uses `-f` (not `-x`, which cannot match a shell), and whether `-i` is set. */
function fullPattern(toks: Tok[]): { tok: Tok; icase: boolean } | undefined {
	let full = false;
	let icase = false;
	let exact = false;
	const done = (tok: Tok | undefined) => (full && !exact && tok ? { tok, icase } : undefined);
	for (let j = 0; j < toks.length; j++) {
		const v = toks[j].value;
		if (v === "--") return done(toks[j + 1]);
		if (v.startsWith("--")) {
			if (v === "--full") full = true;
			else if (v === "--ignore-case") icase = true;
			else if (v === "--exact") exact = true;
			else if (VALUE_LONG.test(v)) j++;
			continue;
		}
		if (v.length > 1 && v.startsWith("-")) {
			if (SIGNAL.test(v)) continue;
			for (let k = 1; k < v.length; k++) {
				if (v[k] === "f") full = true;
				else if (v[k] === "i") icase = true;
				else if (v[k] === "x") exact = true;
				else if (VALUE_SHORT.has(v[k])) {
					if (k === v.length - 1) j++; // value in the next word, else attached
					break;
				}
			}
			continue;
		}
		return done(toks[j]);
	}
	return undefined;
}

/** Brackets the first plain letter or digit of each `|` alternative; undefined when an alternative has none. */
function bracketed(pattern: string): { text: string; at: number[] } | undefined {
	if (/[[({]/.test(pattern)) return undefined;
	const at: number[] = [];
	let altStart = 0;
	for (let k = 0; k <= pattern.length; k++) {
		if (k < pattern.length && !(pattern[k] === "|" && pattern[k - 1] !== "\\")) continue;
		const alt = pattern.slice(altStart, k);
		const m = /(?<!\\)[A-Za-z0-9_]/.exec(alt);
		if (!m) return undefined;
		at.push(altStart + m.index);
		altStart = k + 1;
	}
	let text = pattern;
	for (const a of [...at].reverse()) text = `${text.slice(0, a)}[${text[a]}]${text.slice(a + 1)}`;
	return { text, at };
}

const matches = (pattern: string, text: string, icase = false) => {
	try {
		return new RegExp(pattern, icase ? "i" : "").test(text);
	} catch {
		return false;
	}
};

/** Rewrites `pgrep -f`/`pkill -f` patterns that match the command's own text; returns the note, or undefined. Exported for the test. */
export function fixPgrepSelfMatch(input: any): string | undefined {
	const cmd = input?.command;
	if (typeof cmd !== "string" || !/\b(pgrep|pkill)\b/.test(cmd)) return undefined;
	const edits: { tok: Tok; raw: string; tool: string; icase: boolean }[] = [];
	const stuck: string[] = [];
	// Heredoc bodies are file contents or another program's input (a test case, a script being written): left as written.
	const bodies: [number, number][] = [];
	for (const h of cmd.matchAll(/<<(-?)\s*\\?(['"]?)([A-Za-z_][\w-]*)\2/g)) {
		const from = cmd.indexOf("\n", h.index);
		if (from < 0) continue;
		const end = new RegExp(`\\n${h[1] ? "\\t*" : ""}${h[3]}(\\n|$)`).exec(cmd.slice(from));
		bodies.push([from, end ? from + end.index + end[0].length : cmd.length]);
	}
	for (const call of procCalls(cmd)) {
		if (bodies.some(([a, b]) => call.at > a && call.at < b)) continue;
		const found = fullPattern(words(cmd, call.at + call.tool.length, call.to));
		if (!found) continue;
		const { tok, icase } = found;
		if (tok.kind === "mixed" || /[$`]/.test(tok.value) || !matches(tok.value, cmd, icase)) continue;
		const b = bracketed(tok.value);
		const inner = tok.raw.slice(1, -1);
		const usable =
			b &&
			(tok.kind === "single" || (tok.kind === "double" && !/\\[\\"$`\n]/.test(inner)) || (tok.kind === "bare" && !tok.raw.includes("\\")));
		if (!usable) {
			stuck.push(`${call.tool} -f ${tok.raw}`);
			continue;
		}
		const shift = tok.kind === "bare" ? 0 : 1;
		const [open, close] = tok.kind === "bare" ? ["\\[", "\\]"] : ["[", "]"];
		let raw = tok.raw;
		for (const a of [...b.at].reverse()) raw = `${raw.slice(0, a + shift)}${open}${raw[a + shift]}${close}${raw.slice(a + shift + 1)}`;
		edits.push({ tok, raw, tool: call.tool, icase });
	}
	let next = cmd;
	for (const e of [...edits].reverse()) next = next.slice(0, e.tok.start) + e.raw + next.slice(e.tok.end);
	const notes: string[] = [];
	for (const e of edits) {
		if (matches(e.tok.value, next, e.icase)) stuck.push(`${e.tool} -f ${e.tok.raw}`);
		else notes.push(`${e.tool} -f ${e.tok.raw} ran as ${e.tool} -f ${e.raw}`);
	}
	if (notes.length > 0) input.command = next;
	const out: string[] = [];
	if (notes.length > 0)
		out.push(
			`Note: ${notes.join("; ")}. The pattern also matched this command's own shell, whose command line contains it, so a wait on it would never end; the bracketed form matches the same processes.`,
		);
	if (stuck.length > 0)
		out.push(
			`Note: ${stuck.join("; ")} also matches this command's own shell (its command line contains the pattern), so a wait on it never ends and pkill would stop the shell. Add -A (--ignore-ancestors: skips this shell and its wrappers, but also any ancestor such as the runner) or wait on the PID (\`while kill -0 PID\`).`,
		);
	return out.length > 0 ? out.join("\n") : undefined;
}

const PATH_WORD = String.raw`["']?([\w~$@%+:{}./-]{3,})`;
const TO_FILE = new RegExp(String.raw`(?<![=<>&-])>{1,2}\|?\s*${PATH_WORD}|\btee\s+(?:-a\s+)?${PATH_WORD}|\s-o\s+${PATH_WORD}`, "g");
const MAKERS = /(?:^|[;&|(\n]|\bdo\b|\bthen\b)\s*(mkdir|touch|cp|mv|git(?:\s+-C\s+\S+)?\s+worktree\s+add)\s+([^;&|\n)]+)/g;
const HEREDOC_BODY = /(<<-?\s*(["']?)(\w+)\2[^\n]*\n)[\s\S]*?\n\s*\3(?=\n|$)/g;

/** The paths a call writes, as written in it. Exported for the test. */
export function madePaths(toolName: string, input: any): string[] {
	if (toolName === "write" || toolName === "edit") return typeof input?.path === "string" ? [input.path] : [];
	if (toolName !== "bash" || typeof input?.command !== "string") return [];
	const cmd = input.command.replace(HEREDOC_BODY, "$1");
	const out: string[] = [];
	for (const m of cmd.matchAll(TO_FILE)) out.push(m[1] ?? m[2] ?? m[3]);
	for (const [, tool, rest] of cmd.matchAll(MAKERS)) {
		const args = rest.split(/\s+/).map((a: string) => a.replace(/["']/g, "")).filter((a: string) => a && !/^(-|\d?[<>])/.test(a));
		out.push(...(tool === "cp" || tool === "mv" ? args.slice(-1) : args));
	}
	// not a path: a device, a bare variable (each call has its own shell), a number
	return [...new Set(out.map((p) => p.replace(/^\.\//, "").replace(/\/+$/, "")))].filter((p) => p.length > 2 && !/^(\/dev\/|\$\{?\w+\}?$|[\d.]+$)/.test(p));
}

/** Does the command name this path? A file name with an extension counts in any directory (`cd x; cat > a.py`). Exported for the test. */
export function namesPath(command: string, path: string): boolean {
	const base = path.slice(path.lastIndexOf("/") + 1);
	const name = /[\w-]\.\w+$/.test(base) ? base : path;
	const quoted = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(?<![\\w.-])${quoted}(?![\\w-]|\\.\\w)`).test(command);
}

const UNATTENDED_TIMEOUT_S = Number(process.env.PI_BASH_DEFAULT_TIMEOUT ?? 1800);

export default function (pi: ExtensionAPI) {
	const limited = new Set<string>(); // 11: calls that got the default limit
	// --- 9: calls of the current message, in order; `ended` once pi has their result
	let siblings: { id: string; name: string; input: any; ended: boolean; marker?: string }[] = [];
	let dir: string | undefined;
	let markers = 0;
	pi.on("message_end", (event: any) => {
		if (event?.message?.role !== "assistant") return undefined;
		const calls = (event.message.content ?? []).filter((c: any) => c?.type === "toolCall");
		siblings = calls.map((c: any) => ({ id: c.id, name: c.name, input: c.arguments, ended: false }));
		return undefined;
	});
	pi.on("tool_execution_end", (event: any) => {
		const call = siblings.find((c) => c.id === event?.toolCallId);
		if (!call) return;
		call.ended = true;
		if (call.marker) writeFileSync(call.marker, "");
	});
	pi.on("session_shutdown", () => {
		if (dir) rmSync(dir, { recursive: true, force: true });
		dir = undefined;
	});
	const waitForSiblings = (id: string, input: any): void => {
		const command = input?.command;
		// bg-bash answers pi-bg-* itself; a command that opens with a sleep or a poll already times itself
		if (typeof command !== "string" || /\bpi-bg-(wait|stop)\b|^\s*(sleep|until|while)\b/.test(command)) return;
		const at = siblings.findIndex((c) => c.id === id);
		const needed = siblings.slice(0, Math.max(at, 0)).filter((c) => !c.ended && madePaths(c.name, c.input).some((p) => namesPath(command, p)));
		if (needed.length === 0) return;
		dir ??= mkdtempSync(join(tmpdir(), "pi-order-"));
		for (const c of needed) c.marker ??= join(dir, String(++markers));
		// the wait ends with pi itself, should it die
		const waits = needed.map((c) => `until [ -e ${c.marker} ]; do [ -d /proc/${process.pid} ] || exit 1; sleep 0.05; done`);
		input.command = `${waits.join("; ")} # added by pi: an earlier call of this message writes a file named here\n${command}`;
		// the wait must not use up the call's own time
		if (typeof input.timeout === "number") input.timeout += Math.max(...needed.map((c) => (c.name === "bash" ? (c.input?.timeout ?? 600) : 10)));
	};

	const pathNotes = new Map<string, string>();
	pi.on("tool_result", (event: any, ctx: any) => {
		if (event?.toolName === "read" && event.isError && /^(ENOENT|EISDIR)\b/.test(event.content?.[0]?.text ?? "")) {
			const listing = folderNote(event.input?.path, ctx?.cwd ?? process.cwd());
			if (listing) return { content: [...event.content, { type: "text", text: listing }] };
		}
		if (limited.delete(event?.toolCallId) && event.isError && /timed out after/.test(event.content?.at(-1)?.text ?? "")) {
			return { content: [...event.content, { type: "text", text: `The call had no timeout, so it got ${UNATTENDED_TIMEOUT_S} s. Something in it probably hangs; if it needs longer, give a timeout.` }] };
		}
		const note = pathNotes.get(event?.toolCallId);
		if (note === undefined) return undefined;
		pathNotes.delete(event.toolCallId);
		return { content: [{ type: "text", text: note }, ...(event.content ?? [])] };
	});
	pi.on("tool_call", (event: any, ctx: any) => {
		const input = event?.input;
		if (!input || typeof input !== "object") return undefined;
		if (PATH_TOOLS.has(event.toolName)) {
			const notes = [fixSrcPath(input, ctx?.cwd ?? process.cwd()), event.toolName === "grep" ? fixGrepPattern(input) : undefined];
			const note = notes.filter((n) => n !== undefined).join("\n");
			if (note !== "" && typeof event.toolCallId === "string") pathNotes.set(event.toolCallId, note);
			return undefined;
		}
		if (event.toolName === "edit" || event.toolName === "write") {
			const cwd = ctx?.cwd ?? process.cwd();
			fixCrEscapes(event.toolName, input, cwd);
			if (event.toolName === "edit") fixEscapedEdits(input, cwd);
			const reason =
				(event.toolName === "edit" ? (placeholderProblem(input) ?? tabProblem(input, cwd)) : undefined) ??
				controlCharProblem(event.toolName, input, cwd);
			return reason ? { block: true, reason } : undefined;
		}
		if (event.toolName === "bash") {
			const note = fixPgrepSelfMatch(input);
			if (note !== undefined && typeof event.toolCallId === "string") pathNotes.set(event.toolCallId, note);
			const handsOff = pi.getAllTools?.().some((t: any) => t.name === "bash" && t.parameters?.properties?.background);
			if (ctx?.hasUI === false && UNATTENDED_TIMEOUT_S > 0 && typeof input.timeout !== "number" && !handsOff) {
				input.timeout = UNATTENDED_TIMEOUT_S;
				limited.add(event.toolCallId);
			}
			waitForSiblings(event.toolCallId, input);
			return undefined;
		}
		dropPlaceholders(event?.toolName, input);
		return undefined;
	});
}
