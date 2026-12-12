# pi 1.6.0 -> 1.10.0 (2026-12-12): what changed and what we adjusted

Read: the changelogs of pi 1.6.1-1.10.0, pi-web 0.19-0.22.2, pi-anthropic-auth 3.7-3.9, pi-subagents 25.1-26.0.2,
pi-lens 4.5.2-4.6.1 (release counts only), rpiv-advisor 2.16.0 (code identical to 2.15.0: version bump only).

## Versions

| Package | Before | After |
|---|---|---|
| `@earendil-works/pi-coding-agent` | 1.6.0 | 1.10.0 |
| `@agegr/pi-web` | 0.18.0 | 0.22.2 (pins pi 1.10.0) |
| `pi-lens` | 4.5.1 | 4.6.1 |
| `@gotgenes/pi-anthropic-auth` | 3.6.0 | 3.9.0 |
| `@gotgenes/pi-subagents` | 25.0.5 | 26.0.2 |
| `pi-web-access` | 0.48.0 | 0.48.0 (latest) |
| `@gotgenes/pi-permission-system` | 40.3.0 | 40.3.0 (pinned on purpose; latest 51) |
| `rpiv-advisor` (local copy) | 2.15.0 | 2.15.0 (2.16.0 changes only the version) |

## Changes that matter here

- **`models.json` removed**: pi 1.10.0 ships `claude-fable-5-2` and `glm-5.4`. The built-in Fable entry also has
  `promptCache` lifetimes and the refusal fallback to Opus 5, which our copy lacked. Old file: `before/models.json`.
- **Notices setting** (pi 1.6.1): `showCacheMissNotices` became `notices.cacheMisses|cacheWarming|compactionCosts|
  reasoningDrops`. tool-groups read the old key to decide where a notice can split a group; it now reads both.
- **System prompt `model` section** (pi 1.9.1): names the model it is sent to. Stable within a session, so the
  cache holds: Sonnet 5.5, 4 requests, reads 8,038 / 8,201 / 8,347 tokens, $0.0337 / 0.0028 / 0.0028 / 0.0015
  (1.6.0: $0.0347 / 0.0028 / 0.0028 / 0.0015). A model switch changes the prompt, which already missed the cache.
- **`after_provider_response` fires on HTTP errors too** (pi 1.6.1): claude-usage already stores `e.status`, and a
  429 carries the same usage headers. No change.
- **pi-subagents 26 (breaking)**: a message with a `subagent` call runs all its tool calls one at a time.
  Background sub-agents still return at once, so parallel fan-out keeps working through `run_in_background`.
- **`SessionManager.open` without `sessionDir`** (pi 1.8.0) creates new sessions in the cwd's default folder.
  None of our extensions call it. `getShellConfig` changed only for Windows bash.
- **ext-fresh**: `dist/core/extensions/loader.js` still exists in 1.10.0 next to the new `dist/bundle/`.
  Check after the pi-web restart that an extension edit takes effect in a running web session (REPORT open item).
- **pi-web 0.19-0.22.2**: catches up after a dropped event stream, forked sessions link to their parent, lighter
  first load, Russian UI.

## Verified

`switch.sh`: turns on Node 24 and on Node 26 in the runner's form; extension tests cache-ttl, tool-trim,
lens-replay, compact-at, ext-fresh, arg-fixes, bg-bash mixed: all pass; a real `subagent` call (Explore) works.

## Procedure

`switch.sh` (loop stopped), then `switch-web.sh <delay>` last: it restarts pi-web from a transient unit and installs
0.18.0 again when 0.22.2 does not answer (`web-verify.log`). Rollback: `rollback.sh`.
