---
name: ai-slop-detect
description: "Detect AI slop in code before merge. Use for AI-written code, agent PRs, vibe coding, 'review AI code', 'AI slop': hidden errors, hallucinated APIs, fake tests."
---

# AI slop detect

AI slop compiles, passes its own tests, and reads well. It fails on intent, production reality, and repo conventions. Detect it and rank it; do not rewrite code unless the user asks for fixes.

Style tells alone never prove AI authorship and never justify blocking a merge. Report them separately from correctness findings.

## Scope

Use the user's files or diff. Otherwise use the current diff against the base branch, including staged, unstaged, and untracked files. When given a repo without a diff, name the files and line ranges you sampled.

## Procedure

1. **Run P1 gates before reading the logic.** These fail quietly and hurt in production, so they carry the most weight: swallowed errors; read-modify-write on shared state without an atomic operation; unfamiliar APIs, config keys, and dependencies not verified against real docs or registries; authorization checks whose boolean logic or trust boundary is wrong; fabricated, skipped, or mock-only tests; edits to tests, CI, lockfiles, or rules files that the request did not mention. Grep for the shapes first, then read the surrounding code.

2. **Search the whole repo, not just the diff.** For every new function, look for an existing helper that already does the job. For every comment, check whether its claim is still true. For every `try`/`except`, say how the guarded code could actually fail; if it cannot, the guard is noise. List constants and helpers used once. For each fix, say whether it landed where the problem starts or where it showed up.

3. **Check P2 rot and P3 tells.** Read `references/patterns.md` for the full catalog and minimal examples. P2 rots the codebase without crashing it (duplicate helpers, one-implementation abstractions, phantom config, import chaos, oversized handlers, pattern drift). P3 is style only (narration comments, emoji dividers, sentence-length variable names, magic numbers, suspiciously perfect formatting).

4. **Apply stack-specific checks when relevant.** Read `references/stack-checks.md` for Go/gRPC, MongoDB, NextJS+TS, and Svelte. Those checks are reasoned extrapolations, not measured per-stack research; label them as such in the report.

5. **Tier every finding.** Use `confirmed` when the code itself proves the failure, `suspected` when it needs domain knowledge or runtime proof, and `style-only` when it is a tell without impact. Never present a suspicion as a fact.

6. **Read supporting references as needed.** `references/evidence.md` holds the study numbers and their caveats when the user asks for justification. `references/remediation.md` holds lint/CI rules, review prompts, and cleanup steps when the user wants prevention or fixes.

## Report structure

Use this exact template:

```
# AI slop review

## Verdict
<merge-ready | block merge | needs context> — one sentence.

## P1 — block merge
- `path:line` — pattern name — confirmed/suspected — how it fails — smallest fix

## P2 — fix this sprint
- `path:line` — pattern — why it rots — fix

## P3 — style only
- `path:line` — tell — why it is not evidence of authorship

## Repo-wide findings
- duplicate helpers, drift, out-of-scope files, test changes

## Could not check
- <what needs runtime proof, domain knowledge, or files not provided>
```

Every finding needs a `path:line` or an explicit entry under "Could not check". Omit an empty section entirely. Never invent line numbers.
