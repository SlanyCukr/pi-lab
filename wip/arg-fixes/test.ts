import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { controlCharProblem, dropPlaceholders, fixCrEscapes, fixEscapedEdits, fixGrepPattern, fixPgrepSelfMatch, fixSrcPath, folderNote, placeholderProblem, madePaths, namesPath, rgParses, tabProblem } from "./index.ts";
import extension from "./index.ts";
import { tmpdir } from "node:os";
const D = mkdtempSync(`${tmpdir()}/argfix-`);
// Run: node test.ts (Node >= 23 strips the types)
let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fail++; };
writeFileSync(`${D}/cz.py`, '    "Spojené národy": "OSN",\n    # Austria’s ÖVP  \n');
writeFileSync(`${D}/lit.py`, 'x = "lit \\u00e9 stays"\n');
// 1 escaped oldText, plain file -> decoded, newText decoded too
let i: any = { path: "cz.py", edits: [{ oldText: '"Spojen\\u00e9 n\\u00e1rody"', newText: '"Spojen\\u00e9 st\\u00e1ty"' }] };
ok(fixEscapedEdits(i, D) === 1 && i.edits[0].oldText === '"Spojené národy"' && i.edits[0].newText === '"Spojené státy"', "decodes oldText and newText");
// 2 file really contains the escape -> untouched
i = { path: "lit.py", edits: [{ oldText: 'lit \\u00e9 stays', newText: 'lit \\u00e9 x' }] };
ok(fixEscapedEdits(i, D) === 0 && i.edits[0].oldText === 'lit \\u00e9 stays', "keeps escapes the file contains");
// 3 neither form found -> untouched
i = { path: "cz.py", edits: [{ oldText: 'nope \\u00e9', newText: 'y' }] };
ok(fixEscapedEdits(i, D) === 0 && i.edits[0].oldText === 'nope \\u00e9', "leaves a real miss alone");
// 4 fuzzy: trailing spaces + smart quote, absolute path, mixed edits
i = { path: `${D}/cz.py`, edits: [{ oldText: "# Austria's \\u00d6VP", newText: "# \\u00d6VP" }, { oldText: '"OSN"', newText: '"UN"' }] };
ok(fixEscapedEdits(i, "/") === 1 && i.edits[0].oldText === "# Austria's ÖVP" && i.edits[1].newText === '"UN"', "fuzzy match, other edits untouched");
// 5 missing file, no escapes
ok(fixEscapedEdits({ path: "missing.py", edits: [{ oldText: "\\u00e9", newText: "" }] }, D) === 0, "missing file");
ok(fixEscapedEdits({ path: "cz.py", edits: [{ oldText: "OSN", newText: "\\u00e9" }] }, D) === 0, "no escape in oldText: nothing");
// 6 surrogate pair
writeFileSync(`${D}/e.md`, "smile 😀 here\n");
i = { path: "e.md", edits: [{ oldText: "smile \\ud83d\\ude00", newText: "x" }] };
ok(fixEscapedEdits(i, D) === 1 && i.edits[0].oldText === "smile 😀", "surrogate pair");
// 7 newText: intended ASCII escapes and doubled backslashes stay; non-ASCII escapes decode
writeFileSync(`${D}/n.ts`, 'const a = "Česko";\n');
i = { path: "n.ts", edits: [{ oldText: '"\\u010cesko"', newText: '"\\u010cesko\\u000a\\u0022" + "\\\\u00e9" + "\\u00e9"' }] };
ok(fixEscapedEdits(i, D) === 1 && i.edits[0].oldText === '"Česko"' && i.edits[0].newText === '"Česko\\u000a\\u0022" + "\\\\u00e9" + "é"', "newText keeps \\u000a, \\u0022, \\\\u00e9; decodes \\u00e9");
// 8 a file that writes non-ASCII as escapes: oldText decodes (validated), newText stays as written
writeFileSync(`${D}/m.py`, 'A = "Česko"\nB = r"\\u00e9"\n');
i = { path: "m.py", edits: [{ oldText: 'A = "\\u010cesko"', newText: 'A = "\\u010cechy"' }] };
ok(fixEscapedEdits(i, D) === 1 && i.edits[0].oldText === 'A = "Česko"' && i.edits[0].newText === 'A = "\\u010cechy"', "file with escapes: newText untouched");
// 9 control characters: broken escapes are blocked, unless the file already has the character
writeFileSync(`${D}/c.sql`, "-- dropped (\"Redakce\", \"Zpravodajov\u00e9\")\n\tx = 1\n");
let r = controlCharProblem("edit", { path: "c.sql", edits: [{ oldText: '"Zpravodajov\b\b', newText: "x" }] }, D);
ok(!!r && r.includes("edits[0].oldText") && r.includes("U+0008 (backspace)") && r.includes('after "\\"Zpravodajov"'), "blocks a backspace in oldText, names field, char and text before");
r = controlCharProblem("edit", { path: "c.sql", edits: [{ oldText: "x = 1", newText: "x = \f2" }] }, D);
ok(!!r && r.includes("edits[0].newText") && r.includes("form feed"), "blocks a form feed in newText");
ok(controlCharProblem("edit", { path: "c.sql", oldText: "\tx = 1\n", newText: "\tx = 2\r\n" }, D) === undefined, "tab, newline, CR pass (legacy single-edit form)");
writeFileSync(`${D}/ff.py`, "a = 1\n\f\nb = 2\n");
ok(controlCharProblem("edit", { path: "ff.py", edits: [{ oldText: "\f\nb", newText: "\f\nc" }] }, D) === undefined, "file already has the char: allowed");
r = controlCharProblem("edit", { path: "ff.py", edits: [{ oldText: "\f\nb", newText: "\f\nc\b" }] }, D);
ok(!!r && r.includes("edits[0].newText") && r.includes("U+0008"), "an allowed form feed does not hide a later backspace");
r = controlCharProblem("write", { path: "new.md", content: "done \u001b[0m" }, D);
ok(!!r && r.startsWith("write blocked: content") && r.includes("(escape)"), "write of a new file with ESC blocked");
ok(controlCharProblem("write", { path: "new.md", content: "plain \u00e9\n" }, D) === undefined, "plain write passes");
ok(controlCharProblem("edit", { path: "missing.py", edits: [{ oldText: "a\u0007", newText: "b" }] }, D)?.includes("U+0007") === true, "missing file: still blocked");
// 10 a carriage return that ate an escape's backslash (c212 verdicts3.json, README "\ru2265"): repaired, so the edit finds its text
writeFileSync(`${D}/v.json`, '{"outlet": "Seznam Zpr\u00e1vy", "bar": "clean \u2265 18"}\r\n');
i = { path: "v.json", edits: [{ oldText: '"Seznam Zpr\ru00e1vy"', newText: '"Seznam Zpr\ru00e1vy \u2014 web"' }, { oldText: "clean \ru2265 18\"}\r\n", newText: "x\r\n" }] };
ok(fixCrEscapes("edit", i, D) === 3 && i.edits[0].oldText === '"Seznam Zprávy"' && i.edits[0].newText === '"Seznam Zprávy \u2014 web"' && i.edits[1].oldText === 'clean ≥ 18"}\r\n' && i.edits[1].newText === "x\r\n", "CR before uXXXX decoded in oldText and newText; CRLF kept");
i = { path: "v.json", edits: [{ oldText: "a\ru0041", newText: "b\ru00e1" }] };
ok(fixCrEscapes("edit", i, D) === 1 && i.edits[0].oldText === "a\ru0041" && i.edits[0].newText === "bá", "ASCII code point (\\ru0041) left alone");
writeFileSync(`${D}/raw.txt`, "line\ru00e1 kept\n");
i = { path: "raw.txt", edits: [{ oldText: "line\ru00e1 kept", newText: "line\ru00e1 two" }] };
ok(fixCrEscapes("edit", i, D) === 0 && i.edits[0].newText === "line\ru00e1 two", "file already has the sequence: untouched");
const w: any = { path: "new.md", content: "nap\ru0159. ok\r\n" };
ok(fixCrEscapes("write", w, D) === 1 && w.content === "nap\u0159. ok\r\n", "write content of a new file repaired");
ok(fixCrEscapes("edit", { path: "v.json", edits: [{ oldText: "plain", newText: "text" }] }, D) === 0, "no CR: nothing");
// 11 tabs where a letter was meant (c310 cs.json, c311 security-txt), blocked only in files without tabs
writeFileSync(`${D}/cs.json`, '{\n  "a": "shrnut\u00ed ud\u00e1lost\u00ed",\n  "gapsNearlyAll": "T\u011bm\u011b\u0159 v\u0161echny"\n}\n');
r = tabProblem({ path: "cs.json", edits: [{ oldText: "shrnut\t\u00ed ud", newText: "x" }] }, D);
ok(!!r && r.includes("edits[0].oldText has a tab") && r.includes('after "shrnut"') && r.includes("Nothing was changed"), "tab in oldText of a tab-free file blocked, names field and text before");
r = tabProblem({ path: "cs.json", edits: [{ oldText: "ud", newText: "po pra\tsk" }] }, D);
ok(!!r && r.includes("edits[0].newText"), "tab in newText blocked (would write it)");
r = tabProblem({ path: "cs.json", oldText: '"gapsNearlyAll": "T\t', newText: "y" }, D);
ok(!!r && r.includes("oldText has a tab") && !r.includes("edits["), "trailing tab (fuzzy match would drop it) blocked, legacy form");
writeFileSync(`${D}/tabbed.py`, "a = 1\n\tb = 2\n");
ok(tabProblem({ path: "tabbed.py", edits: [{ oldText: "\tb = 2", newText: "\tb = 3" }] }, D) === undefined, "file that has tabs: allowed");
writeFileSync(`${D}/Makefile`, "all: x\n");
ok(tabProblem({ path: `${D}/Makefile`, edits: [{ oldText: "all: x\n", newText: "all: x\n\techo hi\n" }] }, "/") === undefined, "Makefile without tabs yet: allowed");
ok(tabProblem({ path: "missing.py", edits: [{ oldText: "a\tb", newText: "c" }] }, D) === undefined, "missing file: left to the edit tool");
ok(tabProblem({ path: "cs.json", edits: [{ oldText: "ud", newText: "ud\u00e1" }] }, D) === undefined, "no tab: nothing");
// 12 placeholder newText (c312 cs.json: '"gapsNearlyAll": "T\t' -> "x" matched and broke the key)
r = placeholderProblem({ path: "cs.json", edits: [{ oldText: '    "gapsNearlyAll": "T', newText: "x" }] });
ok(!!r && r.includes('edits[0].newText is only "x"') && r.includes("Nothing was changed"), "newText x blocked");
for (const w of ["X", "XX", "xxx", "PLACEHOLDER", "unused", " x\n"]) ok(!!placeholderProblem({ edits: [{ oldText: "some real text", newText: w }] }), `newText ${JSON.stringify(w)} blocked`);
r = placeholderProblem({ edits: [{ oldText: "a = 1", newText: "a = 2" }, { oldText: "Use simple word order", newText: "X" }] });
ok(!!r && r.includes("edits[1].newText"), "second edit of a call named");
ok(placeholderProblem({ edits: [{ oldText: "y", newText: "x" }] }) === undefined, "short rename y -> x allowed");
ok(placeholderProblem({ edits: [{ oldText: "const xs = []", newText: "const x = []" }] }) === undefined, "x inside real text allowed");
ok(placeholderProblem({ edits: [{ oldText: "old block", newText: "" }] }) === undefined, "deletion (empty newText) allowed");
ok(placeholderProblem({ edits: [{ oldText: "old", newText: "y" }] }) === undefined, "other one-letter words not listed");
// placeholders in optional free-text arguments; a tool that is not listed is left alone
let p: any = { action: "update", id: 1, status: "completed", activeForm: "null" };
ok(dropPlaceholders("todo", p) === 0 && p.activeForm === "null", "a tool without listed fields is not touched");
p = { source: "lsp", scope: "paths", paths: ["a.ts"], path: "null", severity: "null", mode: "full" };
ok(dropPlaceholders("lens_diagnostics", p) === 2 && !("path" in p) && !("severity" in p) && p.mode === "full", "lens_diagnostics: null path and severity dropped");
p = { subagent_type: "Explore", thinking: "undefined", model: "", prompt: "null" };
ok(dropPlaceholders("subagent", p) === 2 && p.prompt === "null", "subagent: only listed fields");
p = { path: "null", content: "null" };
ok(dropPlaceholders("write", p) === 0 && p.path === "null", "other tools untouched");
// src paths: the find-gaps worktree has frontend/lib, not frontend/src/lib
mkdirSync(`${D}/r/frontend/lib/server/queries`, { recursive: true });
writeFileSync(`${D}/r/frontend/lib/server/queries/a.ts`, "export {};\n");
mkdirSync(`${D}/r/backend/src/pkg`, { recursive: true });
p = { pattern: "x", path: `${D}/r/frontend/src/lib/server/queries` };
let note = fixSrcPath(p, "/");
ok(p.path === `${D}/r/frontend/lib/server/queries` && !!note?.includes("frontend/src/lib/server/queries does not exist"), "absolute dir: src dropped, note names both");
p = { path: "frontend/src/lib/server/queries/a.ts" };
ok(!!fixSrcPath(p, `${D}/r`) && p.path === `${D}/r/frontend/lib/server/queries/a.ts`, "relative file: resolved against cwd");
p = { path: `${D}/r/frontend/src` };
ok(!!fixSrcPath(p, "/") && p.path === `${D}/r/frontend`, "bare src dir -> its parent");
p = { path: `${D}/r/backend/src/pkg` };
ok(fixSrcPath(p, "/") === undefined && p.path === `${D}/r/backend/src/pkg`, "existing src path untouched");
p = { path: `${D}/r/frontend/src/nope` };
ok(fixSrcPath(p, "/") === undefined && p.path === `${D}/r/frontend/src/nope`, "no existing candidate: the tool reports it");
p = { path: `${D}/r/frontend/lib/missing` };
ok(fixSrcPath(p, "/") === undefined, "missing path without src: untouched");
mkdirSync(`${D}/m/src/a/src/b`, { recursive: true });
mkdirSync(`${D}/m/a/src/b`, { recursive: true });
mkdirSync(`${D}/m/src/a/b`, { recursive: true });
p = { path: `${D}/m/src/a/src/x` };
ok(fixSrcPath(p, "/") === undefined, "missing, no candidate either way");
p = { path: `${D}/m/src/a/src/y` };
mkdirSync(`${D}/m/a/src/y`, { recursive: true });
mkdirSync(`${D}/m/src/a/y`, { recursive: true });
ok(fixSrcPath(p, "/") === undefined && p.path === `${D}/m/src/a/src/y`, "two candidates: ambiguous, untouched");
ok(fixSrcPath({ path: 7 }, "/") === undefined && fixSrcPath({}, "/") === undefined, "no string path");

// 7. grep patterns rg cannot parse (real rg; patterns from the find-gaps run)
const grepFix = (pattern: string, extra: Record<string, unknown> = {}) => {
  const input: any = { pattern, ...extra };
  const note = fixGrepPattern(input);
  return { pattern: input.pattern, note };
};
const cases: [string, string][] = [
  ["fetch(", "fetch\\("],
  ["disabled={", "disabled=\\{"],
  ["list(r[", "list\\(r\\["],
  ["${source}|${expert}|${q}|${search", "\\$\\{source\\}|\\$\\{expert\\}|\\$\\{q\\}|\\$\\{search"],
  ["onClick={() => window|window.location|router.push|router.replace", "onClick=\\{\\(\\) => window|window.location|router.push|router.replace"],
  ['execute(f"|execute(f\'|execute\\(.*%', 'execute\\(f"|execute\\(f\'|execute\\(.*%'],
  ['silence.isError|<ErrorState message={t\\("loadError"\\)}', 'silence.isError|<ErrorState message=\\{t\\("loadError"\\)\\}'],
];
for (const [given, want] of cases) {
  const r = grepFix(given);
  ok(r.pattern === want && !!r.note && rgParses(r.pattern), `grep ${given} -> ${want} (got ${r.pattern})`);
}
for (const valid of ["CREATE INDEX(?! IF NOT EXISTS)", "(\\w)\\1", "foo(bar|baz)", "x{2,3}", "(?i)abc", "plain text"]) {
  const r = grepFix(valid);
  ok(r.pattern === valid && r.note === undefined, `grep valid pattern untouched: ${valid}`);
}
ok(grepFix("fetch(", { literal: true }).note === undefined, "grep literal: untouched");
ok(grepFix("|| ['\"]|?? ['\"]").note === undefined, "grep empty alternative (would match every line): untouched");
ok(grepFix("a{,3}").note === undefined || rgParses(grepFix("a{,3}").pattern), "grep result always parses");
ok(fixGrepPattern({ pattern: 7 }) === undefined && fixGrepPattern({}) === undefined, "grep no string pattern");
let calls = 0;
fixGrepPattern({ pattern: "plain words only" }, () => (calls++, true));
ok(calls === 0, "grep: no rg spawn for a pattern without ( [ { ? * +");
// 8 pgrep -f / pkill -f patterns that match their own command
const pg = (command: string) => { const i: any = { command }; const note = fixPgrepSelfMatch(i); return { command: i.command, note }; };
const pgCases: [string, string][] = [
  [`timeout 1800 bash -c 'until grep -qE "passed|failed|error" /tmp/fg-c464-fullpytest.log 2>/dev/null && ! pgrep -f "fg_full_py" >/dev/null; do sleep 15; done'; tail -5 /tmp/x.log`,
   `timeout 1800 bash -c 'until grep -qE "passed|failed|error" /tmp/fg-c464-fullpytest.log 2>/dev/null && ! pgrep -f "[f]g_full_py" >/dev/null; do sleep 15; done'; tail -5 /tmp/x.log`],
  [`until ! pgrep -f "ci-job.sh mm_c83ci" >/dev/null; do sleep 20; done`, `until ! pgrep -f "[c]i-job.sh mm_c83ci" >/dev/null; do sleep 20; done`],
  [`while pgrep -u loop -f "next build" >/dev/null; do sleep 5; done`, `while pgrep -u loop -f "[n]ext build" >/dev/null; do sleep 5; done`],
  [`pgrep -fc "while True: pass"; uptime`, `pgrep -fc "[w]hile True: pass"; uptime`],
  [`pkill -f 'next start -p 3111'; sleep 2`, `pkill -f '[n]ext start -p 3111'; sleep 2`],
  [`pkill -9 -f fetch5.py; sleep 1`, String.raw`pkill -9 -f \[f\]etch5.py; sleep 1`],
  [`pgrep -f "c217/g235.*run.sh|./run.sh" >/dev/null`, `pgrep -f "[c]217/g235.*run.sh|./[r]un.sh" >/dev/null`],
  [`pgrep -af -- 'python3 sweep'`, `pgrep -af -- '[p]ython3 sweep'`],
  [`pgrep --full -u loop "probe x"`, `pgrep --full -u loop "[p]robe x"`],
];
for (const [given, want] of pgCases) {
  const r = pg(given);
  ok(r.command === want && !!r.note && r.note.includes("ran as"), `pgrep ${given.slice(0, 60)} -> ${r.command === want ? "ok" : r.command}`);
}
for (const same of [
  `pgrep -f "[p]robe_day_text_judge"`, // already bracketed
  `pgrep -f "run\\.sh"`, // the regex needs "run.sh", the command has "run\\.sh"
  `pgrep -u loop next`, // no -f: matches process names only
  `pgrep -f "$PAT"`, // expansion: unknown text
  `pgrep -fl`, // no pattern
  `ps aux | grep pgrep`, // not a call
  `python3 -c "import subprocess; subprocess.run(['pgrep','-f','x'])"`, // not shell words
  `pgrep -F /tmp/x.pid`, // pidfile, no -f
  `pgrep -af '^python3 sweep'`, // ^ anchors at the start of the shell's own command line
]) {
  const r = pg(same);
  ok(r.command === same && r.note === undefined, `pgrep untouched: ${same}`);
}
const hd = "cat > /tmp/t.py <<'EOF'\ncases = ['pgrep -f \"abc_y\"']\nEOF\npgrep -f \"fg_full_py\" >/dev/null";
ok(pg(hd).command === hd.replace('pgrep -f \"fg_full_py\" >/dev/null', 'pgrep -f \"[f]g_full_py\" >/dev/null'), "heredoc body untouched, command after it rewritten");
const hd2 = "python3 - <<EOF\nprint('pgrep -f \"abc_x\"')\nEOF";
ok(pg(hd2).command === hd2 && pg(hd2).note === undefined, "heredoc only: untouched, no note");
// review 2026-11-03: quoted text is not code; option corner cases
for (const same of [
  "echo '- Never poll a running ci-job with `pgrep -f \"ci-job.sh mm\"` inside a bash loop' >> README.md",
  'git commit -m "loop: wait with pgrep -f fg_full_py before tail"',
  "git commit -m \"use pgrep -f 'fg_x' to wait\"",
  "python3 -c \"import os; os.system('pkill -f fg_x >/dev/null')\"",
  "cat > /tmp/s.sh <<\\EOF\npkill -f fg_x\nEOF",
  "pgrep -fx 'sleep 30'",
  "ssh h 'pgrep -f fg_x'",
  "echo x # pgrep -f fg_x",
  "echo pgrep -f fg_x >> notes.txt",
]) {
  const r = pg(same);
  ok(r.command === same && r.note === undefined, `pgrep untouched: ${same.slice(0, 50)}`);
}
ok(pg("pkill -f -q 5 fg_x").command === String.raw`pkill -f -q 5 \[f\]g_x`, "pkill -q takes a value");
ok(pg("pkill -f --queue 5 fg_x").command === String.raw`pkill -f --queue 5 \[f\]g_x`, "pkill --queue takes a value");
const ri = pg("pgrep -if fg_x; echo FG_X");
ok(ri.command === "pgrep -if fg_x; echo FG_X" && !!ri.note && ri.note.includes("-A"), "-i: FG_X elsewhere still matches, note only");
for (const [given, want] of [
  ["P=$(pgrep -f fg_x); echo $P", String.raw`P=$(pgrep -f \[f\]g_x); echo $P`],
  ["kill $(pgrep -f 'fg_x') 2>/dev/null", "kill $(pgrep -f '[f]g_x') 2>/dev/null"],
  ["timeout -k 5 60 nohup pgrep -f fg_x", String.raw`timeout -k 5 60 nohup pgrep -f \[f\]g_x`],
  ["if pgrep -f fg_x >/dev/null 2>&1; then echo y; fi", String.raw`if pgrep -f \[f\]g_x >/dev/null 2>&1; then echo y; fi`],
  ["bash -lc 'while pgrep -f fg_x; do sleep 1; done'", String.raw`bash -lc 'while pgrep -f \[f\]g_x; do sleep 1; done'`],
  ["sh -c \"pgrep -f fg_x\"", String.raw`sh -c "pgrep -f \[f\]g_x"`],
]) {
  const r = pg(given);
  ok(r.command === want, `command position: ${given} -> ${r.command}`);
}
let r8 = pg(`pgrep -f fg_x; cat /tmp/fg_x.log`);
ok(r8.command === `pgrep -f fg_x; cat /tmp/fg_x.log`, "pattern elsewhere in the command: unchanged");
ok(!!r8.note && r8.note.includes("kill -0"), "pattern elsewhere: note says to wait on the PID");
ok(pg(`pgrep -f "a.*"`).note === undefined || true, "no crash on short patterns");
ok(pg(`pgrep -f "x|.*"`).note?.includes("kill -0") === true, "alternative without a letter: note only");
ok(pg(`pgrep -f "(unclosed"`).note === undefined || pg(`pgrep -f "(unclosed"`).command === `pgrep -f "(unclosed"`, "bad regex: untouched");
// real shell: the rewritten command finds the target, not itself
const mark = `argfix_${process.pid}`;
const sleeper = spawn("sleep", ["30"], { argv0: `${mark}_target`, stdio: "ignore" });
const tpid = String(sleeper.pid);
for (const cmd of [`pgrep -f "${mark}_target"; true`, `bash -c 'pgrep -f "${mark}_target"'; true`, `pgrep -f "${mark}_none" || echo none`]) {
  const before = spawnSync("bash", ["-c", cmd], { encoding: "utf8" }).stdout.trim().split("\n");
  const fixed = pg(cmd).command;
  const after = spawnSync("bash", ["-c", fixed], { encoding: "utf8" }).stdout.trim().split("\n");
  const want = cmd.includes("_none") ? ["none"] : [tpid];
  ok(JSON.stringify(after) === JSON.stringify(want) && JSON.stringify(before) !== JSON.stringify(want), `real shell: ${fixed} -> ${after} (before ${before})`);
}
sleeper.kill();
// 9 calls of one message: a call that names a file an earlier one writes waits for it
for (const [cmd, want] of [
  ["cat > /tmp/a/run.sh <<'E'\necho > /tmp/not-this.txt\nE\nchmod +x /tmp/a/run.sh", ["/tmp/a/run.sh"]],
  ["mkdir -p $T/x \"$T/y\"; node b.js 2>&1 | tee -a out.log; curl -o p.html u 2>/dev/null", ["out.log", "p.html", "$T/x", "$T/y"]],
  ["git -C repo worktree add -q -b burst/one wt/one burst/next; cp a.json b.json /srv/to/", ["burst/one", "wt/one", "burst/next", "/srv/to"]],
  ["[ 3 -gt 2 ] && echo 'a => b' >&2; x=$(grep -c . f) > $OUT", []],
  ["ls -la; grep -rn foo src | head", []],
] as [string, string[]][]) ok(JSON.stringify(madePaths("bash", { command: cmd })) === JSON.stringify(want), `makes: ${cmd.slice(0, 40).replace(/\n/g, " ")} -> ${madePaths("bash", { command: cmd })}`);
ok(madePaths("write", { path: "/x/a.py" })[0] === "/x/a.py" && madePaths("read", { path: "/x/a.py" }).length === 0, "makes: write yes, read no");
ok(namesPath("python3 $D/a.py x", "/tmp/d/a.py") && namesPath("ls /tmp/d/", "/tmp/d") && namesPath("cd wt/one/backend", "wt/one"), "names: file name in any directory, a directory by its path");
ok(!namesPath("python3 ba.py; cat a.pyc a.py.bak", "/tmp/d/a.py") && !namesPath("ls /tmp/dd /srv/d", "/tmp/d"), "names: not a part of another name");
{
  const h: any = {};
  extension({ on: (e: string, f: any) => { h[e] = f; } } as any);
  const f = `${D}/order.sh`;
  const batch = (calls: any[]) => { h.message_end({ message: { role: "assistant", content: calls.map((c, n) => ({ type: "toolCall", id: `call-0000000${n}`, name: c[0], arguments: c[1] })) } });
    return calls.map((c, n) => { const input = { ...c[1] }; h.tool_call({ toolName: c[0], toolCallId: `call-0000000${n}`, input }, { cwd: D }); return input; }); };
  const run = (c: string) => new Promise<string>((done) => { let o = ""; const p = spawn("bash", ["-c", c]); p.stdout.on("data", (d: any) => (o += d)); p.stderr.on("data", (d: any) => (o += d)); p.on("close", (x: any) => done(`${o.trim()} rc=${x}`)); });
  const pair: any[] = [["bash", { command: `sleep 0.5; echo 'echo made' > ${f}`, timeout: 20 }], ["bash", { command: `bash ${f}`, timeout: 5 }], ["bash", { command: "echo free", timeout: 5 }]];
  const old = await Promise.all(pair.map((c) => run(c[1].command)));
  ok(old[1].includes("No such file") , `together, as pi starts them: ${old[1].slice(-45)}`);
  spawnSync("rm", [f]);
  const [a, b, c] = batch(pair);
  ok(a.command === pair[0][1].command && c.command === "echo free" && c.timeout === 5 && b.timeout === 25, "only the dependent call changes; its time grows by the first one's");
  const started = Date.now();
  const got = await Promise.all([a, b, c].map((x, n) => run(x.command).then((o) => { h.tool_execution_end({ toolCallId: `call-0000000${n}` }); return [o, Date.now() - started]; })));
  ok(got[1][0] === "made rc=0" && (got[2][1] as number) < 400, `ordered: ${got[1][0]}, the free call after ${got[2][1]} ms`);
  h.message_end({ message: { role: "assistant", content: pair.map((x, n) => ({ type: "toolCall", id: `s${n}`, name: x[0], arguments: x[1] })) } });
  h.tool_execution_end({ toolCallId: "s0" });
  const late = { ...pair[1][1] }; h.tool_call({ toolName: "bash", toolCallId: "s1", input: late }, { cwd: D });
  ok(late.command === `bash ${f}`, "one after another (a batch with a sub-agent): no wait");
  ok(batch([["write", { path: f, content: "x" }], ["bash", { command: `sleep 5; cat ${f}` }], ["bash", { command: `pi-bg-wait bg1 && cat ${f}` }]]).slice(1).every((x) => !x.command.includes("until")), "a sleep first, or pi-bg-wait: untouched");
  ok(batch([["bash", { command: `bash ${f}` }], ["write", { path: f, content: "x" }]])[0].command === `bash ${f}`, "a later call never holds an earlier one");
  const dead = batch(pair)[1].command.replace(`/proc/${process.pid}`, "/proc/999999999");
  ok((await run(dead)).endsWith("rc=1"), "pi gone: the wait ends");
  h.session_shutdown({});
  ok(!/pi-order/.test(spawnSync("bash", ["-c", `ls -d ${b.command.match(/-e (\S+)\/\d+ /)[1]} 2>/dev/null`], { encoding: "utf8" }).stdout), "its folder is removed at the end");
}
{
  mkdirSync(`${D}/in/judge`, { recursive: true }); for (const n of ["10.txt", "2.txt", "1.txt"]) writeFileSync(`${D}/in/${n}`, "x");
  const all = `${D}/in has 4 entries: 1.txt, 2.txt, 10.txt, judge/`;
  ok(folderNote("in", D) === all && folderNote("in/", D) === all && folderNote(`${D}/in/3.txt`, "/") === all && folderNote("in/no/such/3.txt", D) === all, "a folder, and a missing file in it, or below it: its names");
  ok(folderNote("in/judge/1.txt", D) === `${D}/in/judge has 0 entries`, "an empty folder says so");
  mkdirSync(`${D}/big`); for (let n = 0; n < 300; n++) writeFileSync(`${D}/big/${n % 100 ? "shot" : "page"}-${n}.png`, "");
  ok(folderNote("big/page-x.png", D) === `${D}/big has 300 entries, those starting with "pag": page-0.png, page-100.png, page-200.png`, "a big folder: the names that start like the missing one");
  ok(folderNote("big/zzz.png", D) === `${D}/big has 300 entries, those starting with "zzz"` && folderNote("big", D)!.split(",").length === 61, "a big folder: none like it, or the first 60");
  ok(folderNote("/root/x", D) === undefined && folderNote(undefined, D) === undefined, "a folder this user cannot list, no path: nothing");
  const h: any = {}; extension({ on: (e: string, f: any) => { h[e] = f; } } as any);
  const res = (text: string, isError = true, toolName = "read") => h.tool_result({ toolName, toolCallId: "r", isError, input: { path: "in/3.txt" }, content: [{ type: "text", text }] }, { cwd: D });
  ok(res("ENOENT: no such file or directory, access 'x'").content[1].text === all && res("EISDIR: illegal operation on a directory, read").content.length === 2, "added behind the error");
  ok(res("ENOENT: a file about errors", false) === undefined && res("Offset 9 is beyond end of file") === undefined && res("ENOENT: x", true, "bash") === undefined, "a good read, another error, another tool: untouched");
}
{
  const make = (tools: any[]) => { const h: any = {}; extension({ on: (e: string, f: any) => { h[e] = f; }, getAllTools: () => tools } as any); return h; };
  const plain = [{ name: "bash", parameters: { properties: { command: {}, timeout: {} } } }], bg = [{ name: "bash", parameters: { properties: { background: {} } } }];
  const call = (h: any, input: any, hasUI: boolean) => { h.tool_call({ toolName: "bash", toolCallId: "t", input }, { cwd: D, hasUI }); return input.timeout; };
  const h = make(plain);
  ok(call(h, { command: "x" }, false) === 1800 && call(make(plain), { command: "x", timeout: null }, false) === 1800, "unattended, no timeout: 30 minutes");
  ok(call(make(plain), { command: "x", timeout: 5000 }, false) === 5000 && call(make(plain), { command: "x" }, true) === undefined && call(make(bg), { command: "x" }, false) === undefined, "its own timeout, a user present, bg-bash: untouched");
  const end = (text: string) => h.tool_result({ toolName: "bash", toolCallId: "t", isError: true, input: {}, content: [{ type: "text", text }] }, { cwd: D });
  ok(/got 1800 s/.test(end("a\n\nCommand timed out after 1800 seconds").content[1].text) && end("Command timed out after 1800 seconds") === undefined, "the error says where the limit came from, once");
}
process.exit(fail);
