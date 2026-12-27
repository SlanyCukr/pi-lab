// Run: node test-lost.ts [<session.jsonl>] (Node >= 23 strips the types); with a file: what that session would be told now
import { readFileSync } from "node:fs";
import { lostJobs, lostNotice } from "./lost.ts";
if (process.argv[2]) {
	const entries = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l: string) => JSON.parse(l));
	const t = performance.now();
	const lost = lostJobs(entries);
	console.log(`${entries.length} entries, ${Math.round(performance.now() - t)} ms\n${lost.length ? lostNotice(lost, "X", "Y", () => false) : "nothing lost"}`);
	process.exit(0);
}
let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fail++; };
const call = (id: string, command: string) => ({ type: "message", message: { role: "assistant", content: [{ type: "toolCall", id, name: "bash", arguments: { command } }] } });
const result = (toolCallId: string, ...text: string[]) => ({ type: "message", message: { role: "toolResult", toolName: "bash", toolCallId, content: text.map((t) => ({ type: "text", text: t })) } });
const own = (content: string) => ({ type: "custom_message", customType: "bg-bash", content });
const started = (n: number, dir = "aaaaaa") => `Started in the background as bg${n} (process group 1). Its result will arrive.\nProgress if needed: tail -n 20 /tmp/pi-bg-bash-${dir}/cmd-${n}.log\nStop it: kill -- -1`;
const monitor = (n: number, dir = "aaaaaa") => `Monitor bg${n} started (persistent: runs until stopped).\nStop it: pi-bg-stop bg${n}\nFull output: /tmp/pi-bg-bash-${dir}/cmd-${n}.log`;
const ids = (...e: any[]) => lostJobs(e).map((l) => l.id).join();
const open = [call("a", "sleep 99"), result("a", started(1)), call("b", "tail -F q"), result("b", monitor(2))];
ok(ids(...open) === "bg1,bg2", "both still open");
ok(lostJobs(open)[1].command === "tail -F q" && lostJobs(open)[1].monitor && lostJobs(open)[1].log === "/tmp/pi-bg-bash-aaaaaa/cmd-2.log", "command, kind and log of a monitor");
ok(ids(...open, own("Background command bg1 finished: exit code 0, ran 5s.\n$ sleep 99\nx")) === "bg2", "a finished one is over");
ok(ids(...open, own("Monitor bg2 `tail -F q`, 1 new line:\nhello")) === "bg1,bg2", "a monitor's line does not end it");
ok(ids(...open, own("Monitor bg2 `tail -F q`, 1 new line:\nhello\n\nMonitor bg2 ended: exit code 0, ran 9s, 1 lines delivered.\n$ tail -F q")) === "bg1", "a monitor that ended behind its last line");
for (const t of ["Monitor bg2 expired after 3600s with 3 lines delivered.", "Monitor bg2 was stopped: more than 120 lines in a minute.", "Stopped bg2, after 3 delivered lines. Nothing more will arrive from it.", "== pi-bg-stop bg2\nStopped bg2. Nothing more will arrive from it.", "bg2 had already finished."])
	ok(ids(...open, result("c", t)) === "bg1", `ends: ${t.slice(0, 44).replace("\n", " ")}`);
ok(ids(...open, result("c", "Note: the sleep ended after 4s\n\nBackground command bg1 finished: exit code 0")) === "bg2", "a result inside a wait or a poll");
ok(ids(...open, call("d", "x"), result("d", started(1, "bbbbbb"))) === "bg1", "a new process: what the old one left open is not told again");
ok(ids(...open, own(lostNotice(lostJobs(open), undefined, undefined, () => false))) === "", "told once");
ok(ids(call("a", "cat log"), result("a", `12-26 toolResult: ${started(7)}`), result("a", `x\n${started(8)}`)) === "", "a printed log of another session starts nothing");
ok(ids(call("a", "x"), result("a", "partial output", `\nStill running after 240s, so it now runs in the background as bg3 (process group 9); its output so far is above.`)) === "bg3", "a hand-off behind the output so far");
const text = lostNotice([{ id: "bg1", monitor: false, command: `a\n${"b".repeat(300)}`, log: "/tmp/l" }], "2026-12-26 20:50", "2026-12-27 13:20", () => true);
ok(text.includes("last entry before that: 2026-12-26 20:50; this machine itself started again at 2026-12-27 13:20") && text.includes("its output until then: /tmp/l") && text.length < 620, "the notice: times, log, a short command");
process.exit(fail);
