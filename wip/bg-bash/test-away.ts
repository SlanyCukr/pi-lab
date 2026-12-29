// Run: node test-away.ts [<session.jsonl> [<line>]] (Node >= 23 strips the types); with a file: the notice after that line
import { readFileSync } from "node:fs";
import { awayNotice } from "./away.ts";
if (process.argv[2]) {
	const entries = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l: string) => JSON.parse(l)).slice(0, Number(process.argv[3] ?? Infinity));
	const t = performance.now();
	console.log(awayNotice(entries, Date.parse(entries.at(-1).timestamp), 30 * 60_000) || "none", `\n${entries.length} entries, ${(performance.now() - t).toFixed(1)} ms`);
	process.exit(0);
}
let fail = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fail++; };
const at = (min: number) => new Date(Date.UTC(2026, 11, 28, 18, min)).toISOString();
const user = (min: number) => ({ type: "message", timestamp: at(min), message: { role: "user", content: "go on" } });
const answer = (min: number) => ({ type: "message", timestamp: at(min), message: { role: "assistant", content: [{ type: "text", text: "done" }] } });
const step = (min: number) => ({ type: "message", timestamp: at(min), message: { role: "assistant", content: [{ type: "text", text: "looking" }, { type: "toolCall", id: "a", name: "bash", arguments: {} }] } });
const event = (min: number) => ({ type: "custom_message", timestamp: at(min), customType: "bg-bash", content: "x" });
const say = (entries: any[], min: number) => awayNotice(entries, Date.parse(at(min)), 30 * 60_000);
const three = [user(0), answer(1), event(5), answer(6), event(20), step(21), answer(22), event(40)];
ok(/3 answers of yours/.test(say(three, 40)), "three answers, 40 minutes: told, the step with a tool call is no answer");
ok(say(three, 29) === "", "29 minutes: he may still be reading");
ok(say(three.filter((_, i) => i !== 3), 40) === "", "two answers: not yet");
ok(say([...three, user(41), answer(42)], 90) === "", "he wrote again");
ok(say([], 40) === "" && say([event(1), answer(2), answer(3), answer(4)], 90) === "", "no user message at all");
ok(say(three, 40).length < 620, `length ${say(three, 40).length}`);
process.exit(fail);
