/**
 * Background commands a session still counts on although the process that ran them is gone.
 *
 * A reload, a restart of pi-web or of the machine ends every command and monitor of the session, and nothing said so:
 * the model's last word on them stayed "its result will arrive as a message". 2026-10-15..12-27: 7 restarts, 19 commands.
 * On 12-02 it waited 1.5 h for workers killed with pi-web and then told the user that commands stop after 60 minutes.
 * Read from the session's own entries, so it also covers what ran before this code existed.
 */

export type Lost = { id: string; monitor: boolean; command: string; log?: string };

const LEAD = "Background work lost:";
const START = /^\s*(?:(Monitor) (bg\d+) started \(|(?:Started in the background as|Still running after \d+s, so it now runs in the background as) (bg\d+) \(process group)/;
const END = /^(?:(?:Background command|Monitor) (bg\d+) (?:finished:|ended:|expired after|was stopped)|Stopped (bg\d+)[.,]|(bg\d+) had already finished)/gm;
const LOG = /\S*\/pi-bg-bash-\w+\/cmd-\d+\.log/;

const texts = (content: unknown): string[] =>
	typeof content === "string" ? [content] : Array.isArray(content) ? content.filter((c) => c?.type === "text").map((c) => String(c.text ?? "")) : [];

export function lostJobs(entries: readonly any[]): Lost[] {
	const live = new Map<string, Lost>();
	const commands = new Map<string, string>();
	let dir: string | undefined;
	for (const entry of entries) {
		const message = entry?.type === "message" ? entry.message : undefined;
		if (message?.role === "assistant") {
			for (const c of Array.isArray(message.content) ? message.content : []) if (c?.type === "toolCall" && c.name === "bash") commands.set(c.id, String(c.arguments?.command ?? ""));
			continue;
		}
		const own = entry?.type === "custom_message" && entry.customType === "bg-bash";
		if (!own && !(message?.role === "toolResult" && message.toolName === "bash")) continue;
		for (const text of texts(own ? entry.content : message.content)) {
			if (own && text.startsWith(LEAD)) live.clear(); // already told
			for (const end of text.matchAll(END)) live.delete((end[1] ?? end[2] ?? end[3])!);
			const start = own ? null : START.exec(text);
			if (!start) continue;
			const log = LOG.exec(text)?.[0];
			// each process has its own log directory: what an earlier one left open is long over
			const from = log?.slice(0, log.lastIndexOf("/"));
			if (from !== dir) live.clear();
			dir = from;
			const id = (start[2] ?? start[3])!;
			live.set(id, { id, monitor: Boolean(start[1]), command: commands.get(message.toolCallId) ?? "", log });
		}
	}
	return [...live.values()];
}

/** The message for the model; `bootedAt` only when the machine itself started after the last entry. */
export function lostNotice(lost: Lost[], lastEntry: string | undefined, bootedAt: string | undefined, hasLog: (path: string) => boolean): string {
	const lines = lost.map(({ id, monitor, command, log }) => {
		const short = command.length > 200 ? `${command.slice(0, 200)}\u2026` : command;
		return `- ${monitor ? "monitor " : ""}${id} \`${short.replace(/\s+/g, " ")}\`${log && hasLog(log) ? `; its output until then: ${log}` : ""}`;
	});
	const when = [lastEntry && `last entry before that: ${lastEntry}`, bootedAt && `this machine itself started again at ${bootedAt}`].filter(Boolean).join("; ");
	return (
		`${LEAD} this session was loaded again${when ? ` (${when})` : ""}. These commands no longer run for it, and no result of theirs will come:\n` +
		`${lines.join("\n")}\nCheck what became of the work behind them, and start again what is still needed.`
	);
}
