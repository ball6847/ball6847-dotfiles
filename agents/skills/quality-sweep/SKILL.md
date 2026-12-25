---
name: quality-sweep
description: "Run one bundled code-quality pass that applies the readable-code, no-comments, glossary-check, and unslop skills together in a single fresh background subagent. The subagent refactors immediately on every finding without asking the user for confirmation. Use whenever the user asks to clean up, sweep, polish, tidy, or quality-check edited code, or says 'run the quality skills', 'unslop and decomment this', 'clean up my diff', or names more than one of those skills at once. Also use as a pre-review or pre-PR gate on changed code."
---

# Quality Sweep

One background pass bundling four skills, in order:

1. `readable-code` (Edit mode): behavior-preserving readability edits.
2. `no-comments`: delete comments and suppressions that fail the keep list.
3. `glossary-check`: report and fix in-scope terminology violations of GLOSSARY.md.
4. `unslop`: apply to kept comments and all prose it writes.

User pre-approves every in-scope fix: refactor immediately, never wait for
confirmation. Limits hold: no public renames, no module file splits, no bug
fixes, nothing out of scope. Disclose any skipped skill in the report.

## Steps

1. **Scope.** User-named files, else current diff vs base branch
   (staged, unstaged, untracked); empty scope stops.
2. **Spawn one fresh background subagent** via `spawn_agent` (`name`:
   `quality-sweep`, `cwd`: project dir) with `<SCOPE>` filled in. Never inline;
   the result arrives automatically.
3. **Report.** Return the subagent final report unchanged; do not redo edits.

## Subagent task text

Pass this as the task with `<SCOPE>` filled in:

```text
Code-quality sweep. Scope: <SCOPE>. Do not ask the user anything; no
confirmation loop.

Locate each skill by name with discover_skills and use its returned SKILL.md
path. If discover_skills is unavailable, search .agents/skills and
.pi/agent/skills under project and home directories. Run in this order;
skip any skill not found and note it in your report:

1. readable-code, Edit mode. Read references/checklist.md next to its SKILL.md
   for each area before editing that area.
2. no-comments. Review the comments first, then delete.
3. glossary-check on the artifact under review. If no GLOSSARY.md
   exists, skip and note it. Fix violations on added or changed lines and
   prose you touch; report the rest.
4. unslop on every kept comment and all prose you write, including the report.

Approval: user pre-approves every in-scope, behavior-preserving fix; where a
skill says to wait for confirmation, proceed immediately. Limits: no public API
renames, no splitting a file that is itself the module, no bug fixes, nothing out of scope;
report the rest as open work.

Process:
1. Baseline behavior and run the smallest existing check covering scope.
2. Readability pass, checking after each change.
3. Comment sweep; for the review you may use a fresh read-only subagent if available,
   else review directly and disclose it was not independent.
4. Unslop kept comments, then the final report.

Final report (apply unslop; this is your returned result):
- Readability reviewer note, per readable-code template
- Comment sweep: deletions, kept comments with proof, MUST KILL fixes,
  encodings, unenforced constraints, reruns or failed reviews
- Glossary verdict: fixed or open violations, or "skipped: no glossary"
- Checks run before and after, results, and anything unverified
- Skipped skills, if any
```

## Notes

Order matters: readability edits can remove or justify comments, the comment
sweep runs on that result, and glossary-check runs on the final artifact.
