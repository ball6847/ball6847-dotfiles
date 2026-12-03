---
name: apply-technique
description: Execute one named mechanical refactoring technique from the catalog (Extract Method, Inline Class, Replace Conditional with Polymorphism, Introduce Parameter Object, Move Method, Pull Up Method, etc.) on a specific file or region. Use when the user names a technique and a target, e.g. "Extract Method from UserService::process" or "Inline Class PriceCalculator". Performs a pre-edit plan, a call-site sweep, the minimal transformation, and a post-edit typecheck or test run.
---

# apply-technique

Execute one named mechanical refactoring precisely. The user names the technique and the target; this skill performs that transformation and only that transformation.

## When to use

- User names a specific technique to apply (e.g. "Extract Method", "Inline Class", "Replace Conditional with Polymorphism" — full list in [`references/catalog.md`](references/catalog.md))
- A prior smell-check finding points to a named technique and the user wants it done
- A reviewer asks for a mechanical change with a well-known name

## Workflow

Copy this checklist and tick items as you complete them:

```
- [ ] 1. Confirm technique + target
- [ ] 2. Read the file; cite exact region by file:line
- [ ] 3. Describe the transformation in 2–3 bullets
- [ ] 4. Sweep for call sites, references, overrides
- [ ] 5. Execute the minimal edit
- [ ] 6. Run typecheck / linter / tests
- [ ] 7. Report the file list and test outcome
```

**Step 1 — Confirm technique + target.** If the technique name or the target is ambiguous, ask one clarifying question and stop. Do not substitute a different technique.

**Step 2 — Read the file.** Cite the exact `file:start-end` range that will change.

**Step 3 — Describe the transformation.** Two or three short bullets describing what moves where. This makes the intent auditable before the edit.

**Step 4 — Sweep call sites.** For techniques that move, rename, or inline code, `grep` / language-server lookup every call site and override. A single spot-check is not enough.

**Step 5 — Execute the edit.** Minimal and local to the transformation. Do not reformat surrounding code or bundle unrelated cleanups.

**Step 6 — Verify.** Run the project's typechecker, linter, or test suite if one is exposed. Report pass or fail explicitly. Do not leave a broken tree.

**Step 7 — Report.** A file list with one line per file describing what changed.

## Rules

- **One technique per invocation.** If the user names two, execute the first, report, and ask whether to continue with the second.
- **No drive-by edits.** No renames, reformats, or "while I'm here" tweaks outside the transformation's scope. The resulting commit should show this technique and nothing else.
- **No new abstractions unless the technique demands it.** Inlining is always allowed. Extraction is only allowed when the named technique is an Extract-* variant.
- **Preserve behavior.** If a test exists for the touched region, run it before and after. If behavior must change, stop and surface that — behavior change is a different task.
- **Stop on ambiguity.** If during the edit you discover a second call site you did not expect or a type error that implies a design mismatch, stop and ask rather than improvising.

## Suggested commit message

When the user asks you to commit the result:

```
refactor(<scope>): <Technique Name> — <target>
```

## Catalog

See [`references/catalog.md`](references/catalog.md) for the technique list grouped by purpose (Composing Methods, Moving Features, Organizing Data, Simplifying Conditionals, Simplifying Method Calls, Dealing with Generalization), each with a link to the canonical Refactoring.Guru page for mechanical steps.

## Attribution

Technique names from Martin Fowler's *Refactoring* (1999, 2018). Canonical URLs: [Refactoring.Guru](https://refactoring.guru/refactoring/techniques).
