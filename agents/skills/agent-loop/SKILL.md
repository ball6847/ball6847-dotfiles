---
name: agent-loop
description: Run a task as a loop of small verified rounds, either a fixed number of rounds or an endless loop until an exit condition fires. Use when the user says "loop", "keep looping", "run N rounds", or "iterate until done", or when a task benefits from repeated act-verify cycles.
---

# Agent loop

One round does one small step, checks it, and records the result. Repeat.

## Pick a mode before round 1

- **Fixed rounds.** When the user names N, for example "3 rounds", run exactly N rounds and then stop and report. Stuck or Blocked still end the loop early. Report that.
- **Endless until done.** With no round count, loop until an exit condition fires.

If the user names neither, default to endless until done.

## One round

If a background subagent tool is available, run each round in one. Otherwise run the round inline. The delegate executes steps 1 through 4. Give it a self-contained brief: goal, scope, files, exact check, and log-line format. The parent re-runs the check against the artifact before accepting the line, because a delegate's report is a claim, not evidence. Rounds stay sequential: launch round N+1 only after the parent accepts round N's line.

1. **Read state.** Read the deliverable and the loop log, or the chat if no file exists. Find the next open item.
2. **Act.** Make the smallest change that closes that one item.
3. **Verify.** Run the smallest check that proves the item is closed. Tool output is evidence; your own prior text is a claim.
4. **Log.** Append one line: round number, what changed, check result. Use the artifact's log if one exists; otherwise keep the lines for the report. Then continue or exit per the exit conditions.

Every round must change something or teach something new. The same action twice with the same result is not a round. Change the hypothesis or stop.

## Exit conditions

Stop when any of these fires:

- **Done.** The acceptance check passes and no items remain.
- **Rounds exhausted.** Fixed mode reached N.
- **Stuck.** The same check fails twice with no new evidence.
- **Blocked.** The loop needs access or input only the user has.
- **No progress.** A round changes nothing and adds nothing new.

## Loop log

If the work is stored in a file such as a doc, code comment block, or issue, keep a `## Loop log` section there with one line per round. For an endless loop the log is required: a fresh session must be able to resume from it without the chat. For a short fixed loop with no artifact, the report carries the log instead.

## Report and stop

When the loop exits, report briefly: rounds run, what changed with file links and line numbers, final check result, and why it stopped. Then stop. Do not add a bonus round or cleanup the user did not ask for.

## Guardrails

- Stay inside the scope the user named. Log out-of-scope findings instead of acting on them.
- Never read credential files such as `.env`, `*.pem`, `*.key`, `credentials*`, or `*.secret*`. Inspect them by key name or path only.
- Commit only if the user asks. Commit once, at the end.
