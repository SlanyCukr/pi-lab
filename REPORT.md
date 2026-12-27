# pi setup and extension survey, 2026-09-17

Log of the user's pi setup: what is installed, why, and what was tried.

## Current setup (as of 2026-12-22, pi 1.11.0)

This section is the source of truth; the sections below explain how it got here.

**On the Pi (`loop` user, since 2026-10-04)** the table's laptop setup differs: `Explore` runs on `anthropic/claude-sonnet-5-6` at high (2026-12-22; Opus 5.5 medium 11-21..12-21, Sonnet 5.5 low before), `worker` (high) and the advisor on `anthropic/claude-opus-5-6` (2026-12-21; Opus 5.5 before), and `reviewer` on `openai/gpt-6.3-astra` (2026-12-16; loop service uses `FG_REVIEW_MODEL=cross`, pairing Astra and Opus 5.6); Z.AI only in the loop's sessions (`ZAI_API_KEY` from its env.sh enables a project copy of `explore-glm`, 2026-10-18; `FG_SUBAGENT_MODEL` for GLM sub-agents is commented out since 11-02, after they used up prod's shared quota), elsewhere `explore-glm` is off; the loop's env.sh puts `~/.local/node26` first (c351, G441: prod's Node 26), so loop sessions run pi on Node 26, everything else on Node 24; no local Gemma, no desktop notifications. ImageMagick 7 in `~/.local/opt/imagemagick`, wrapper `~/bin/magick` (runner screenshots, stub tests); `~/bin/identify` and `~/bin/compare` call it (2026-11-23, copies in `wip/bin-shims/`). See `AGENTS.md` "This copy".

| Role | How it is wired |
|---|---|
| Default main session | `google-ai-ultra/gemini-4-neon` (2026-12-16, the user; Fable 5.2 before). Unattended jobs name their own model since 2026-11-11: loop service pins Astra (discovery/Explore/critic) and Opus 5.6 (cycles/cross-reviews/sweep); harness review `HARNESS_REVIEW_MODEL` (default Opus 5.6, Astra fallback since 2026-12-22; smoke-test prompt pins `--model anthropic/claude-opus-5-6`), thinking `high`, Anthropic via `@gotgenes/pi-anthropic-auth` 3.9.0 |
| Worker sub-agent `worker` | `anthropic/claude-opus-5-6` (2026-12-21; Opus 5.5 before), thinking high, `read/edit/write/bash/grep/find/ls/lens_diagnostics/lsp_navigation`, non-isolated (permission policy applies), for multi-file edits and debugging |
| Explorer sub-agent `Explore` | `anthropic/claude-sonnet-5-6`, thinking high (2026-12-22, the user; Opus 5.5 medium 11-21..12-21, `anthropic/claude-sonnet-5-5` low 10-18..11-21), read/grep/find/ls; the main session decides when to use it from the `subagent` tool's description (GPT-6 Luna reverted 2026-09-22: 11/15 vs 15/15) |
| Explorer alternative `explore-glm` | `zai/glm-5.3`, same rules, for parallel fan-out |
| Reviewer sub-agent `reviewer` | `openai/gpt-6.3-astra` (2026-12-16; Opus 5.5 before; loop service overrides with `FG_REVIEW_MODEL=cross` pairing Astra and Opus 5.6), thinking xhigh, read/grep/find/ls/bash |
| Advisor tool | `anthropic/claude-opus-5-6` (2026-12-21; Opus 5.5 before; Claude subscription), effort high, `~/.config/rpiv-advisor/advisor.json` |

Packages (`~/.pi/agent/settings.json`; updated 2026-12-22 with pi 1.11.0, `wip/pi-update-1.10/`: `NOTES.md` for what changed upstream, `switch.sh`, `rollback.sh`): `@gotgenes/pi-anthropic-auth` 3.9.0 (3.4.5 or newer is needed for pi 1.6's message threads), `@gotgenes/pi-subagents` 27.0.0 (tool `subagent`; stops a sub-agent at `max_turns`; since 26 a message with a `subagent` call runs its tool calls one at a time),
`@gotgenes/pi-permission-system@40.3.0`, pinned in `settings.json` since 2026-12-24, so `pi update` skips it (the major after 44 no longer reads `yoloMode`: each ask rule and each `timeout <script>` is refused in a headless session) from npm (our #962 fix upstream since 33.1.0; 40.x also matches an absolute rule against a relative path, hence six work-tree `rm -rf` allow rules),
`pi-web-access` 0.49.0 (new tools `source_check`, `get_search_content`), `pi-lens` 4.7.0, and the advisor `~/.pi/agent/local-packages/rpiv-advisor` (upstream 2.15.0, which now has our session-id and WebSocket fixes, plus only our prompt `prompts/advisor-system.txt`; diff, switch and rollback scripts in `wip/pi-update-1.5/`).
`~/.pi/agent/npm/package.json` `allowScripts` (npm 11): `@ast-grep/cli`, `esbuild` allowed (install or check their binaries); `protobufjs`, `@google/genai`, `tree-sitter-bash` denied (no-op, warning only, or a prebuilt linux-arm64 binary).
Global npm packages: `npm i -g --prefix ~/.npm-global …`. A bare `-g` from a pi-web shell installs into `~/.local/node`, first on the units' PATH but not in `pi-web.service`.
`settings.json` also: `"shellCommandPrefix": "unset NODE_ENV"` (pi-web's Next.js server sets `NODE_ENV=production`, and every bash command inherited it); retry `{"enabled": true, "maxRetries": 8, "baseDelayMs": 3000}` (12.7 min of backoff); `warnings.anthropicExtraUsage: false`; `"cacheWarming": "streaming"` (2026-11-22: pi refreshes a cache only during a run, not for 30 min after it; finished sub-agents were refreshed 41 times in 12.5 h).

Own extensions in `~/.pi/agent/extensions/` (dev copies in `~/pi-lab/wip/`):
- `claude-usage` (2026-11-25): writes Anthropic's `anthropic-ratelimit-unified-*` response headers (the subscription's real weekly use, `7d-utilization` 0..1, and `7d-reset`) to `~/.local/state/claude-usage.json` on every response; files only, prompt unchanged. The find-gaps runner paces its cycles from it. Since 2026-11-26 each change of a limit's value is also appended to `claude-usage.log` (`7d` all models, `7d_oi` a second weekly limit that only Fable responses carry); `wip/find-gaps/account-usage.py` sets each rise against this host's own use.
- `bg-bash`: background bash, sub-agent hand-off, `monitor: true`/`persistent` watches, `/loop` + `schedule_wakeup` + `loop` tool, pi-web liveness hold; `pi-bg-wait`/`pi-bg-stop` at the start or end of a `&&`/`;` chain run in order, `&&` honoured; a main-session `sleep N; check` (N >= 30) ends when a background command finishes, its result inline (2026-11-09) (`index.ts`, `loop.ts`, `mixed.ts`). Since 2026-11-11 a result that arrives during a run joins it at the next `turn_end` (custom message + `continue`), not at `agent_end`: 93 of 163 main-session results had come more than 5 min late, and a loop cycle (one `pi -p` run) got its review verdict after its last answer. Before it starts a turn from idle it emits `bg-bash:before-wake` on the session's event bus; a listener that sets `hold` on the gate makes it wait (2026-11-14, used by `compact-at`). Since 2026-11-17, in a headless main session (`pi -p`) `pi-bg-wait <id>` waits until the command exits or the call's timeout passes, and the hand-off notice names it; interactive sessions and sub-agents keep the 240 s window. Seconds after the id (`pi-bg-wait bg1 600`, `--timeout 600`) are the wait's own timeout (2026-11-18). After a reload or restart the next run starts with a list of the background commands and monitors that ended with it (`lost.ts`, 2026-12-27; test `node wip/bg-bash/test-lost.ts`).
- `cache-ttl`: 1 h prompt cache in a main session with a user; a headless run (`pi -p`) keeps pi's 5 minutes and its warmer (2026-12-26; `PI_CACHE_TTL_MAIN` overrides both). Its wake-up system-prompt pin is inactive on pi 1.2.0 (fixed there). Since 2026-10-16 it folds mid-conversation system messages into one head, so a pi-lens `context` injection after a tool change no longer flips the prompt (`PI_SYSTEM_FOLD=0` off; skipped on `claude-*-5-6` since 2026-12-22 because 5.6 rejects mid-conversation head edits with HTTP 400 prefix-binding errors; test `node wip/cache-ttl/test.mjs`). Since 2026-11-11 it answers `cache_warming_decision` with stop in the main session: pi's warmer assumes a 5 min TTL and re-sent the context every 270 s under long tool calls (575 refreshes in 14 days, $21.29, all onto live 1 h entries). The loop's cycles are the exception since 2026-11-22: the runner sets `PI_CACHE_TTL_MAIN=5m` for them, a 5-minute cache ($5 per M written, not $8) that pi's warmer keeps alive through their waits.
- `compact-at`: compact at 40 % of the window (main session, interactive and RPC only; after failed retries it uses the last response's real size, 2026-11-11; test `node wip/compact-at/test-size.mjs`). Nothing compacts around an expired prompt cache since 2026-11-21. `hide-tools`: hides `pi_lens_activate_tools`.
- `ext-fresh` (2026-11-06): on a code change under `extensions/` or `local-packages/`, the next pi-web session loads the new code (test `node wip/ext-fresh/test.mjs off`).
- `lens-replay` (2026-11-13): records pi-lens's retained findings as session entries and puts them back when a session continues in a new process (`pi --session`, `-c`, the loop's fix round), so its prompt cache still hits; since 2026-11-14 also a finding that follows a text message (a bg-bash result), not only a tool result; `PI_LENS_REPLAY=0` off; test `node wip/lens-replay/test.mjs`, audit `wip/lens-replay/replay-audit.py`.
- `arg-fixes`: a `read` of a folder or a missing file ends with the names in that folder (2026-12-27); a bash call that names a file an earlier call of the same message writes waits for that call (2026-12-26; pi starts all calls of a message together); drops `"null"` placeholders in `subagent` and `lens_diagnostics` free-text args (`severity` too since 2026-11-09: pi-lens 4.4.9 rejects it); decodes `\uXXXX` escapes in `edit` text; blocks `edit`/`write` text with a stray control character, a tab the file lacks, or a placeholder `newText` (`x`, `unused`); repairs a CR before `uXXXX`; maps a missing `read`/`grep`/`find`/`ls` path to the one existing path without a `src` segment, noted in the result. A `grep` alternative rg cannot parse is searched as literal text, noted; `~/.pi/agent/bin/rg` wraps `rg.real`, adding `--engine=auto` for look-around (`wip/arg-fixes/rg-wrapper.sh`). A `bash` `pgrep -f`/`pkill -f` pattern that matches its own command gets one letter bracketed (`[f]oo`), noted.
- `auto-continue`: on in interactive pi; an offer ending gets "go with your pick" (≤ 3 per task, read-only after a question capped at 1 since 2026-12-16); `/auto off`, `PI_AUTO_CONTINUE=manual|0`.
- `tool-groups`: collapsed tool rows, thinking display omitted; marks `edit`/`write`/`read` sequential, so a message with one runs its calls in order.
- `tool-trim`: short tool descriptions, unused optional params hidden, "Available tools:" list and pi-lens skills dropped in Anthropic, Codex, chat, (since 2026-10-15) OpenAI Responses and (since 2026-12-18) Google interactions requests (`system_instruction`; the default Gemini chat got the untrimmed system text 12-16..12-18); since 2026-12-21 also pi 1.10's `openai/*` shape, where the tools are `input` items of type `additional_tools` (Astra sessions went out untrimmed 12-12..12-21); `PI_TOOL_TRIM=0` off; test `node wip/tool-trim/test.mjs`. pi 1.5 renders the list as a `<tools>` section, which went out untrimmed from 11-09 to 11-11 (about 270 tokens a request); dropped again.
- `pi-permission-system/config.json`: allow by default, `yoloMode: true`, deny dotenv files, `~/.ssh`, the pi and Codex credential files, `rm -rf` outside `/tmp`.

Other config: `~/.pi/agent/APPEND_SYSTEM.md` (ADHD style, lean since 2026-09-24; dev copy `wip/token-audit/APPEND_SYSTEM.lean.md`), `~/.pi/agent/agents/*.md` (`general-purpose`/`Plan` off via `enabled: false`), `~/.agents/skills/` (diagnose, grill-me, desloppify, find-gaps; the rest in `~/.agents/skills.disabled/`),
`~/.pi-lens/config.json` (trimmed tools, hidden widget; `contextInjection.retain` since 2026-11-10, so a finding no longer breaks the prompt cache; the loop's sessions get no injected notes at all since 2026-11-25, `session_env` in `run.sh`), `.pi-lens.json` in `~/pi-lab` and `~/Documents/personal/projects` (style-only rules off, `backup-*` ignored; copy `wip/token-audit/pi-lens.shared.json`), `~/.config/rpiv-todo/config.json`, `~/.pi/agent/web-search.json` (`source_check`, `get_search_content` off; `webSearch.allowedProviders: [openai, exa]`), prompt template `~/.pi/agent/prompts/deeper.md` (`/deeper <task>`, 2026-10-16). `~/.pi/agent/models.json` sets `openai/gpt-6.3-astra` to 1,050,000 tokens and adds `anthropic/claude-opus-5-6` ($4/$20) and `anthropic/claude-sonnet-5-6` ($2/$10) with `forceAdaptiveThinking: true` (2026-12-21, until `pi.dev`'s catalog publishes them). Its `settings.json` compaction override reserves 800,000, so native compaction starts above 250,000.

Public repo: `~/pi-lab` is `github.com/SlanyCukr/pi-lab` (since 2026-10-05; no loop, no session data). Portable copy `pi-kit/`: `export.sh` snapshots this setup, `install.sh --sub copilot|codex|openai` installs it, `server/` installs a headless host, `box/` has a Docker image and a credential-free test. See its README and "Decisions: portable kit".

Browser UI: `@agegr/pi-web` 0.22.2 (pins pi 1.10.0, the same version as the CLI; installed 2026-12-12 by `wip/pi-update-1.10/switch-web.sh`, which puts 0.18.0 back when the new version does not answer: its result is in `wip/pi-update-1.10/web-verify.log`), user service `~/.config/systemd/user/pi-web.service` on `127.0.0.1:30141`,
public through a Cloudflare tunnel since 2026-10-04 (URL in `AGENTS.override.md`, not in git); password in `~/.config/pi-web/env`. See "Decisions: pi-web".
find-gaps loop and board: user units on the Pi; host details in `AGENTS.override.md`. V2 (`wip/find-gaps/V2.md`): finder, implementer, fresh reviewer. Since 2026-12-13 the loop service overrides the defaults above: Astra for discovery and Explore; Claude Opus 5.6 (2026-12-21; Opus 5.5 before) for implementation and repairs. Since 2026-12-18 `FG_REVIEW_MODEL=cross` pairs reviewers cross-model (Astra reviews Opus batches, Opus 5.6 reviews Astra batches), and loop sessions have three read-only locked-model subagents (`Explore` on Astra, `sweep` on Opus 5.6 for class-wide sibling checks before review, `critic` on Astra since 2026-12-22 for cross-vendor critique and journey judging; global `worker`/`reviewer` stay off) plus thin per-model prompt overlays (`model/{astra,opus,fable}.md`) appended to top-level roles and subagents. Each review starts in a separate session. Without Claude OAuth or room under its configured pace, Astra takes the affected role or subagent. No GLM or advisor. The settings persist across starts. The bounded trial ended on 2026-12-13; the owner started the loop again on 2026-12-16 09:42 (720 h limit). The deadline limits new cycles, not work already in progress. Boot resumes only interrupted default runs. The loop service gets up to two CPU equivalents and a soft 5 GiB RAM limit. Within that budget a read-only finder can prepare leads while the implementer finishes one reader task. Review follows the batch immediately. Routine backend checks use the revision's `make typecheck`; full checks and older app-only ty revisions also run strict Pyright. See `wip/find-gaps/V2.md`.

Lab tool: `pi -e ~/pi-lab/update-lab/wire-probe.ts` with `WIRE_PROBE_OUT=/tmp/wire.jsonl` logs each Anthropic request body (no headers); diff two runs for prompt-cache changes.

Removed since the original install: `@vanillagreen/pi-claude-bridge`, `@tintinweb/pi-subagents`, `pi-workspace-history`, `@plannotator/pi-extension`, the hand-rolled `plan-billing` extension (archive deleted), `gsd-pi`, `lsp-exit` (2026-11-09: pi-lens 4.4.9 fixed the exit hang upstream; dev copy `wip/lsp-exit/`).

## Open items

Reviewed 2026-09-23.

1. Model selection settled 11-12 (Fable: main session and harness review; loop cycle, discovery, review, skeptic: Opus 5.5; Explore: Opus 5.5 medium, kept 11-28 after its trial; builder: Sonnet 5.5 until it was removed 11-21; advisor: Opus 5.5). Evidence: same two audit briefs, skeptic verdicts by origin: Opus 10 kept of 14 (9 at 13.5+) for $34, Fable 9 of 15 (6 at 13.5+) for $42, no drop for a false fact in either; loop c501-c512 on Opus in direct mode: 125 commits pushed, $2.46 a commit (Fable trial $5.08), 19 green deploys, 2 red pushes (CI step missing from prereview, fixed by the 11-12 review). Confirmed 11-13 by three tests (details in DESIGN.md): the orchestration trial c514-c523 (Fable cycle that finds, plans and checks, Opus builder that edits; roles held: 1 code edit by the cycle, 114 by builders) pushed 61 commits in 22.7 h for $374 ($6.14 a commit, $181 of it Fable) against 123 commits in 23.0 h for $307 on Opus alone; reviews 1 of 11 failed against 2 of 12, skeptic kept 12 of 17 against 27 of 48: half the output at twice the cost a finding, no clear quality gain, so the loop stays on Opus. Judge replay: Fable as skeptic agrees with Opus (37 of 41); as reviewer it caught left-out places Opus passed, at 2.5 x the cost, which the places list (11-13, on Opus) now covers. `metrics.py <from> <to>` in `wip/find-gaps/orch-trial/` compares any two windows. Two watch items: first reviews failed 3 of 19 (15 %; Opus baseline 3 %, Fable trial 1 of 35), and Opus discovery with the J1 briefs has one pass only (c505: 5 candidates, 2 kept, 1 at 13.5+, $11.59; Fable 1.8 kept a pass). Judge again after three passes; back to `FG_DISCOVER_MODEL=anthropic/claude-fable-5-2` only if they fall clearly short.
2. Note, not a to-do: the `reviewer` agent is deliberately not isolated, so the permission policy applies to its bash tool. Explorers are isolated and have no bash.
3. pi-web's pi caches extension modules per cwd for its whole process; `ext-fresh` clears that on a code change. A pi-web upgrade that renames `clearExtensionCache` makes it inert: check that an edit to an extension takes effect in a running pi-web session.

Closed: usage check, backup (09-23); pi-packages#962 (upstream 33.1.0); exit hang (`lsp-exit`, 0 hangs in 16 cycles, 10-29; upstream in pi-lens 4.4.9); rpiv-mono#236 (upstream in advisor 2.15.0, 11-09).

## How to work here (gotchas)

- Parallel headless pi sessions (2026-12-02, 9 workers on media_monitoring): (1) never as children of the main session: they share pi-web's cgroup, which hit 8.7 GB and was OOM-killed with every worker in it; run each as `systemd-run --user --collect --unit lab-<name> -p MemoryMax=2500M -p OOMPolicy=continue`; (2) start them with `--no-extensions -e <auth> -e <permission-system> -e <subagents> -e <advisor> -e <bg-bash>`, npm packages by their installed path (`~/.pi/agent/npm/node_modules/@gotgenes/<name>`): `-e npm:<name>` fetches the newest release at each start (2026-12-24: 224 refused commands in 79 sessions on the new machine). No other extensions: pi-lens runs a TypeScript server, ast-grep and vitest after each edit in every session (load 48 on 4 cores); (3) start the scratch Postgres from its own unit (`systemd-run --user --unit scratch-pg -p RemainAfterExit=yes …/tools/scratch-pg.sh`): podman's conmon stays in the starter's cgroup, so the container stops when the unit that started it ends; (4) helper symlinks in a worktree (`.find-gaps`, `backend/.venv`) are not matched by folder ignore rules: `.git/info/exclude` lists `/.find-gaps` and `/backend/.venv`. Scripts: `~/lab/{worker,resume,gate,integrate,review}.sh`. Background tool commands end at 60 min whatever the timeout. (5) Put all workers in one user slice with `MemoryHigh=9G MemoryMax=10500M CPUWeight=25 CPUQuota=200%` (`~/.config/systemd/user/lab.slice`, `--slice=lab.slice`): without the CPU quota, 9 workers plus CI held the load at 35–48 and the media site and pi-web stalled for 20 s; with it the load fell to 14 within 2 min. (6) Never edit a shell script while a unit runs it: bash reads it as it goes, and the running copy then executes fragments of the new text.

- Docker on the host (2026-10-06): buildkit v0.31.1 crashed dockerd mid-build (moby/buildkit#6915), containers down 1.5 h; fixed by Docker 29.8.2 and `"live-restore": true`. The loop's unit is transient: `find-gaps-boot.service` restarts it after a reboot unless runner.log ends with "run end".
- The ISP caps concurrent connections per line (2026-10-05): over it, new connections get "no route to host" (ICMP admin-prohibited). Headroom ~300–640. Bursty GitHub or scraping failures: check this first.
- Reviewed name lists apply themselves (the owner's "yes auto": merge map 2026-10-26, identity catalog 2026-10-29): after a deploy that changes one, the worker runs `canonical-merge` or `entity-identities --apply` once per version; a standing OK for these two only, other prod writes still wait for him.
- Long prod jobs: one at a time, with find-gaps pushes held (`.find-gaps/hold-push`): every deploy runs `compose down`, which stops the db and kills any job, one-off container or not (2026-10-22: G460's apply died 53 min in). Three backfills at once OOM-killed the 512 MiB worker; three parallel fetchers failed ~35% of connections (2026-10-05).

### Running pi
- `pi -p` from a script or background shell needs `< /dev/null`, or it blocks forever.
- Test runs: `--no-session`, or trash the test session folders; else they show in `pi -r` and pi-web.
- `pi -ne` drops all packages, the Anthropic auth one included; Anthropic then answers `400 Third-party apps now draw from your extra usage, not your plan limits`. No `-ne` for Anthropic runs.
- Each monitor event, loop tick or wake-up is a full turn re-reading the context: run long watches in a small session. A `persistent` monitor starts a run at most every 5 min since 2026-12-25 (`PI_BG_BASH_MONITOR_GAP_SECONDS`); a watch that needs each line at once is a monitor with a `timeout`.
- `pi update --models` refreshes the model catalog (it added `gpt-6-luna`/`gpt-6-sol`).
- No SDK scripts that call `bindExtensions` again against Anthropic: two such requests got a ToS "reverse engineering" block. The CLI path is fine.

### Testing extensions
- Never develop inside `~/.pi/agent/extensions/` (children of live sessions load it at once); use `~/pi-lab/wip/<name>/`.
- Test a dev copy with a separate agent dir: `PI_CODING_AGENT_DIR=/tmp/mt/agent` with symlinks to the live `~/.pi/agent` and the one extension swapped. A project `.pi/settings.json` path exclusion does not reach user-level extensions.
- Two extensions registering `bash` make pi refuse to start ("Tool bash conflicts"). bg-bash owns `bash`: swap it, never add a second.
- Children do not load `-e` CLI extensions, only persisted ones.
- A bare `<active_agent>` substring check marks every session as a child (`APPEND_SYSTEM.md` contains it). Check `<active_agent name=` plus the `ask_parent`/`notify_parent` tools.
- Cache-sensitive changes: log `payload` in `before_provider_request` (`update-lab/wire-probe.ts`), diff, remove the probe.
- pi-subagents falls back silently when an agent's `model` has no login (fuzzy match, then the parent's model): a lapsed Codex login makes Explore run on Opus. Only the kit has a `model-check` warning.
- Run prompt A/B tests from a scratch copy, not `~/pi-lab`: a test session edited the live `REPORT.md` (2026-09-23).
- `SYSTEM.md` replaces only pi's opening line and the pi-docs block; tool list and Guidelines stay. A neutral opening passed a real Opus 5.5 turn (200, 2026-09-23).
- Sub-agent transcripts: `~/.pi/agent/sessions/<dir>/<parent-session>/tasks/*.jsonl`.
- Do not edit a bash script while it runs: bash reads scripts incrementally.

### npm and packages
- Global installs use the system node: `PATH=/usr/bin:/bin npm i -g …`, never fnm's.
- Local packages: `npm install --omit=dev --omit=peer`; without `--omit=peer` npm pulls a 520 MB second copy of pi.
- npm 11 skips install scripts not listed in `allowScripts` in `~/.pi/agent/npm/package.json`. After an update, `npm approve-scripts --allow-scripts-pending` in `~/.pi/agent/npm` should list none.
- `pi update` does not touch `~/.pi/agent/local-packages/`.

### Permission policy
- No literal `*` in the matcher; the last matching rule wins. `rm` rules: deny `rm -rf /*`, allow `rm -rf /tmp/*`, deny `rm -rf /tmp/* /*` and `rm -rf /tmp/* ~*`, deny `rm -rf ~*`.
- `rm -rf /tmp/a /tmp/b` is denied too: split it. `/tmp/../x` is not caught.
- Bash deny rules can be bypassed by quoting (`r""m`) or double spaces; path rules are the stronger guard.
- A tool that spawns its own shell (not `bash`) bypasses the bash rules: reject such packages.
- `yoloMode: true` auto-approves "ask" rules (sudo, force push, `reset --hard`, `git clean`, `timeout`/`env` wrappers); explicit denies hold.
- The `*.env` path rule also blocks `git ls-files --error-unmatch .env`.

### pi-web and secrets
- Restart pi-web from a pi-web session only detached: `systemd-run --user --on-active=30 systemctl --user restart pi-web` (a direct restart kills the session).
- Update: `PATH=/usr/bin:/bin npm i -g @agegr/pi-web@latest && systemctl --user restart pi-web`.
- systemd never reads `~/.zshenv`: pi-web env goes in the unit file or `~/.config/pi-web/env`.
- pi-web evicts a session after 10 min idle (`PI_WEB_IDLE_TIMEOUT_MS`); extensions hold it via the `Symbol.for("@agegr/pi-web/session-liveness/v1")` registry (bg-bash does). A watch-held session keeps old extension code: `/reload` it.
- Never read or print `~/.pi/agent/auth.json`, `~/.config/pi-web/env`, `~/.codex/auth.json`. Pass the pi-web password to curl from inside `bash -c`.

### Config and context files
- Editing `settings.json` while pi runs is safe: pi re-reads it under a lock and merges only its own changes.
- pi loads `~/.pi/agent/AGENTS.md` (or `CLAUDE.md`), then one file per directory from cwd up to `/`, never below cwd. Never put an `AGENTS.md` in `~` or `~/.pi/agent/`.
- `/tmp/pi-bg-bash-*` log folders (one per process) outlive pi; `/tmp` is tmpfs, so a reboot clears them.

### pi-lens
- "Clean" means something only in a project that type-checks on its own (real `tsconfig.json`, `node_modules`).
- The first LSP run per project under-reports (`lsp cold`): run `lens_diagnostics mode=full` before claiming clean.
- In projects under `/tmp`, pi-lens writes a `.pi-lens-probe-home/` folder.
- `pi_lens_activate_tools` cannot be disabled in config (PILENS_CFG_0009); `hide-tools` hides it.
- Changing active tools mid-session is one full cache miss, even on Opus 5.5: `pi-permission-system` returns a full `systemPrompt` from `before_agent_start` (2026-09-24). Hiding a tool from session start is free.
- `rules.<id>.disable` and `ignore` work only in a project `.pi-lens.json` (found walking up, not reaching `~`; tested 2026-09-24). Files created by bash (`cp`, `mv`, redirects) count as new, so all their findings show.

## Decisions and why

- **Find-gaps trial** (2026-12-12): a short session is not evidence that the queue is empty. Refill once, then take verified work. The old two-hour timer deferred an 82-minute batch, so review each finished journey immediately. Parallel discovery supplies leads only. Full-scope ty took 6–18 s here. Remove the special Pyright cache; keep independent strict checks in CI. Measure independently verified outcomes on main separately from deploys, handoffs and journey scores. Recheck the deadline before starting a cycle because a pending review may have crossed it. A service-specific drop-in keeps Astra on board and boot starts without changing other projects. On 12-13 the owner asked for more Opus. Give it implementation as well as independent review without adding a worker. Repairs resume the author; a fresh session reviews. Choose before seeing the verdict and keep the model for re-reviews within that gate. Count quota failures separately from completed cycles. Count every leading ID in grouped digests and report dropped batches: successful delivery times omit failed attempts.

### Models and roles

- **Fable only where it is needed** (2026-11-11, the user): main session and harness review. In the loop every role is Opus 5.5 (cycle, discovery, review, skeptic) or Sonnet 5.5 (Explore). Why: J1 traced the trial's 41 candidates: lenses on Sonnet found as much under either main; what differed was the brief (Fable: one end-to-end question per lens, known findings by id, a sizing query), and that brief is now in SKILL.md. GLM: only `explore-glm` inside loop sessions as the fallback when Explore hits a limit. OpenAI: no model; `openai` is still an allowed web-search provider.
- **Fable 5.2 is the scarce allowance** (2026-11-11): a 20-cycle loop run on Fable used it up in 26 h (about $513 list in the week; Opus still answered). It found 32 kept findings where Opus had found none and no review failed, at $31 per cycle against $7. So Fable is the user's main driver, the loop's discovery model and the harness review's model (the user, 11-11: $16 a run against $3.50 on Opus, about a fifth of the allowance a week); fix cycles and reviews stay on Opus, and no unattended job follows pi's default model.
- **Main: Opus 5.5, high** (2026-09-22, replaced Fable 5.1): all effort levels passed the A/B, high won nothing measured ($0.23 vs $0.21 medium per task); the user chose it.
- **Explore: GPT-5.6 Luna, low** (2026-09-17, rechecked 09-22): 18–22 s, 15/15 hard test. GPT-6 Sol: 15/15 at half the tokens but scarce Codex allowance; Opus 5.5: 22/22 but Anthropic usage.
- **Exploration goes to `Explore`** (2026-09-22): Opus delegated 0 of 22 runs before the rule, 2/2 after; quick greps stay local. Replaced 2026-11-21 by "When to delegate is in the `subagent` tool description" below.
- **explore-glm: GLM-5.3**, only when Codex is rate-limited. GLM-5.3-Flash invented line numbers (2 of 4); GPT-5.6 Terra: Luna's accuracy, more quota.
- **Reviewer: GPT-6 Astra, high** (2026-09-17): 4 of 5 real reviews found a real defect; $1–3, 2.5–5 min. GPT-6.1 Sol since 2026-10-17 (the user's pick).
- **No builder sub-agent** (2026-11-21, the user: "remove the builder"): `agents/builder.md` deleted; the main session and the loop's cycles write all code themselves, and sub-agents are `Explore` and `reviewer`. Why: a hand-off loses detail (c456 on 11-02 lost 2 of 5 named labels), and it was hardly used (4 of the loop's sessions on 11-20, 9 calls in 30 days of interactive sessions). History: Opus 5.5 medium from 09-22, Sonnet 5.5 from 10-21 (0 of 13 first reviews failed vs Opus's 9 in 50; `wip/model-ab/RESULTS.md`). Loop side and the step-mode gap: `wip/find-gaps/DESIGN.md`. Rollback: `git show 554b6c1:pi-kit/home/.pi/agent/agents/builder.md`.
- **`Explore` at thinking high** (2026-11-21, the user: "Don't you think sonnet-5.5 on effort low might miss some stuff?"): Sonnet low is the weakest setting in use (58.8 on the agensse benchmark panel at 15x cost; medium 61.7 at 16x, high 66.4 at 23x, xhigh 70.4 at 45x; Opus medium 70.1 at 42x), and Anthropic's model guide puts exploration sub-agents at the model's default effort, high for Sonnet. No local measurement yet: the 15-task explorer test is at 15/15 on low. Watch: explorer cost a discovery pass ($3.25 on low) and kept findings a pass. Rollback: `thinking: low` in `agents/Explore.md`.
- **`Explore` on Opus 5.5 medium, one-week trial** (2026-11-21 to 11-28, the user asked for a week on Opus). Medium is Opus 5.5's default and scores like Sonnet xhigh on the panel (70.1 against 70.4). Judge on 11-28: explorer cost per discovery pass ($3.25 on Sonnet low), candidates the skeptic keeps per pass (14 of 21 on 11-20), $ per kept finding ($10.41). Rollback: `model: anthropic/claude-sonnet-5-5`, `thinking: high` in `agents/Explore.md`.
- **Anthropic's prompting guidance, compiled** (2026-11-21, `wip/prompt-guidance/GUIDANCE.md`, audit in `AUDIT.md`): 13 rules for all current models plus notes per model (Fable 5.2, Opus 5.5, Sonnet 5.5, GLM-5.3). Read it before editing a prompt or a tool description.
- **When to delegate is in the `subagent` tool description** (2026-11-21, `tool-trim`), not in the append: the Fable 5.2 guide puts the cost, when it pays and how to brief there and calls a standing "delegate X" line the first thing to review. Measured on one pipeline-tracing question, 2 runs a side: with the old line Fable started 3 and 4 Opus explorers (200 s, about $3-4 with the explorers estimated); without it 0, 20 shell calls, 91-110 s, $1.4-1.6, at 20-40k more tokens of main context. Also from the audit: "Plain language" describes the reader instead of word limits (the guide names "one instruction per sentence, in 20 words or fewer" as what makes Fable choppy); the advisor description no longer says "stronger" (false under Fable). Rollback: both files from commit `2fa4f76`.
- **Each tool's when-to-use text is in its description, once; the append says each thing once** (2026-11-21, second pass of the same audit, the user: "Why don't we actually make the edits"). Out of the system prompt: the append's "Tool use" section, bg-bash's two guideline lines, pi's write line, the read-before-edit line, the advisor's when-to-call rules (`<rules>` 1,790 → 243 chars; append 8,209 → 7,181). Into the `bash`, `edit`, `write` and `advisor` descriptions (`tool-trim`). `Explore.md` and `reviewer.md` open with who reads the report and give reasons instead of bare "never"s. Checked for regressions, none: 8 behaviour runs (edit not sed, no edit on a question, tests run, background wait), explorer test 16/16 both ways, review replay same verdicts and defect. No gain shown either: the old prompts passed the same checks. Gotcha: `advisor.json` with an empty `promptGuidelines` falls back to the package's seven lines, so one line stays. Rollback: the six files from commit `2a08e8c` (list in `wip/prompt-guidance/AUDIT.md`).
- **Codex allowance** (2026-09-22, Pro 5x per 5 h, estimates): Luna 1,250–10,000, Sol 70–700, Astra 25–225.

### Anthropic auth and billing
- **400s** (2026-09-18): pi's "Pi documentation" block made Anthropic treat requests as third-party; org overage is off, so they are refused, not billed.
- **`@gotgenes/pi-anthropic-auth`, not own `plan-billing`** (2026-09-18): it shapes every request, compaction included.
- **Auth 2.0.10 → 3.2.2, pin removed** (2026-09-23): 2.x supports only pi ≤0.85 and broke pi 0.87's prompt. A pin disables 3.x's automatic version raise and retry.
- **The loop paces itself to the weekly limit; off since 2026-11-28** ("let's ignore weekly limits for now": `FG_CLAUDE_CAP=0` in the loop's env.sh, delete the line to pace again) (2026-11-25, the user: "preserve more usage of the claude code sub"): on 11-25 at 34 % of the week 55 % was used (the loop ~85 % of it; limit stops 11-16, 11-18, 11-24). `claude_pace` in `run.sh` starts a cycle only while use ≤ 0.8 × part of the week gone + 0.1 (never above 0.8), so at least 20 % stays for the user; a red main is fixed regardless. `FG_CLAUDE_CAP` / `FG_CLAUDE_BURST` in the loop's env.sh, `FG_CLAUDE_CAP=0` off. The headers name the binding limit (`representative-claim: seven_day`); no 5-hour figure is sent while the week binds. Correction 11-26: "the loop ~85 %" was this host's share only. From 11-25 10:45 to 11-26 05:36 the week rose 17 points while this host used $21 (at most 1.8 points), so use on other machines pauses the loop too; the log line is renewed when the use changes (`pace_note`) and the board's headline shows it.
- **A 200 does not prove billing** (2026-09-22): Claude Code billing framing; the usage page looked fine 09-23. `warnings.anthropicExtraUsage: false` (09-18): printed every session.

### Prompt cache and context size
- **1 h cache TTL, main session** (`cache-ttl`, 2026-09-20): $75.50 of one session's $79.82 re-billing came from 5–23 min pauses; 1 h writes cost 2x base vs 1.25x.
- **`PI_CACHE_RETENTION` unset** (2026-09-20): it would move sub-agents to 1 h; bg-bash's 240 s hand-off keeps their 5 min cache warm.
- **Advisor session-id patch** (2026-09-17): repeat calls 0 → ~21k cached tokens, 0.21 → 0.025 USD.
- **No per-turn prompt rewrites**: payload byte-identical between turns (verified for `tool-groups`, `arg-fixes`, #962 patch). Built-in `cacheWarming` fired twice ever (09-23).
- **Astra 6.3 only** (2026-12-12): 250k leaves 22k below the 272k long-context price tier. Pi 1.10's native check runs before `compact-at` reaches 420k. The portable kit omits both the window and its paired reserve.
- **`compact-at` at 40 %** (2026-09-20): pi 0.85.1 ignored `compaction.modelOverrides`; one `reserveTokens` cannot fit 1M and 272k windows. Inert in children and print mode. **Idle compaction removed 2026-11-21** (the user: "completely delete the autocompact feature"): from 11-05 a session idle 65+ min at 150k+ tokens was compacted on return, from 11-14 also before a bg-bash wake-up and by a timer at the idle limit. The timer never ran for a session started outside pi-web (the harness review's `pi -p`), so on 11-21 the user's message waited for a 336k-token summary; and the case is rare. Cost of not having it: a cold return re-writes the whole context once (about $3 at 370k tokens; $87.53 in 30 days before 11-05); `/compact` before leaving avoids it. Also gone: the `bg-bash:before-wake` gate, `test-idle.mjs`, `PI_COMPACT_IDLE_*`. Old code: git history before 2026-11-21.
- **`compaction.reserveTokens` 65536** (2026-09-29): summaries may use 0.8 × reserve (13,107 at the default, thinking included); they reached 11.5–12.5K and failed with "hit the token cap". A test used 15.8K.
- **Auto-retry 8 tries, 3 s base** (2026-09-20): defaults covered 14 s; one session lost 2.4 h. `retry.provider.maxRetries` stays 0 (can swallow usage-limit errors).
- **Tool-call compression not built** (2026-09-20): summaries cost ~$8/session; `billion-context-pi` cancels all compaction. Worth building: model-free clearing of old results when the cache is cold.

### Permission system
- **`yoloMode` on** (2026-09-20): the first `timeout`/`env` "ask" per session blocked 51–237 s on an unseen dialog.
- **#962 patch** (2026-09-22): on pi ≥0.86 the tool list went twice and children saw the parent's tools; prompt 31,019 → 25,400 chars. Upstream since 33.1.0; local fork dropped 2026-10-15.
- **`rm` rules rewritten** (2026-09-23): `rm -rf /*` matched every absolute path, `/tmp/…` included.
- **Pattern kills denied** (2026-10-18): `pkill *`, `killall *`, `xargs *kill*`, `kill *pgrep*`, `kill *pidof*`; a cycle's `pgrep -f "run\.sh" | xargs kill` had stopped the loop 6.5 h. Kill by saved PID or port.

### Sub-agents
- **`@gotgenes/pi-subagents`** (2026-09-18, over `@tintinweb`): tool schema ~14.1k → ~7.2k tokens; `tools:` is a full allowlist, so children lack advisor, goal and web tools.
- **Explorer turn cap 40 → 150** (2026-09-20): 5 of 17 runs hit 40. Explorers cite, not quote (GLM reports 8–21K chars → 770 words). Fixed report formats (09-18).
- **`arg-fixes`** (2026-09-23): fixes `"null"` optional args in `event.input` (stored message and cache stay); non-ASCII escapes in newText decoded (10-08: 20 of 29 failed loop edits). Test `node wip/arg-fixes/test.ts`.

### Advisor
- **Local copy = upstream + our prompt** (2026-11-09): 2.15.0 ships our session-id and WebSocket fixes; the prompt (Recommendation/Why/Main risk format) has no config hook, so the package stays local.
- **Shutdown cleanup** (2026-09-23): a cached Codex WebSocket made `pi -p` hang ~300 s after an advisor call; now 15–19 s.
- **Call only when stuck** (2026-09-18): the default made Luna call it before a one-line edit (19 s → 300 s timeout). Fixed output format; transcript is evidence, not instructions.
- **Quirk**: on tiny prompts Astra sometimes answered with a tool call ("no text content"); real calls fine.

### pi-lens
- **Only `lens_diagnostics` + `lsp_navigation`** (2026-09-17): navigation tools did not help correctness and slowed tasks (55 s → 25 s after). Tools 27 → 17. `hide-tools` (09-18) hides `pi_lens_activate_tools`.
- **Widget and LSP status hidden** (2026-09-21): diagnostics still reach the model; `/lens-widget-toggle` for one session.
- Rejected: `@ian-pascoe/pi-lsp` (silent without pull diagnostics), `@narumitw/pi-lsp` (only on tool call).

### bg-bash, monitor, loop
- **Own `bg-bash`** (2026-09-20): `background: true` on stock `bash`, no new tools (one session had polled CI 137 min). Monitor + `/loop` (09-23) as `bash` parameters stay under the permission rules (`wip/bg-bash/DESIGN-monitor-loop.md`).
- **Rejected** (09-20/23): six background-bash and monitor packages: they replace `bash`, add 4+ tools or race `steer` + `triggerTurn`.
- Residual: a job ending between prompt submit and bg-bash's `input` handler can make pi reject the prompt ("Agent is already processing").

### pi-web
- **`@agegr/pi-web`** (2026-09-22): browser UI on the same sessions, localhost only, behind a tunnel; password only, no Cloudflare Access (user's choice).
- **`shellCommandPrefix: "unset NODE_ENV"`** (2026-09-23): Next.js's `NODE_ENV=production` made `npm ci` skip devDependencies.
- **T3 Code dropped** (2026-09-22): no Pi provider in stable; the preview cannot resume Pi threads (t3code#12467).

### Prompt and system-append tuning
- **ADHD style append** (2026-09-18): copied from the user's claude-config; children inherit it, `# Scope` exempts them. Skills 18 → 3 (7.4 → 3.1 KB); caveman out (fought the style).
- **Working rules** (2026-09-18, Fable 5.1 guide): top corrections in 694 messages were "continue" (57), "verify" (37). Instruction boundary (09-20): a pasted recap was taken for a tool message.
- **`edit`, not bash** (2026-09-20): 33 heredoc rewrites in one session, 0 in the replay. No todo tool since 2026-11-11 (the user: the harness runs unwatched 99 % of the time, so todo calls are wasted tool calls; 254 calls in 14 days, 48 turns that called nothing else): `rpiv-todo` and `~/.config/rpiv-todo/config.json` (only its `guidance` texts) removed, the append's state line no longer names it; back with `npm i @juicesharp/rpiv-todo` in `~/.pi/agent/npm` plus the `npm:@juicesharp/rpiv-todo` line in `settings.json`.
- **Opus 5.5 edits** (2026-09-22): delegation, scope rule, corrections only when they matter; no thinking or verification instructions (Opus over-verifies).
- **Output length** (2026-09-23): "Response style" plus a final-message shape (outcome, detail, `Open:` ≤ 3 lines, next action; ~8 lines). `style-reminder` tried, removed (`wip/style-reminder/`).
- **Tool definitions** (2026-09-23): 29.5K → 13.1K chars (`web_search` allowlist, built-in agents off, `tool-trim`); 4 tool-heavy A/B tasks pass.
- **Token efficiency** (2026-09-23, `wip/token-audit/`): baseline week $544, 47 % cache writes. Lean append (09-24, 19.0K → 7.7K chars): A/B 35/35, −26 % per task, tool errors 0.40 → 0.17.
- **`auto-continue`** (2026-09-26): 40 of 212 user messages were "continue" nudges. Replay eval 09-30 (`wip/pi-eval/RESULTS.md`, 36 points): append rewrites gained nothing; auto-continue 68→85% train, 71→79% test, 0 worse.
- **`find-gaps` skill** (2026-09-26/28, `wip/find-gaps/DESIGN.md`): multi-day autonomous run in a `<repo>.find-gaps` worktree. Board: own server, pi-web's cookie. **v2 since 2026-11-28** (the user: "drastically more simple and less restrictive with less ceremony. One part finds…, other part does it, third part reviews"; "I want to really do heavy work inside each cycle"): finder (only under 3 open rows, never at 10+), implementer (plans a full 3 h session, checks the plan with the advisor), one fresh review per session (fail → fix round in the same session, 3 fails → range dropped to `refs/find-gaps/dropped-*`, rows reopened). Why: v1 spent ~21 of 45 h waiting on reviews and ran ~1 step per cycle. Runner 2,420 → 816 lines, `SKILL.md` 28 KB → 4 small prompts; stub test `test2.sh` (37 checks); two reviewer passes before the switch. Rollback: `git -C wip/find-gaps checkout 21a1cd0`.
- **`pi-goal` removed** (2026-09-23; picked 09-18 over `@recynie/pi-goal`, `pi-supervisor`): self-graded completion; tools never called in 169 sessions.

### UI
- **`tool-groups`** (2026-09-21): consecutive tool calls draw as one line, ctrl+o expands; payload byte-identical; `PI_TOOL_GROUPS=off`.
- **Thinking display omitted** (2026-09-21): still billed; advisor and compaction lose thinking summaries. `PI_THINKING_DISPLAY=summarized` restores it.

### Portable kit
- **`pi-kit` with Copilot sub-agents** (2026-09-23): same `gpt-5.6-luna`/`gpt-6-astra`, so the swap is placeholders; a real turn needs a GitHub login; Astra needs Copilot Pro+.
- **pi-lab public** (2026-10-05): the only off-machine copy. Gitignored: the loop, evals, `*.jsonl`, `AGENTS.override.md` (host details). `gitleaks` before every commit.
- **Left out of the kit**: pi-web, `models.json` (local Gemma), `code-intel.json` (semvex), skills `.venv` (667 MB), project `.env` allows.

### Evaluated and rejected
- **OmO Native** (`omo-ai` 5.0.0 on senpi, 2026-09-26): 3× our prompt, telemetry, 5-min cache. Worth borrowing: `tool_search`, per-category routing.
- **NVlabs SoL-Pi** (2026-09-23): nothing fired in 6 runs, best case 2.6 % saving; `then_run` runs shell inside `edit`/`write`.
- **Removed at the user's request** (09-17/18): pi-claude-bridge, workspace-history, plannotator (plan mode did not block bash). `gsd-pi` (last use April) with `gsd-web`, `gsd-update`; `~/.gsd` kept.
- `@tintinweb/pi-subagents` (big schema, deletes worktrees), `@ayulab/pi-rewind` (`git clean` data loss), memory packages, `pi-hashline-edit-pro` (disables `edit`), per-turn prompt changers; others heavy, overlapping or dead.

## History

find-gaps details: `wip/find-gaps/DESIGN.md`. Daily harness review details: `reviews/<date>.md`. Lines before 2026-12-24: `HISTORY.md`.

- 2026-12-27 — Harness review: after a restart a session is told which background commands ended with it (`bg-bash`; 7 restarts, 19 commands, never told); a failed `read` names the files in the folder (`arg-fixes`; 41 and 102 reads became 8 and 7). `reviews/2026-12-27.md`.
- 2026-12-26 — Harness review: calls of one message that depend on each other run in order (`arg-fixes`; 193 failures in 2 days on msa2); headless runs use the 5-minute cache (`cache-ttl`, about $34 a day there); `release.sh` names a hand-written READY. `reviews/2026-12-26.md`
- 2026-12-25 — Harness review: a session-long monitor wakes the main session at most every 5 minutes (241 of its 326 runs were single queue lines, $42.9 of $74); the box's permission fix covers its new scripts. `reviews/2026-12-25.md`
- 2026-12-24 — Grok: `xai` signed in with the user's subscription (`/login`), models `grok-4.3` to `grok-4.7`. New own extension `x-search` (dev `wip/x-search/`): adds xAI's hosted `x_search` to every `xai` request and drops the hosted call that pi took for a local tool ("Tool x_keyword_search not found"). Tested: real posts with likes and links, 46 s. Reads X only, cannot post. Rollback: delete `~/.pi/agent/extensions/x-search`.
- 2026-12-24 — Harness review: permission package pinned at 40.3.0 (58.0.0 refused 237 commands on the new machine); `prereview.sh` without a deleted test; pi-kit on pi 1.11.0; older history in `HISTORY.md`. `reviews/2026-12-24.md`
