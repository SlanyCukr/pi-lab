import { appendFileSync } from "node:fs";

// Scratch probe: what goes over the wire to a model (fetch body or WebSocket frame) after every extension shaped it.
// One JSON line per request in $WIRE_PROBE_OUT: { t, url, model, system, tools: { name: description }, body }. No headers.
// Diff two runs' `body` for prompt-cache changes; after-update.sh checks `system` and `tools`.
const out = process.env.WIRE_PROBE_OUT;

const text = (c: any): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x?.text ?? "").join("\n") : (c?.text ?? (c?.parts ? text(c.parts) : "")));

function log(url: string, raw: unknown) {
	if (typeof raw !== "string" || !raw.startsWith("{")) return;
	const p = JSON.parse(raw);
	const items: any[] = Array.isArray(p.input) ? p.input : Array.isArray(p.messages) ? p.messages : [];
	if (!p.model || (!items.length && !p.input)) return;
	// pi 1.10 sends the tools of an openai/* session as `input` items of type additional_tools
	const tools: any[] = [...(p.tools ?? []), ...items.filter((x) => x?.type === "additional_tools").flatMap((x) => x.tools ?? [])];
	const system = [p.system, p.instructions, p.system_instruction, ...items.filter((x) => x?.role === "system" || x?.role === "developer").map((x) => x.content)];
	appendFileSync(out!, `${JSON.stringify({
		t: Date.now(), url: url.replace(/\?.*/, ""), model: p.model, system: system.map(text).filter(Boolean).join("\n----BLOCK----\n"),
		tools: Object.fromEntries(tools.map((x) => [x.name ?? x.function?.name ?? x.type, x.description ?? x.function?.description ?? ""])), body: p,
	})}\n`);
}

if (out && !(globalThis as any).__wireProbe) {
	(globalThis as any).__wireProbe = true;
	const safe = (url: string, raw: unknown) => {
		try {
			log(url, raw);
		} catch (e) {
			appendFileSync(out, `${JSON.stringify({ err: String(e) })}\n`);
		}
	};
	const orig = globalThis.fetch;
	globalThis.fetch = async (input: any, init?: any) => {
		safe(typeof input === "string" ? input : (input?.url ?? String(input)), init?.body);
		return orig(input, init);
	};
	const proto = (globalThis as any).WebSocket?.prototype;
	if (proto?.send) {
		const send = proto.send;
		proto.send = function (data: any) {
			safe(String(this.url ?? ""), data);
			return send.call(this, data);
		};
	}
}

export default function () {}
