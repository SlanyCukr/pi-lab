#!/bin/bash
# Run after an update of pi, pi-web or an extension package (about 1.5 minutes, a few cents):
#   ~/pi-lab/update-lab/after-update.sh [provider/model ...]
# 1. the tests of our extensions, on the pi that is installed now
# 2. per provider one real turn with one tool call and the full setup: are our tool texts and system text what goes out,
#    does the model answer, does the second request read the prompt cache (Anthropic)?
# Why: pi 1.10 changed OpenAI's request shape; for 9 days (2026-12-12 to 12-21) those sessions went out untrimmed.
# Exit 1 when a line says FAIL. A used-up quota is only noted: the request was still checked.
L=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); bad=0
[ $# -gt 0 ] || set -- anthropic/claude-opus-5-6 openai/gpt-6.3-astra google-ai-ultra/gemini-4-neon
ver() { jq -r .version "$HOME/.npm-global/lib/node_modules/@agegr/pi-web/$1package.json" 2>/dev/null || echo -; }
echo "pi $(pi --version </dev/null 2>/dev/null), pi in pi-web $(ver node_modules/@earendil-works/pi-coding-agent/) (pi-web $(ver)), pi-kit $(sed -n 's/^PI_VERSION="\([^"]*\)".*/\1/p' "$L/pi-kit/install.sh")"

for t in tool-trim/test.mjs cache-ttl/test.mjs lens-replay/test.mjs compact-at/test-size.mjs arg-fixes/test.ts bg-bash/test-mixed.ts bg-bash/test-lost.ts bg-bash/test-away.ts bg-bash/test-detached.ts; do
	if timeout 120 node "$L/wip/$t" </dev/null >"$T/test" 2>&1; then echo "ok    $t"; else echo "FAIL  $t"; tail -5 "$T/test"; bad=1; fi
done

for m in "$@"; do
	W=$T/$(tr -c 'a-z0-9\n' - <<<"$m").jsonl
	(cd "$T" && WIRE_PROBE_OUT=$W timeout 180 pi -p --mode json --no-session --model "$m" --thinking low -e "$L/update-lab/wire-probe.ts" \
		"Run the bash command 'echo wire-ok', then reply with its output only." </dev/null >"$W.events" 2>"$W.err")
	python3 - "$m" "$W" "$L/wip/tool-trim/index.ts" <<'PY' || bad=1
import json, os, sys
model, wire, trim = sys.argv[1:]
rows = [json.loads(l) for l in open(wire)] if os.path.exists(wire) else []
rows = [r for r in rows if r.get("tools")]
for r in rows: r["tools"] = {k.lower(): v for k, v in r["tools"].items()} # Anthropic gets Read, Bash, ...
ends = [json.loads(l)["message"] for l in open(wire + ".events") if l.startswith('{"type":"message_end"')]
ends = [m for m in ends if m["role"] == "assistant"]
ours = open(trim).read()
bad, notes = [], []
if not rows: bad.append("no request with tools was seen: " + open(wire + ".err").read()[-200:].strip())
for r in rows[:1]:
    for t in ("read", "bash", "edit", "write"):
        if not r["tools"].get(t) or r["tools"][t][:60] not in ours: bad.append(f"the text of `{t}` is not ours: {r['tools'].get(t, 'missing')[:60]!r}")
    if len(r["system"]) < 2000: bad.append(f"system text not found ({len(r['system'])} characters)")
    if "<tools>\n" in r["system"] or "Available tools:\n" in r["system"]: bad.append("the system text lists the tools again")
    if "<name>pi-lens-" in r["system"]: bad.append("the system text offers the pi-lens skills")
    notes.append(f"{len(r['tools'])} tools, system text {len(r['system']):,} characters")
error = next((m["errorMessage"] for m in ends if m.get("errorMessage")), "")
said = "".join(c.get("text", "") for m in ends[-1:] for c in m["content"])
if error.startswith("429") or "usage limit" in error: notes.append("NO ANSWER, quota used up: " + error[:110])
elif "wire-ok" not in said: bad.append(f"no right answer: {(error or said)[:200]!r}")
elif model.startswith("anthropic/"):
    read = ends[-1]["usage"]["cacheRead"]
    notes.append(f"cache read {read:,} tokens")
    if not read: bad.append("the second request read nothing from the prompt cache")
print(f"{'FAIL' if bad else 'ok  '}  {model}: {'; '.join(bad + notes)}")
sys.exit(bool(bad))
PY
done
rm -rf "$T"
exit $bad
