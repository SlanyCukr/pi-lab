/**
 * A line for an answer that nobody waits for.
 *
 * While the user is away, results and watches start run after run, and each answer told only its own event. 2026-12-28
 * 19:23 to 05:02: 42 answers, 5,416 words; the newest was about one job, the two releases of the night stood 13 and 17
 * answers higher. Since 12-23 the user came back to 10 or more such answers 16 times, 7 times with "how is it going?",
 * "anything needs me?". So the wake-up says since when he has been silent and asks for an answer that stands alone.
 * Read from the session's entries, so it survives a restart. A loop tick is a user message and starts the count again.
 */

const MIN_ANSWERS = 3;

const said = (content: unknown): boolean =>
	Array.isArray(content) && !content.some((c) => c?.type === "toolCall") && content.some((c) => c?.type === "text" && String(c.text ?? "").trim());

/** "" while the user is around: fewer than MIN_ANSWERS finished answers since his last message, or `awayMs` not over. */
export function awayNotice(entries: readonly any[], now: number, awayMs: number): string {
	let answers = 0;
	for (let i = entries.length - 1; i >= 0; i--) {
		const message = entries[i]?.type === "message" ? entries[i].message : undefined;
		if (message?.role === "assistant" && said(message.content)) answers++;
		if (message?.role !== "user") continue;
		const at = Date.parse(entries[i].timestamp ?? "");
		if (answers < MIN_ANSWERS || !(now - at >= awayMs)) return "";
		const since = new Date(at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
		return (
			`(The user last wrote at ${since}; ${answers} answers of yours have come since, and on return only the newest gets read. ` +
			`If you end your turn now, that answer has to stand alone, in at most 8 lines: first what needs the user, then what is different for them since ${since} ` +
			`(live, failed, decided; the biggest first, also if an earlier answer told it), then what runs now. Leave out the steps in between.)`
		);
	}
	return "";
}
