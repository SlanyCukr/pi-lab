#!/bin/bash
# Live switch pi 1.6.0 -> 1.10.0 + extension updates (2026-12-12). What changed upstream: NOTES.md.
# pi-web is separate (switch-web.sh, run last: its restart ends pi-web sessions). Rollback: ./rollback.sh.
set -euo pipefail
W=/home/loop/pi-lab/wip/pi-update-1.10
A=/home/loop/.pi/agent
G=/home/loop/.npm-global
B=$W/before
step() { printf '\n== %s\n' "$*"; }
ver() { python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['version'])" "$1" 2>/dev/null || echo -; }
PKGS="pi-lens @gotgenes/pi-subagents @gotgenes/pi-permission-system pi-web-access @gotgenes/pi-anthropic-auth"

systemctl --user is-active -q find-gaps-media_monitoring && { echo "loop still running: stop it first (run.sh stop)"; exit 1; }
systemctl --user is-active -q harness-review.service && { echo "harness review running: wait for it"; exit 1; }

step "1. snapshot (rollback source)"
mkdir -p "$B"
[ -f "$B/versions.txt" ] || {
  cp "$A/settings.json" "$A/npm/package.json" "$A/npm/package-lock.json" "$A/models.json" "$B/"
  cp "$A/extensions/tool-groups/index.ts" "$B/tool-groups.index.ts"
  { echo "pi $(ver $G/lib/node_modules/@earendil-works/pi-coding-agent/package.json)"
    echo "pi-web $(ver $G/lib/node_modules/@agegr/pi-web/package.json)"
    for p in $PKGS; do echo "$p $(ver $A/npm/node_modules/$p/package.json)"; done; } > "$B/versions.txt"; }
cat "$B/versions.txt"

step "2. pi 1.10.0 (global)"
npm i -g --prefix "$G" @earendil-works/pi-coding-agent@1.10.0 --no-audit --no-fund 2>&1 | tail -2
hash -r; pi --version

step "3. extension packages (npm i, not pi update --extensions: that rewrites permission-system's pin)"
python3 - "$A/npm/package.json" <<'EOF'
import json, sys
p = sys.argv[1]; d = json.load(open(p))
want = {"pi-lens": "^4.6.1", "@gotgenes/pi-subagents": "^26.0.2", "@gotgenes/pi-permission-system": "40.3.0",
        "pi-web-access": "^0.48.0", "@gotgenes/pi-anthropic-auth": "^3.9.0"}
assert set(want) <= set(d["dependencies"]), "a package is missing from npm/package.json"
d["dependencies"].update(want)
assert d.get("allowScripts"), "allowScripts missing"
open(p, "w").write(json.dumps(d, indent=2) + "\n")
EOF
(cd "$A/npm" && npm i --no-audit --no-fund 2>&1 | tail -2)
for p in $PKGS; do echo "$p $(ver $A/npm/node_modules/$p/package.json)"; done
[ "$(ver $A/npm/node_modules/@gotgenes/pi-permission-system/package.json)" = 40.3.0 ] || { echo "permission-system is not 40.3.0"; exit 1; }

step "4. models.json: pi 1.10.0 ships claude-fable-5-2 and glm-5.4 itself"
pi --list-models > /tmp/models-before-rm.txt 2>/dev/null
mv "$A/models.json" /tmp/models.json.removed
pi --list-models 2>/dev/null | grep -E 'claude-fable-5-2|glm-5\.4' || { echo "built-in entries missing: models.json put back"; mv /tmp/models.json.removed "$A/models.json"; exit 1; }

step "5. tool-groups: notices.* setting (pi 1.6.1 replaced showCacheMissNotices)"
cp "$W/../tool-groups/index.ts" "$A/extensions/tool-groups/index.ts.new" && mv "$A/extensions/tool-groups/index.ts.new" "$A/extensions/tool-groups/index.ts"
diff -q "$W/../tool-groups/index.ts" "$A/extensions/tool-groups/index.ts"

step "6. verify: one turn on Node 24 and one in the runner's form on Node 26"
cd /tmp
timeout 180 pi -p --model anthropic/claude-haiku-5-5 --no-session "Run the bash command: echo node24-ok. Reply with its output only." < /dev/null 2> "$W/verify24.err" | tail -1
d=$(mktemp -d)
echo "Answer briefly." > "$d/note.md"
echo "Run the bash command: echo node26-ok. Reply with its output only." > "$d/prompt.txt"
PATH=/home/loop/.local/node26/bin:$PATH timeout 180 pi -p --model anthropic/claude-haiku-5-5 --thinking low --tools read,grep,find,ls,bash \
  --append-system-prompt "$d/note.md" --session-dir "$d/s" < "$d/prompt.txt" 2> "$W/verify26.err" | tail -1
f=$(ls "$d"/s/*.jsonl | head -1)
python3 - "$f" <<'EOF'
import json, sys
u = [json.loads(l)["message"]["usage"] for l in open(sys.argv[1]) if '"usage"' in l and '"assistant"' in l]
print("runner-form usage keys:", sorted(u[-1]) if u else "NONE", "| cost", u[-1].get("cost", {}).get("total") if u else None)
EOF
grep -v '^Warning: Extension package ' "$W/verify24.err" "$W/verify26.err" | head -5 || true
cd /tmp && rm -rf "./$(basename "$d")"
echo "CLI switch done; pi-web next: ./switch-web.sh"
