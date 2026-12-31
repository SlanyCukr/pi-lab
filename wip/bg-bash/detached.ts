/**
 * A line behind a command that starts a detached job (`systemd-run --unit X …`): its end reaches nobody by itself.
 *
 * The main session starts its jobs on the agent machine that way (269 calls from 12-24 to 12-30) and learns of their
 * end from a session-long monitor. That monitor's filter drops some kinds of end lines, and the session no longer sees
 * the filter: wake-ups show the first 80 characters of the command. 2026-12-30: two of three design rounds ended
 * unnoticed, for 55 and 85 minutes, until the user asked. So the line names the watches with their whole
 * command and the way to wait. Not for a call that waits itself (`--wait`) or a service that stays (`Restart=`).
 */

const START = /\bsystemd-run\b([^\n]*?)--unit[= ]["']?([^\s"';&|)]+)([^\n]*)/g;

export function detachedNotice(command: string, monitors: readonly { id?: string; command: string }[]): string {
	const units = new Set<string>();
	for (const [, before, unit, after] of command.matchAll(START)) {
		if (!/\s--wait\b|\bRestart=/.test(before + after)) units.add(unit);
	}
	if (!units.size) return "";
	const names = [...units].join(", ");
	const watches = monitors.length
		? `What wakes you now: ${monitors.map((m) => `monitor ${m.id} \`${m.command}\``).join("; ")}. If its filter drops the line that ends ${names}, or no line is written,`
		: "Nothing wakes you when it ends. If you or the user wait for it,";
	return (
		`(${names}: detached, this call does not see its end. ${watches} start a second call with background: true that exits with the unit, on the machine it runs on: ` +
		`\`while systemctl --user is-active -q ${[...units][0]}; do sleep 20; done; <show the result>\`.)`
	);
}
