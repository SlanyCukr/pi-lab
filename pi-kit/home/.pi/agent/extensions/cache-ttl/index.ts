/**
 * cache-ttl — 1-hour prompt cache for a main session with a user, 5 minutes for sub-agents and headless runs.
 *
 * pi marks Anthropic cache breakpoints `{type: "ephemeral"}` (5 minutes) unless
 * PI_CACHE_RETENTION=long is set, and that variable would apply to every session in
 * the process, sub-agents included. A main session sits idle for longer than five
 * minutes all the time (the user reads, a background command runs), and each time it
 * pays for its whole context again; a sub-agent lives for minutes and would only pay
 * the higher 1-hour write price for nothing.
 *
 * So: leave the variable unset, and in the main session rewrite the breakpoints of an
 * Anthropic request to `ttl: "1h"`. Sub-agents are left as pi built them.
 * A headless run (`pi -p`, ctx.hasUI false) keeps pi's 5 minutes too (2026-12-26): no user makes it wait, and pi's
 * warmer holds the entry through a long tool call. On 12-25 the agents on msa2 paid $99 for 1-hour writes; at the
 * 5-minute price with the refreshes that is $65.
 * Env: PI_CACHE_TTL_MAIN ("1h" or "5m" for every main session, whatever its mode), PI_CACHE_TTL_DEBUG.
 *
 * System-prompt pin (2026-09-23). pi 0.87.1 starts a turn for a `sendMessage(..., {triggerTurn})`
 * custom message (bg-bash "finished", sub-agent notifications, compact-at) through
 * `_runAgentPrompt` directly, without `before_agent_start`. That run gets pi's base system
 * prompt, not the one the hooks built (pi-permission-system moves the tool list), so the
 * whole conversation is re-written to cache, and again on the next normal turn. Measured:
 * 6 of 7 bg-bash wake-ups missed the cache, about $2 each at 250K context.
 * Fix: remember the system prompt of the last hooked run and reuse it in an unhooked run,
 * but only when the tool list is the same. Env: PI_PROMPT_PIN=0 turns the pin off.
 *
 * One system head per request (2026-10-16). pi 1.2.0 keeps a tool change (web_enable) as a
 * system message in mid-conversation. When a legacy `context` handler returns a new list
 * (pi-lens does, on turns with findings), pi rebuilds the request as `[getCurrentSystemMessage(),
 * ...returned]`: a merged head, with the mid-conversation message gone. On other turns the original
 * head and that message stay. So each pi-lens turn flips the system prompt and the tools, and
 * Anthropic drops every earlier thinking block (`prefix_binding_mismatch`) and re-writes the cache
 * from the head: cycle 275 paid $44 of avoidable cache writes that way in 36 of 156 turns. Fix:
 * always send the merged form. A session without a tool or prompt change is unchanged; in a real
 * pi-lens run with one, head changes went 14 -> 0, misses 9 -> 5 (all in the first few turns after
 * the change) and cache writes -45 %. Env: PI_SYSTEM_FOLD=0 turns it off.
 *
 * No cache warming in a main session with 1-hour entries (2026-11-11). pi's cache warmer (`cacheWarming`, default "streaming")
 * re-sends the last request with a one-token cap while a long tool call runs, every 90 % of the TTL it reads
 * from PI_CACHE_RETENTION: 270 s, since that is unset. It stops one hour after the real request. The main
 * session's entries are 1 h ones (written here), so every such refresh lands on a live entry and buys nothing:
 * 575 refreshes in 14 days, all in main sessions, $21.29, while no main-session tool call ran past 60 min.
 * Such a session answers `cache_warming_decision` with "stop"; sub-agents and headless runs keep pi's decision.
 */

import { getCurrentSystemMessage } from "@earendil-works/pi-ai";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const ttlOf = (ctx: any): string => process.env.PI_CACHE_TTL_MAIN ?? (ctx?.hasUI === false ? "5m" : "1h");

// Prefix-divergence log (2026-09-24): some main-session requests after an 8-35 min pause
// read only the system prompt from cache although every write is 1 h. This records, per
// main-session Anthropic request, where the payload stopped matching the previous one
// (system, tools, or message index) so a miss can be told apart from a server-side
// eviction. Hashes and 80-char snippets only. PI_CACHE_DIVERGENCE_LOG=0 turns it off.
const DIVERGENCE_LOG = join(dirname(fileURLToPath(import.meta.url)), "divergence.jsonl");
// JSON.stringify(undefined) is undefined (a run with --no-tools has no tool list), which update() rejects.
const hash = (value: unknown): string =>
	createHash("sha1").update(JSON.stringify(value) ?? "undefined").digest("hex").slice(0, 12);
// Breakpoints move to the newest message every turn; they are not part of the content.
const withoutCacheControl = (message: any): any =>
	Array.isArray(message?.content)
		? { ...message, content: message.content.map(({ cache_control: _drop, ...rest }: any) => rest) }
		: message;
const snippet = (message: any): string => JSON.stringify(message?.content ?? "").slice(0, 80);

export default function (pi: ExtensionAPI) {
	const isChild = () => {
		try {
			const active = pi.getActiveTools();
			return active.includes("notify_parent") || active.includes("ask_parent");
		} catch {
			return true; // unsure: leave the request alone
		}
	};

	// --- system-prompt pin ---------------------------------------------------------------
	const PIN = process.env.PI_PROMPT_PIN !== "0";
	let hookPending = false;
	let runHooked = true;
	// A system prompt is a string (openai) or a list of content blocks (anthropic)
	type SystemValue = string | Array<Record<string, unknown>>;
	let pinned: { model: string; tools: string; field: string; key: string; value: SystemValue } | undefined;
	const toolKey = (payload: any): string =>
		JSON.stringify((payload.tools ?? []).map((t: any) => t?.name ?? t?.function?.name ?? ""));
	// Which payload field holds the system prompt, per API shape
	const systemField = (payload: any): string | undefined => {
		if ("system" in payload) return "system"; // anthropic-messages
		if (typeof payload.instructions === "string") return "instructions"; // openai responses / codex
		const first = payload.messages?.[0];
		if (first && (first.role === "system" || first.role === "developer")) return "messages[0]"; // chat completions
		return undefined;
	};
	const readField = (payload: any, field: string): SystemValue =>
		field === "messages[0]" ? payload.messages[0].content : payload[field];
	const writeField = (payload: any, field: string, value: SystemValue): any =>
		field === "messages[0]"
			? { ...payload, messages: [{ ...payload.messages[0], content: value }, ...payload.messages.slice(1)] }
			: { ...payload, [field]: value };

	pi.on("before_agent_start", () => {
		hookPending = true;
	});
	pi.on("agent_start", () => {
		runHooked = hookPending;
		hookPending = false;
	});
	pi.on("session_start", () => {
		pinned = undefined; // new session or /reload: prompt may have changed
	});

	const pinSystemPrompt = (payload: any): any => {
		if (!PIN || !payload) return undefined;
		const field = systemField(payload);
		if (!field) return undefined;
		const value = readField(payload, field);
		const key = JSON.stringify(value);
		const model = String(payload.model ?? "");
		const tools = toolKey(payload);
		if (runHooked) {
			pinned = { model, tools, field, key, value: structuredClone(value) };
			return undefined;
		}
		if (!pinned || pinned.model !== model || pinned.tools !== tools || pinned.field !== field || pinned.key === key) return undefined;
		if (process.env.PI_CACHE_TTL_DEBUG) console.error(`[cache-ttl] ${model}: unhooked run, reusing the hooked system prompt`);
		return writeField(payload, field, structuredClone(pinned.value));
	};

	let previous: { at: number; system: string; tools: string; messages: string[]; raw: any[] } | undefined;
	const logDivergence = (payload: any): void => {
		if (process.env.PI_CACHE_DIVERGENCE_LOG === "0" || !payload || !("system" in payload) || !Array.isArray(payload.messages) || isChild()) return;
		const raw = payload.messages.map(withoutCacheControl);
		const current = { at: Date.now(), system: hash(payload.system), tools: hash(payload.tools), messages: raw.map(hash), raw };
		const prev = previous;
		previous = current;
		if (!prev) return;
		const shared = Math.min(prev.messages.length, current.messages.length);
		let firstDiff = -1;
		for (let i = 0; i < shared; i++) {
			if (prev.messages[i] !== current.messages[i]) {
				firstDiff = i;
				break;
			}
		}
		// A pure append (the normal turn) is not logged; compaction shortens the list and is expected.
		const shrunk = current.messages.length < prev.messages.length;
		if (prev.system === current.system && prev.tools === current.tools && firstDiff < 0 && !shrunk) return;
		const entry = {
			ts: new Date(current.at).toISOString(),
			gapS: Math.round((current.at - prev.at) / 1000),
			model: payload.model,
			systemChanged: prev.system !== current.system,
			toolsChanged: prev.tools !== current.tools,
			firstDiff,
			prevLen: prev.messages.length,
			len: current.messages.length,
			role: firstDiff >= 0 ? current.raw[firstDiff]?.role : undefined,
			before: firstDiff >= 0 ? snippet(prev.raw[firstDiff]) : undefined,
			after: firstDiff >= 0 ? snippet(current.raw[firstDiff]) : undefined,
		};
		try {
			appendFileSync(DIVERGENCE_LOG, JSON.stringify(entry) + "\n");
		} catch (err) {
			if (process.env.PI_CACHE_TTL_DEBUG) console.error(`[cache-ttl] divergence log failed: ${err}`);
		}
	};

	// --- one system head per request (see the header) ---------------------------------------
	// `context_with_system` runs after every `context` handler, so it sees both shapes: the original
	// (initial system message plus later ones) and pi's rebuild after a handler returned messages
	// (one merged head). Both become the merged head; a lone leading system message is left as is.
	// Claude 5.6+ strictly enforces prefix binding after thinking blocks (HTTP 400 "bound to a
	// different conversation" if the head changes mid-conversation), so leave mid-conversation
	// system/tool messages untouched on 5.6 models where the API supports them natively.
	const FOLD = process.env.PI_SYSTEM_FOLD !== "0";
	const strictPrefixModel = (ctx: any): boolean => {
		const id = String(ctx?.model?.id ?? "");
		return /claude-.*-5-6\b/.test(id);
	};
	pi.on("context_with_system", (event: any, ctx: any) => {
		const messages = event?.messages;
		if (!FOLD || !Array.isArray(messages) || strictPrefixModel(ctx)) return undefined;
		const systemAt = messages.flatMap((m: any, i: number) => (m?.role === "system" ? [i] : []));
		if (systemAt.length === 0 || (systemAt.length === 1 && systemAt[0] === 0)) return undefined;
		const head = getCurrentSystemMessage(messages);
		if (!head) return undefined;
		return { messages: [head, ...messages.filter((m: any) => m?.role !== "system")] };
	});

	// See the header: a 1 h entry outlives pi's whole warming window, so a refresh only re-reads the context.
	pi.on("cache_warming_decision", (_event: any, ctx: any) => (ttlOf(ctx) === "1h" && !isChild() ? { action: "stop" } : undefined));

	pi.on("before_provider_request", (event: any, ctx: any) => {
		const pinnedPayload = pinSystemPrompt(event.payload);
		const ttlPayload = markTtl(pinnedPayload ?? event.payload, ttlOf(ctx));
		logDivergence(ttlPayload ?? pinnedPayload ?? event.payload);
		return ttlPayload ?? pinnedPayload;
	});

	const markTtl = (payload: any, ttl: string): any => {
		// Anthropic messages shape only: `system` blocks plus `messages`, breakpoints as cache_control
		if (ttl !== "1h" || !payload || !Array.isArray(payload.messages) || !("system" in payload) || isChild()) return undefined;

		// Only where Anthropic defines breakpoints: system blocks, tool definitions and
		// message content blocks. Tool inputs and schemas may hold a `cache_control` key
		// of their own and are passed through untouched.
		let changed = false;
		const mark = (block: any): any => {
			if (!block || typeof block !== "object" || block.cache_control?.type !== "ephemeral" || block.cache_control.ttl === ttl) return block;
			changed = true;
			return { ...block, cache_control: { ...block.cache_control, ttl } };
		};
		const blocks = (list: any): any => (Array.isArray(list) ? list.map(mark) : list);
		const next = {
			...payload,
			system: blocks(payload.system),
			tools: blocks(payload.tools),
			messages: payload.messages.map((message: any) => (Array.isArray(message?.content) ? { ...message, content: blocks(message.content) } : message)),
		};
		if (changed && process.env.PI_CACHE_TTL_DEBUG) console.error(`[cache-ttl] ${payload.model}: breakpoints set to ${ttl}`);
		return changed ? next : undefined;
	};
}
