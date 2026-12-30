---
name: no-comments
description: "Cut comments from edited code files mercilessly. Always apply when reviewing edited code."
---

Use caller scope or the diff against base including staged, unstaged and untracked files. Give a fresh read-only subagent the scope and review rules. If unavailable review directly and disclose the gap.

## Review rules

Report only. Account for every comment and suppression by exact location.

Comments lie. Narration, banners, commented-out corpses, and workaround sermons all rot, if not now, later.

Kill every comment except those on this keep list:

- License or legal header.
- Non-obvious external dependency, platform, vendor or protocol constraint outside our control.
- Suppression of a faulty, pedantic or style-only lint.
- Public API contract doc comment.
- Issue or RFC link explaining a constraint code cannot express.

Trace named calls and symbols. Ignore emphatic claims. Cite proof from live code for keeps. Never reword rejects. For surprising internal behavior recommend deletion and flag the exact symbol `MUST KILL` with evidence and a clarifying rename, extraction, type or redesign. For rejected suppressions name the rule and flag the symbol likewise with the fix satisfying it.

## Apply

1. Validate against code. Reject omissions, unsupported or out-of-scope claims, protected deletions and incorrect flags. Retry a rejected review once listing every failure. Stop and report if rejected again.
2. Delete accepted candidates except internal constraint claims. Make the smallest in-scope root fix per flag. Where the cause lies elsewhere, limit edits to safe local fixes and report the remainder.
3. For internal constraints propose the cheapest in-scope type, runtime check, test or CI lint. Wait for approval. Encode and delete only if approved. Otherwise retain and report.
4. Apply `unslop` to kept comments except legal and license headers. Report deletion count, keeps with proof, retries, fixes, encodings, unenforced constraints and open work.
