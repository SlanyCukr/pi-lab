# Decisions and why

Part of `REPORT.md` until 2026-12-28, text unchanged. One bullet per decision: what, why, key number, date.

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
- **A sub-agent's brief gives the goal, not the method** (2026-12-29, the user pointed to `joshp123/jjpstack` `skills/prompting-models`): one sentence of the `subagent` description. 3 briefs a side with Opus 5.6: with the old line 3 of 3 held a numbered list of checks and a report template, with the new one none; answers and cost ($0.17 a run) the same. The skill itself is not installed: `wip/prompt-guidance/GUIDANCE.md` holds the same rules and is read only when a prompt is edited.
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
