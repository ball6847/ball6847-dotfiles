---
name: readable-code
description: "Keep code readable so a human reviewer understands it in the least time. Applies the principles of The Art of Readable Code (Boswell and Foucher): precise names, useful comments, consistent layout, simple control flow, small expressions, few short-lived variables, extracted subproblems, one task per block, less code, readable tests, and size limits for functions, files, nesting, and parameters. Use this skill while an agent writes new code, after an agent changes code and before it hands the change to a person, and whenever the user asks to clean up, polish, simplify, tidy, make readable, make reviewable, prepare for review or a PR, or reduce the mental load of code, even if the user does not say 'readability'. Also use for review-only requests such as 'review this for readability', where the skill reports findings and does not edit. Readability edits keep behavior the same. Not for bug fixes, performance tuning, or architecture redesign."
---

# Readable Code Pass

This skill keeps code readable in three situations: while an agent writes new code, in a readability pass after the code works, and in a review-only request.

## The One Metric

Write code to minimize the time a reviewer needs to understand it. The reviewer did not write the code and did not see the agent's reasoning.

"Understand" has a high bar. The reviewer can change the code, find bugs in it, and see how it connects to the rest of the system.

Every rule below serves this metric. When a rule conflicts with the metric, follow the metric. Fewer lines is not the goal. A two-line version that a reviewer reads in five seconds is better than a one-line version that the reviewer must decode.

Clear code needs no change. "No readability changes needed" is a valid result.

## Modes

Pick one mode before you start.

- **Write mode**: use this mode while you write new code or add to existing code for a task. Apply the four areas and the Size Limits as design rules for the code you write. Keep `try` blocks narrow, preserve error context when catching or rethrowing, and prefer explicit errors or typed results over magic sentinel returns (`-1`, `None`, `null`). When the code works, run Edit mode on your own diff.
- **Edit mode** (default for cleanup requests): improve the code in scope, then write the reviewer note. Report swallowed errors or overly broad catches under **Found, not changed** because fixing them changes behavior.
- **Review-only mode**: use this mode when the user asks for a review, findings, or suggestions only. Do not edit files. Report findings first, with locations and suggested changes. Report defects separately from readability findings. Group readability findings into **High** (hides bugs or forces rereading), **Medium** (clear reduction in cognitive load), and **Low / Nit** (optional polish, max 5 items). If more than 5 `Low / Nit` items exist, list the top 5 and note how many minor nits you omitted.

## Size Limits

These limits come from working-memory limits and from common complexity metrics. If the project linter configures a limit (for example ruff `C901`/`PLR0915`, eslint `max-lines`/`max-depth`/`complexity`, golangci `funlen`/`gocyclo`), use the project value and the linter's count. Without a linter, count the non-blank lines of the function body or file.

| Target | Limit |
|---|---|
| Function length | 30 lines |
| Nesting depth | 3 levels |
| Function parameters | 3 recommended, 5 maximum |
| Branches in one `if`/`else if`/`switch` chain | 5 |
| Cyclomatic complexity | 10 |
| File length | 400 lines |

The limits apply differently in each mode:

- **Write mode: the limits are constraints on new code.**
  - Write new functions inside the limits.
  - Do not add a new function to a file that is already over the file limit, or that the new function would push over the limit. Put the new code in a new file or in a better-fitting existing file, by the project layout. If the language makes a new file a structural change (see File Splits), say where you put the code and why in the reviewer note.
  - Do not make an existing over-limit function longer or deeper. Put the new logic in a new helper and call it.
- **Edit mode: the limits are reasons to look, not reasons to edit.**
  - For a function or nesting over the limit, look for unrelated subproblems, separate tasks, and guard clauses. Edit only if the result is easier to read. Do not split a clear function only to meet a number.
  - For too many parameters, suggest a parameter object in the reviewer note. A public signature change needs permission.
  - For a file over the limit, split the file only if File Splits allows it for the language. Otherwise report it.
  - For high complexity, report it, and try "solve the opposite" or a lookup table.
- **Review-only mode: report each limit that the code exceeds,** with the measured value and a suggested fix.

### File Splits

In some languages a file is only a container. In others a file is a module, so a split changes import paths.

| Language | Split inside the same package or namespace | Behavior risk |
|---|---|---|
| Go | Allowed in Edit mode. Files in one package share one scope, so callers do not change. | Package variable initialization and `init()` functions run in file-name order. Keep file-name build constraints (`_linux.go`, `_test.go`) and `//go:build` lines with the code they guard. |
| C# | Allowed in Edit mode. Namespaces do not depend on files. `partial` classes can span files. | None for callers. |
| Java | Allowed for a package-private top-level class moved to its own file in the same package. | A `public` class must stay in a file with its own name. |
| Kotlin | Allowed for classes in the same package. | Top-level functions compile to a `FileNameKt` class. Moving them breaks Java callers unless you keep `@file:JvmName`. |
| Python, JavaScript / TypeScript, Rust | Structural change: the file is the module. Needs permission. | Import paths change. A re-export (`from .new import x`, `export * from`, `pub use`) can keep old paths working. |

In Write mode, a new file is allowed in every language when the project layout supports it. In Python, JavaScript, TypeScript, and Rust, a new module is a public addition, so list it in the reviewer note.

When you split a Go file, state in the reviewer note which file holds each `init()` function and confirm that their file-name order did not change. Do this even if no `init()` moved.

## Scope

- Default scope: the lines that the current task added or changed. Get them from the files the user names, or from staged, unstaged, and new files.
- Do not assume that every change in the working tree came from the agent. Do not revert or edit unrelated user changes.
- Include only the nearby lines that the edit needs to read consistently. For a rename, check all references and callers.
- If the scope is unclear, ask the user.
- Do not rewrite code outside the scope. Put suggestions for that code in the reviewer note.
- Project conventions override this skill. Consistent style is more important than the "right" style.
- Do not add a dependency only for readability.

## Preserve Behavior

A readability edit must not change what the code does. Keep all of these the same:

- Public names, signatures, config keys, serialized fields, and module file names. Rename these only with permission (see Public and Private Names). For file splits, see File Splits.
- Return values, errors, and exceptions, including which input causes which error.
- Side effects and the order of evaluation, I/O, and calls.
- Resource cleanup (`finally`, `with`, destructors) and concurrency guarantees.
- Numeric precision and documented performance limits.
- Features and supported inputs, even if no test covers them.

Tests are evidence, not a full specification. A passing test does not prove that a change is safe.

If you find a bug, report it in the reviewer note. Do not put a bug fix inside a readability change. Fix the bug only if the user's task includes that fix.

If the evidence cannot show that a structural change keeps behavior, do not make the change. Report it as a suggestion.

### Common Rationalizations

| Excuse | Reality |
|---|---|
| "I only renamed a local variable, so I do not need a check." | Scope shadowing, closures, and dynamic lookups break silently. Run a check or write "not verified". |
| "This bug is small and obvious, so I will fix it now." | Fixing a bug inside a readability diff hides a behavior change from the reviewer. Report it under **Found, not changed**. |
| "This function is 35 lines, so I must split it." | In Edit mode, limits are reasons to look, not quotas. Splitting clear linear code adds jumps and slows reading. |
| "I can replace `is None` or `== ''` with `not x`." | Truthiness checks also match `0`, `False`, and `[]`. Keep explicit checks. |
| "I read the diff carefully, so the code still works." | Reading the code is not a check. Run a test or scratch comparison, or write "not verified". |

### Public and Private Names

Use the language convention to decide if a name is public. Apply the convention to pasted snippets too.

| Language | Public | Private |
|---|---|---|
| Python | Module and class names without a leading `_`, and names in `__all__` | Names with a leading `_`, local variables |
| JavaScript / TypeScript | Exported names. In a non-module script, top-level functions and variables are globals, so they are public: HTML attributes and other scripts can call them. | Names that are not exported in an ES module, `#private` fields, locals |
| Java, C#, Kotlin | `public` and `protected` members | `private` and package-private members, locals |
| Go | Names that start with a capital letter | Names that start with a lowercase letter |
| Rust | `pub` items | Items without `pub`, locals |

- Rename private names and local variables freely when a better name helps. Update every reference in the scope. Keep the private marker (`_is_valid`, not `is_valid`).
- Keep public names unless the user gives permission. Report a better public name in the reviewer note.
- Treat parameter names of a public function as public in languages with keyword arguments (Python, Kotlin, C#). A caller can use `proc(d=items)`. Example: in a public `def proc(d):`, keep `d`. Rename the locals inside the function. Report a better parameter name as a suggestion.
- If you are not sure whether a snippet is a module or a plain script, treat its top-level names as public.
- Test functions, test classes, and test helpers are not public API. Rename them freely (for example `test1` to `test_sort_and_filter_removes_negatives`). The test runner finds them by prefix, not by exact name.
- If the user gives permission (for example, "this is early, renames are fine"), rename public names too. Find and update all callers that you can see. List each public rename in the reviewer note so the reviewer can check callers outside the scope.

## Process

1. **Get the scope.** Read the code once for meaning before you change anything.
2. **Establish behavior.** Read the code, the nearest tests, and the callers. Write a plain-English description of the code in one to three sentences. Use the words a colleague would use. Note the inputs, outputs, side effects, and boundaries. Do not guess behavior from a name. If you cannot write the description, the design is unclear. Report that before you polish anything.
3. **Run a baseline check.** Find the smallest existing test or check that covers the code. Run it before you edit. Record failures that exist before your edits. If no check can run, record the reason.
4. **Make one change at a time.** Look for changes in the four areas below, in order. The areas are candidates, not quotas. Skip an area when no useful change exists. Before each change, identify:
   - the fact that the reviewer must now infer,
   - the smallest edit that makes that fact clear,
   - the check that can show an unwanted change in behavior.

   Example: "The unit of `timeout` is not clear. Rename the local to `timeout_ms`. Check the callers and run the timeout test."

   For the full checks and examples of each area, read the matching section of `references/checklist.md`.
5. **Check after each change.** Run the focused check immediately. If the check fails because of your edit, fix or undo that edit before the next change. Prefer language-aware rename and refactor tools. If no check exists, read the diff and the callers, and record the behavior that is not verified. Reading the code is not a check. If the code can run alone, write a scratch script that runs the old and new versions on edge-case inputs and compares the results. Use stub data for missing dependencies. A short script is enough:

   ```python
   for case in [[], [None], [{'s': 0, 'n': ''}], [{'s': 1, 'n': 0}]]:
       assert old(case) == new(case), case
   ```

   Put scratch files outside the project, or delete them after use. If you cannot run a check, write "not verified". An honest "not verified" is acceptable. A false "verified" is not. For a risky change without coverage, add a small regression test in the existing test framework.
6. **Do a reviewer read.** Read the final diff as an outsider. Find each place where a reader must stop, scroll back, or reread. Fix it, or explain it with a comment. Then run the repository checks for the changed files (tests, linters, type checks).
7. **Write the reviewer note** (see Reviewer Note).

In review-only mode, do steps 1 and 2, find candidates in the four areas, and report them. Do not edit. Run checks only if you can run them without changing files.

### Area 1: Surface (names, comments, layout)

Low risk. No change to control flow. Use specific names with units and state, delete noisy comments, write verifiable "why" comments, and keep layout consistent. Before editing in this area, read Sections 1–3 of `references/checklist.md`.

### Area 2: Logic (control flow, error handling, expressions, variables)

Medium risk. Each edit here can change evaluation order. Flatten nesting with guard clauses, split dense expressions and chained pipelines, and keep explicit checks instead of truthiness shortcuts. Keep `try` blocks narrow in Write mode, and report broad catches in Edit mode. Minimize mutable variable scope. Before editing in this area, read Sections 4–6 of `references/checklist.md`.

### Area 3: Structure (subproblems, tasks, less code)

High risk. Edit only inside the scope and only with a check that covers behavior. Extract unrelated subproblems, separate distinct tasks, and align code with the plain-English description from step 2. Reuse existing helpers, and avoid speculative abstractions or one-line pass-through wrappers. Before editing in this area, read Sections 7–10 of `references/checklist.md`.

### Area 4: Tests

When the scope contains test code, read Section 11 of `references/checklist.md` and check every item. Apply each item, or state in the reviewer note why it does not apply. Keep setup in helpers, and check expected values against inputs and the contract (report mismatches as defects). Use simple inputs and descriptive names, and keep tests independent. For design signals that make code hard to test, see Section 12 of `references/checklist.md`.

## Stop Rules

- Stop when the code is easy to understand. Do not polish for perfection. Do not make edits only to show activity.
- If no edit helps, make no edit. Report "No readability changes needed."
- Do not reformat lines outside the scope. Large whitespace diffs hide the real change from the reviewer.
- Do not add comments, types, or docstrings to code outside the scope.
- Do not rename public APIs, file names, or config keys unless the user asks. List them as suggestions.
- If a readability change and a project convention conflict, follow the convention.

## Writing Style

Write all new comments and the reviewer note with these rules. The rules come from Simplified Technical English (ASD-STE100). They do not claim compliance with the official ASD-STE100 dictionary.

- Use active voice and simple tenses.
- Write one idea per sentence. Keep sentences to 20 words or fewer.
- Do not use semicolons.
- Use the verb, not a noun form ("check", not "perform a check").
- Do not use phrasal verbs ("start", not "kick off").
- Replace each unclear "it" or "this" with the noun.
- Use one name for one thing in the whole change.
- Keep every hedge, condition, and exception. "May fail" stays "may fail".
- Keep code identifiers and established technical terms.
- Keep a longer sentence when a shorter one loses necessary precision.

## Reviewer Note

After the edits, output this note. Keep it short. Omit a section if it is empty, except **Checks**. If no edit helped, write "No readability changes needed" and the **Checks** section.

In review-only mode, replace **Changes** with **Findings** and put **Findings** first. List **Defects** separately above readability findings when defects exist. Group readability findings under **High**, **Medium**, and **Low / Nit** (at most 5 `Low / Nit` items). Give each finding a location and a suggested change.

```markdown
## Readability pass

**What the code does:** <the one-to-three-sentence description from step 2>

**Read first:** <the file and function where a reviewer should start>

**Changes:**
- `<file>:<symbol>`: <change>. <the reading effort it removes, e.g. "reader no longer has to infer the unit">

**Found, not changed:**
- <bug, uncertainty, wider refactor, or public rename, with location and reason>

**Checks:** <checks run before and after, with results. Behavior that is not verified. Or: "No tests cover this code.">
```

Do not say that tests passed unless the tests ran and passed. Do not say that behavior is preserved unless a check ran. Otherwise, write "not verified" and name the risk.

## Reference Files

- `references/checklist.md`: the full checklist for each area, with short before/after examples. Read the section for an area before you make changes in that area.
- `evals/evals.json`: test prompts for skill maintenance. The prompts cover cleanup, code that needs no change, and review-only requests.
