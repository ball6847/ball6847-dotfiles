---
name: readable-code
description: "Keep code readable so any cold reader—human or AI agent—understands it in the least time. Applies The Art of Readable Code principles for search navigation, partial reads, precise names, useful comments, simple control flow, small expressions, extracted subproblems, less code, executable-spec tests, and size limits. Use while writing new code, after changes before review, and whenever the user asks to clean up, polish, simplify, tidy, make readable, make reviewable, prepare for review or a PR, or reduce mental load. Also use for review-only requests such as 'review this for readability', where the skill reports findings without editing. Readability edits keep behavior the same. Not for bug fixes, performance tuning, or architecture redesign."
---

# Readable Code Pass

This skill keeps code readable in three situations: while an agent writes new code, in a readability pass after the code works, and in a review-only request.

## The One Metric

Write code to minimize the time a cold reader—human or AI agent—needs to understand it. The reader arrives without prior context and navigates by text search and partial file reads.

"Understand" has a high bar. The reader can change the code, find bugs in it, and see how it connects to the rest of the system.

Every rule below serves this metric. When a rule conflicts with the metric, follow the metric. Fewer lines is not the goal. A two-line version read in five seconds beats a one-line version that a reader must decode.

Clear code needs no change. "No readability changes needed" is a valid result.

## Modes

Pick one mode before you start.

- **Write mode**: apply the four areas and Size Limits while writing new code:
  - Keep `try` blocks narrow, preserve error context, and prefer explicit errors or typed results over magic sentinel returns (`-1`, `None`, `null`).
  - In typed projects, declare explicit parameter types, return types, and idiomatic error variants at public module boundaries. Defer to untyped repos and exempt private helpers.
  - Prefer named exports, explicit imports, cohesive file layouts, and direct calls or lookup maps over dynamic dispatch or string-built names. Avoid catch-all wildcard barrel files.
  - When the code works, run Edit mode on your own diff while keeping Write-mode rules active for lines written in this task.
- **Edit mode** (default for cleanup requests): improve safe local readability issues in scope, then write the reviewer note. Add or preserve non-local invariant comments when supported by evidence. Clean up Arrange/Act/Assert structure in in-scope test files. Report these items under **Found, not changed** instead of editing them silently:
  - Swallowed or broad catches, bare rethrows, and sentinel returns.
  - `export default` conversions, wildcard barrel removals, and dynamic dispatch rewrites.
  - Untyped public boundaries, declaration reordering for file-top orientation, directory moves, and moves of existing test files.
- **Review-only mode**: do not edit files. Report findings using the Review-only format in **Reviewer Note**.

## Size Limits

If the project linter configures a limit (for example ruff `C901`/`PLR0915`, eslint `max-lines`/`max-depth`/`complexity`, golangci `funlen`/`gocyclo`), use the project value and count. Without a linter, count non-blank lines of the function body or file.

| Target | Limit |
|---|---|
| Function length | 30 lines target (55 lines hard cap in Write mode) |
| Nesting depth | 3 levels |
| Function parameters | 3 recommended, 5 maximum |
| Branches in one `if`/`else if`/`switch` chain | 5 |
| Cyclomatic complexity | 10 |
| File length | 400 lines |

The limits apply differently in each mode:

- **Write mode: limits constrain new code.**
  - Keep new functions within the 30-line target. Keep a cohesive single-task linear flow in one function up to the **55-line hard cap** (no extra note required). Split multi-stage workflows and any function over 55 lines into named helpers unless a project linter overrides the cap. Nesting (3), parameters (3/5), branches (5), complexity (10), and file length (400) stay strict.
  - Do not add a new function to a file that is already over 400 lines, or that the function would push over 400 lines. Put new code in a new file or better-fitting existing file per project layout. If the language makes a new file a structural change (see File Splits), state where you put it and why in the reviewer note.
  - Do not make an existing over-limit function longer or deeper. Put new logic in a new helper and call it.
- **Edit mode: limits are reasons to look, not quotas.**
  - For a function or nesting over the limit, look for unrelated subproblems, separate tasks, and guard clauses. Edit only if easier to read. Do not split a clear function only to meet a number.
  - For too many parameters, suggest a parameter object in the reviewer note. A public signature change needs permission.
  - For a file over the limit, split only if File Splits allows it for the language. Otherwise report it.
  - For high complexity, report it and try "solve the opposite" or a lookup table.
- **Review-only mode:** report each exceeded limit (for functions: over 55 lines, or multi-stage functions over 30 lines) with its measured value and a suggested fix.

### File Splits

In some languages a file is only a container. In others a file is a module, so a split changes import paths.

| Language | Split inside the same package or namespace | Behavior risk |
|---|---|---|
| Go | Allowed in Edit mode. Files in one package share one scope, so callers do not change. | Package variable initialization and `init()` functions run in file-name order. Keep file-name build constraints (`_linux.go`, `_test.go`) and `//go:build` lines with the code they guard. |
| C# | Allowed in Edit mode. Namespaces do not depend on files. `partial` classes can span files. | None for callers. |
| Java | Allowed for a package-private top-level class moved to its own file in the same package. | A `public` class must stay in a file with its own name. |
| Kotlin | Allowed for classes in the same package. | Top-level functions compile to a `FileNameKt` class. Moving them breaks Java callers unless you keep `@file:JvmName`. |
| Python, JavaScript / TypeScript, Rust | Structural change: the file is the module. Needs permission. | Import paths change. Explicit named re-exports (`from .new import x`, `export { x } from './new'`, `pub use`) can keep old paths working. |

In Write mode, you can add a new file in every language when the project layout supports it. In Python, JavaScript, TypeScript, and Rust, a new module is a public addition, so list it in the reviewer note.

When you split a Go file, state in the reviewer note which file holds each `init()` function. Also check that their file-name order did not change, even if no `init()` moved.

## Scope

- Default scope: lines the current task added or changed (from named files, or staged, unstaged, and new files).
- Do not assume every working-tree change came from the agent. Do not revert or edit unrelated user changes.
- Include only nearby lines needed to read consistently. For a rename, check all references and callers.
- If scope is unclear, ask the user.
- Do not rewrite code outside scope. Put suggestions for out-of-scope code in the reviewer note.
- Project conventions override this skill. Consistent style beats the "right" style.
- Do not add a dependency only for readability.

## Preserve Behavior

A readability edit must not change what the code does. Keep all of these the same:

- Public names, signatures, config keys, serialized fields, and module file names (rename only with permission, see Public and Private Names).
- Return values, errors, and exceptions, including which input causes which error.
- Side effects and the order of evaluation, I/O, and calls.
- Resource cleanup (`finally`, `with`, destructors) and concurrency guarantees.
- Numeric precision and documented performance limits.
- Features and supported inputs, even if no test covers them.

Tests are evidence, not a full specification. If you find a bug, report it in the reviewer note instead of fixing it inside a readability diff. If evidence cannot show that a structural change keeps behavior, report it as a suggestion.

### Common Rationalizations

| Excuse | Reality |
|---|---|
| "I only renamed a local variable, so I do not need a check." | Scope shadowing, closures, and dynamic lookups break silently. Run a check or write "not verified". |
| "This bug is small and obvious, so I will fix it now." | Fixing a bug inside a readability diff hides a behavior change from the reviewer. Report it under **Found, not changed**. |
| "This function is 35 lines, so I must split it." | In Edit mode, limits are reasons to look, not quotas. In Write mode, cohesive linear flows stay intact up to 55 lines. Splitting clear linear code adds jumps and slows reading. |
| "I can replace `is None` or `== ''` with `not x`." | Truthiness checks also match `0`, `False`, and `[]`. Keep explicit checks. |
| "I read the diff carefully, so the code still works." | Reading the code is not a check. Run a test or scratch comparison, or write "not verified". |

### Public and Private Names

Use the language convention to decide if a name is public. Apply the convention to pasted snippets too.

| Language | Public | Private |
|---|---|---|
| Python | Module and class names without a leading `_`, and names in `__all__` | Names with a leading `_`, local variables |
| JavaScript / TypeScript | Exported names. In a non-module script, top-level functions and variables are globals, so they are public. | Names not exported in an ES module, `#private` fields, locals |
| Java, C#, Kotlin | `public` and `protected` members | `private` and package-private members, locals |
| Go | Names that start with a capital letter | Names that start with a lowercase letter |
| Rust | `pub` items | Items without `pub`, locals |

- Rename private names and locals freely when a better name helps. Update every reference in scope and keep the private marker (`_is_valid`, not `is_valid`).
- Keep public names unless the user gives permission. Report a better public name in the reviewer note.
- Treat parameter names of a public function as public in languages with keyword arguments (Python, Kotlin, C#). Example: in a public `def proc(d):`, keep `d`, rename locals, and suggest a better parameter name.
- If unsure whether a snippet is a module or a plain script, treat top-level names as public.
- Test functions, test classes, and test helpers are not public API. Rename them freely (for example `test1` to `test_sort_and_filter_removes_negatives`).
- If the user gives permission, rename public names too, update all visible callers, and list each public rename in the reviewer note.

## Process

1. **Get the scope.** Read the code once for meaning before you change anything.
2. **Establish behavior.** Read the code, nearest tests, and callers. Write a one-to-three-sentence plain-English description with inputs, outputs, side effects, and boundaries. If you cannot write it, report the design gap before polishing.
3. **Run a baseline check.** Find the smallest existing test or check for the code and run it before editing. Record pre-existing failures, or state why no check can run.
4. **Make one change at a time.** Check the four areas below in order (candidates, not quotas). Before each change, identify the fact the reader must infer, the smallest edit that makes it clear, and the check that detects behavior drift. Read the matching sections of both `references/checklist.md` and `references/examples.md` before editing in an area.
5. **Check after each change.** Run the focused check immediately. Prefer language-aware rename tools. Reading the code is not a check. If no test exists and the code can run alone, run a scratch differential script against edge cases and delete it after use:

   ```python
   for case in [[], [None], [{'s': 0, 'n': ''}], [{'s': 1, 'n': 0}]]:
       assert old(case) == new(case), case
   ```

   If you cannot run a check, write "not verified" and name the risk.
6. **Do a reviewer read.** Read the final diff as a cold reader. Fix places that force jumping or rereading. Run repository checks for the changed files (tests, linters, type checks).
7. **Write the reviewer note** (see Reviewer Note).

In review-only mode, do steps 1 and 2, scan the four areas, and report findings without editing. Run checks only if they do not change files.

### Area 1: Surface (names, comments, layout)

Low risk. Use specific, grep-able names with units and state, and delete noisy comments. Keep non-local invariant comments using the repo's comment convention. In Write mode, place public exports near the file top. Read Sections 1–3 of `references/checklist.md` and any matching section in `references/examples.md`.

### Area 2: Logic (control flow, error handling, expressions, variables)

Medium risk. Flatten nesting with guard clauses and split dense expressions or chained pipelines. Minimize mutable variable scope. Follow the mode rules for error handling and boundary types. Read Sections 4–6 of `references/checklist.md` and any matching section in `references/examples.md`.

### Area 3: Structure (subproblems, tasks, less code)

High risk. Edit only in scope with a behavior check. Extract unrelated subproblems, separate tasks, and align code with step 2's description. Keep related code cohesive with named exports and explicit imports. Reuse existing helpers and avoid speculative abstractions or single-use wrappers. Read Sections 7–9 of `references/checklist.md` and any matching section in `references/examples.md`.

### Area 4: Tests

When scope contains tests, read Section 10 of `references/checklist.md` (and any matching section in `references/examples.md`) and check every item (or state why it does not apply). Write fast, standalone executable specs with Arrange/Act/Assert phases, simple inputs, helper setup, and descriptive names. Check expected values against inputs and contract. For testability signals, read Section 11 of `references/checklist.md`.

## Stop Rules

- Stop when the code is easy to understand. Do not polish for perfection or edit only to show activity.
- Do not reformat lines outside scope or add out-of-scope comments, types, or docstrings.

## Writing Style

Write new comments and the reviewer note using these STE-inspired rules (not a claim of official ASD-STE100 dictionary compliance):

- Use active voice, simple tenses, and one idea per sentence (20 words or fewer, unless precision requires more).
- Avoid semicolons, phrasal verbs, and noun forms of verbs ("check", not "perform a check").
- Replace unclear pronouns with concrete nouns and keep one term for one concept across the change.
- Preserve every hedge, condition, exception, code identifier, and technical term.

## Reviewer Note

After edits, output this short note. Omit empty sections except **Checks**. If no edit helped, write "No readability changes needed" and **Checks**.

In review-only mode, replace **Changes** with **Findings** (placed after **What the code does** and **Read first**, and above **Found, not changed** and **Checks**). List **Defects** separately above readability findings when defects exist. Group readability findings into **High** (hides bugs or forces rereading), **Medium** (clear reduction in cognitive load), and **Low / Nit** (optional polish, max 5 items). If more than 5 Low / Nit items exist, list the top 5 and note how many minor nits you omitted. Give every finding a location and a suggested change. For files on disk, use exact `file:line` (or `file:start-end`) copied from tool output (for example `nl -ba` or `grep -n`). Do not estimate line numbers. For pasted chat snippets, use snippet-relative line numbers or `file:symbol`.

```markdown
## Readability pass

**What the code does:** <the one-to-three-sentence description from step 2>

**Read first:** <the file and function where a reviewer should start>

**Changes:**
- `<file>:<symbol>`: <change>. <the reading effort it removes>

**Found, not changed:**
- <bug, uncertainty, wider refactor, or public rename, with location and reason>

**Checks:** <checks run before and after, with results. Behavior that is not verified. Or: "No tests cover this code.">
```

Do not claim tests passed unless they ran and passed. Do not claim the code keeps behavior unless a check ran. Otherwise, write "not verified" and name the risk.
