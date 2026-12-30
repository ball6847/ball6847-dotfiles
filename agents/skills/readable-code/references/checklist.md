# Readability Checklist

**Required companion:** Review `references/examples.md` alongside this checklist before applying readability edits. Sections match by number. `examples.md` omits sections with no extra examples.

The checks are candidates, not mandatory rewrites. Apply a check only when it reduces the cold reader's work and keeps behavior the same. Untagged items apply to all modes. Tags mark mode-specific rules: `[Write]`, `[Edit]`, `[Review-only]`. In Review-only mode, report `[Write]` structural, boundary, and hidden-flow violations as findings. Lines marked **Behavior risk** name how an edit can change behavior.

## Contents

1. Area 1: Names
2. Area 1: Comments
3. Area 1: Layout
4. Area 2: Control flow and error handling
5. Area 2: Expressions
6. Area 2: Variables
7. Area 3: Subproblems
8. Area 3: One task at a time
9. Area 3: Less code
10. Area 4: Tests
11. Testability signals

---

## 1. Area 1: Names

Think of a name as a very small comment. The reader sees it at every use.

- [ ] Replace vague verbs (`get`, `do`, `handle`, `process`) with the specific action (`get_report()` → `download_report()` or `build_report()`).
- [ ] Replace vague nouns (`size`, `data`, `info`, `value`) with the quantity or thing (`tree.size()` → `tree.node_count()` or `tree.height()`).
- [ ] Replace empty names (`tmp`, `retval`, `res`, `foo`) with content or purpose (`retval += x * x` → `sum_of_squares += x * x`).
- [ ] Name long-lived or important `tmp` values (`tmp = name + phone` → `contact_line = name + phone`).
- [ ] Replace nested loop indices `i`, `j`, `k` with names matching the collections (`teams[ti].players[pi]`).
- [ ] Replace abstract names with concrete actions (`server_can_start()` → `can_listen_on_port()`).
- [ ] Name flags after their effect, not the situation. Use two flags for two effects (`--dev_mode` → `--verbose_logging`, `--use_local_db`).
- [ ] Add units to numbers (`delay` → `delay_secs`, `limit` → `max_kbps`, `angle` → `degrees_cw`).
- [ ] Add state to values in dangerous states (`password` → `plaintext_password`, `url` → `untrusted_url`, `body` → `escaped_body`).
- [ ] Spell out project-only abbreviations (`BEMgr` → `BackendManager`). Use only abbreviations a new teammate knows.
- [ ] Remove extra words (`convert_to_string()` → `to_string()`).
- [ ] Follow the project case convention for each kind of name (classes, constants, members, locals).
- [ ] Name unexplained literals as constants (`if age > 7:` → `if age_days > DAYS_IN_WEEK:`). Keep `0`, `1`, `""` inline.
- [ ] `[Write]` Name files after domain and role instead of grab-bags (`utils`, `helpers`, `common` → `billing/store`, `orders/handler`, `billing/test`, matching language casing).
- [ ] `[Write]` Use literal route, event, or symbol names so text search finds callers (`handlers["invoice.paid"]`, not `handlers["on_" + kind]`).
- [ ] Check for names a reader can misread. Keep standard library and framework idioms intact. Add a boundary comment if ambiguity remains (see `examples.md` §1).
- [ ] Read the implementation before choosing a name. Never label a value `safe`, `escaped`, or `trusted` without a real guarantee. Match name length to scope.

---

## 2. Area 1: Comments

A comment gives the reader what the writer knew and the code does not show. Comment the what, the why, or the how. Pick whichever one helps the reader most.

### Remove

- [ ] Remove comments that repeat the code (`// Constructor`, `# increment i`) or restate the function signature.
- [ ] Remove comments that excuse a bad name and rename instead (`// Releases the handle.` above `delete_registry(key)` → `release_registry_handle(key)`).
- [ ] Remove commented-out code and journal comments (`// 2024-01-05: changed by John`). Version control keeps them.

### Add

- [ ] Add **director commentary** for non-obvious choices (`# Use a sorted list here. Keys arrive in order.`).
- [ ] Add a **known limit** so readers do not mistake it for a bug (`// This heuristic misses some words.`).
- [ ] Add a **flaw marker** for unfinished work (`// TODO: support PNG. Only JPEG works now.`).
- [ ] Add a **constant story** for a value's reason or tolerance (`WORKERS = 8  # Any value >= 2 * CPU count works.`).
- [ ] Add a **surprise** note when the obvious way fails (`// Swap with an empty vector to release memory.`).
- [ ] Add a **caller trap** for slow, blocking, or unusual calls (`// Calls external mail service. Can block 60s.`).
- [ ] Add a **non-local invariant** for verifiable ordering rules, race guards, external API quirks, import-time side effects, or reflection/config callers (`# Reset X-Cursor before each call. The v2 API returns page 1 if a prior header remains.`). Follow repo comment conventions (`INVARIANT:`/`WHY:` are suggestions only).
- [ ] Add a **big picture** note when a file or class purpose is unclear (`// Glue between business rules and the database.`).
- [ ] Add a **block summary** for distinct steps in a long function (`# Find items customers bought for themselves.`).
- [ ] Write only verifiable facts from code, tests, commit history, or the user. Do not invent history, benchmarks, or guarantees. Report unknown constant reasons in the reviewer note. Fix stale comments only with evidence of intended behavior.

### Make precise and compact

- [ ] Replace multi-line mapping prose with compact notation (`// category_id -> (score, weight)`).
- [ ] Replace unclear pronouns with concrete nouns (`// Check if the data is too big before inserting the data into the cache.`).
- [ ] Tighten loose sentences (`# Give higher priority to URLs not crawled before.`).
- [ ] State exact behavior (`// Count '\n' bytes in the file.`, not `// Count lines.`).
- [ ] Add one corner-case example to abstract rules (`// strip("abba/a/ba", "ab") returns "/a/"`).
- [ ] State intent, not mechanics, so bugs conflict with the comment (`// Show prices from highest to lowest.`).
- [ ] Label unclear literal arguments with keyword args or inline labels before values (`connect(/* timeout_ms= */ 10, /* use_tls= */ false)`).
- [ ] Name known patterns instead of writing long explanations (`// Cache layer in front of the database.`).

---

## 3. Area 1: Layout

- [ ] Use one consistent order for the same fields everywhere (form order, importance, or alphabetical).
- [ ] Group declarations by purpose with a short header comment per group.
- [ ] Split long functions into paragraphs with blank lines (plus a one-line summary comment if steps are not obvious).
- [ ] Add a test helper when repeated setup hides what changes (`check_full_name("Doug Adams", "Mr. Douglas Adams", "")`).
- [ ] `[Write]` Place public entry points and exported types near the file top, and add a 1–2 line module summary if the boundary is unclear.
- [ ] `[Edit]` Do not reorder existing declarations for file-top orientation. Report out-of-order declarations under **Found, not changed**.

---

## 4. Area 2: Control flow and error handling

- [ ] Put the positive or interesting case first instead of `if (!x) { ... } else { ... }`.
- [ ] Replace ternaries that calculate in each branch with `if/else`.
- [ ] Flatten alternating nested `if` blocks with guard clauses and `return` (see `examples.md` §4). **Behavior risk:** check that cleanup, logging, and shared final steps still run on every path.
- [ ] Flatten nested `if` inside a loop with `if (bad) continue;` at the top.
- [ ] Reduce nesting deeper than 3 levels using guard clauses, then extract a clearly named function if still deep.
- [ ] Replace `if`/`else if` chains over 5 branches that map input to a value with a lookup table (`STATUS.get(code, "Unknown")`). **Behavior risk:** keep the same default, and do not use `||` when a mapped value can be falsy.
- [ ] `[Write]` Avoid hidden flow (callbacks, threads, exceptions, import-time side effects, metaprogramming, dynamic dispatch, reflection/config callers). Prefer direct calls or static lookup maps and document unavoidable jumps.
- [ ] `[Edit]` Preserve existing dynamic dispatch and report existing dynamic dispatch under **Found, not changed**.
- [ ] Re-read the whole function whenever you add code to an existing function, not just the diff.

### Error handling and boundary types

See `examples.md` §4 for a before/after Python example.

- [ ] `[Write]` Wrap only the call that can fail in `try`, not setup or post-processing.
- [ ] `[Write]` Catch specific errors and handle or propagate them instead of broad catches (`except Exception`, `catch (e)`) or swallowed errors.
- [ ] `[Write]` Chain the original error and include operation or input context (file path, ID) on rethrow or error messages.
- [ ] `[Write]` Raise an idiomatic error or return a typed result instead of magic sentinels (`-1`, `None`, `null`) when the language and API support it.
- [ ] `[Write]` Declare explicit parameter types, return types, and idiomatic error variants (specific exceptions, typed `Err*`, discriminated unions, `Result`) at public boundaries in typed projects. Defer to project conventions in untyped repos. Private helpers are exempt.
- [ ] `[Edit]` Do not change swallowed errors, broad catches, bare rethrows, sentinel returns, or untyped public boundaries. Report them under **Found, not changed**.
- [ ] `[Review-only]` Report error-handling and boundary-type issues as findings.

---

## 5. Area 2: Expressions

Target: each `if` compares at most two values.

- [ ] Extract an **explaining variable** for dense subexpressions (`username = line.split(':')[0].strip()`). **Behavior risk:** evaluates once at assignment. Skip if value changes or has side effects.
- [ ] Extract a **summary variable** for repeated conditions (`user_owns_doc = req.user.id == doc.owner_id`). **Behavior risk:** evaluates once. Skip if value changes or has side effects.
- [ ] Simplify negated conditions with De Morgan's laws (`!(exists && !locked)` → `!exists || locked`). **Behavior risk:** check short-circuit order, side effects, and overloaded operators.
- [ ] Remove short-circuit tricks (`assert(!(b = find(k)) || !b->full())` → `b = find(k); if (b) assert(!b->full())`).
- [ ] Solve the opposite when positive cases proliferate (`if other.end <= begin: return False`). **Behavior risk:** test equal endpoints and empty ranges (`begin < end`).
- [ ] Remove repeated lookups and strings with variables (e.g., repeated `$("#up" + id)` or class names).
- [ ] Split dense pipelines (`filter().map().reduce()`) or nested comprehensions into named steps or a plain loop (see `examples.md` §5). **Behavior risk:** check evaluation order, lazy vs. eager iteration, short-circuiting, exception timing, empty inputs, and falsy values.
- [ ] Replace nested `.then().catch()` chains in `async` code with `async`/`await` steps. **Behavior risk:** check evaluation order and exception timing.
- [ ] Keep `x = a || b || c` where idiomatic, but **Behavior risk:** `||`/`or` skip `0`, `""`, and `false`—use `??` or `is None` when those values are valid. Never replace explicit checks (`== ''`, `is None`, `== 0`) with truthiness checks (`if x`, `not x`) because truthiness also matches `0`, `False`, `[]`, and other empty values.

---

## 6. Area 2: Variables

- [ ] Inline single-use variables for clear expressions (`msg.viewed_at = now()`). **Behavior risk:** keep the variable if it captures a snapshot shared across uses.
- [ ] Return results immediately instead of storing them for later return.
- [ ] Replace `done` or `found` loop flags with `break`, `return`, or an extracted function for nested loops (see `examples.md` §6).
- [ ] Demote private class members used by only one or two methods to locals or parameters.
- [ ] Make methods that do not use instance state static or free functions (if not public or overridable).
- [ ] Move variable definitions down to just before first use. **Behavior risk:** move only plain values freely. Moving calls, I/O, or throwing code changes execution timing.
- [ ] Declare block-assigned variables in the nearest common scope, or handle them inside the block (Python, JavaScript).
- [ ] Narrow single-function global/module state to a closure, class, or module-private name.
- [ ] Declare JavaScript variables with `const` or `let` (prefer `const`).
- [ ] Prefer `const`, `final`, and immutable values for variables that do not change (check real language scope rules).
- [ ] Restructure variables assigned in many places so each gets its value once.
- [ ] Split any variable reused for two meanings into two named variables.

---

## 7. Area 3: Subproblems

- [ ] Write the function's high-level goal in one sentence.
- [ ] Check each line against that goal and group lines that solve a different, general problem.
- [ ] Extract each unrelated subproblem into a helper that does not know its caller's purpose (math/geometry, string slug/cleanup, formatting, file/config/cookie parsing, clumsy API glue like `url_safe_encrypt(obj)`).
- [ ] Keep helpers balanced: do not create single-use one-line wrapper chains that force jumping. Place new helpers near callers unless an existing module fits better.
- [ ] `[Write]` Keep tightly coupled types, validation, and logic cohesive in one file or adjacent files with shallow directory trees. Do not scatter one feature across `models/`, `validators/`, `services/`, `utils/`.
- [ ] `[Edit]` Do not reorganize existing directory trees. Report suggested directory moves under **Found, not changed**.
- [ ] `[Write]` Prefer named exports, explicit imports (no `import *` / `from x import *`), and avoid catch-all wildcard barrel files (e.g., `index.ts` re-exporting everything).
- [ ] `[Edit]` Do not convert existing `export default` or remove existing barrel re-exports. Report them under **Found, not changed**.

---

## 8. Area 3: One task at a time

- [ ] List every task in the block (even small ones like "parse input", "choose default", "update total").
- [ ] Separate tasks into distinct functions or blank-line-separated blocks (see `examples.md` §8). **Behavior risk:** do not reorder tasks if a later task depends on an earlier mutation or error order.
- [ ] Align branch structure directly with the plain-English description from step 2 of `SKILL.md`. Report design gaps before polishing if you cannot describe it clearly.

---

## 9. Area 3: Less code

- [ ] Omit unrequested features. When designing new code, question complex requirements for simpler equivalents. In a readability pass, suggest simpler requirements in the reviewer note instead of removing them.
- [ ] Reuse standard library helpers (`list(dict.fromkeys(items))` preserves order. `set(items)` does not). **Behavior risk:** check order, duplicates, encoding, numeric behavior, and errors.
- [ ] Reuse existing project helpers before writing new ones, after checking the contract matches.
- [ ] Remove code added and abandoned by the current task. Remove other dead code only with evidence. Search callers, reflection, config, and exports. Missing test coverage is not evidence.
- [ ] Avoid speculative abstractions (single-impl interfaces, stateless wrapper classes, trivial factories, simple strategy/plugin registries. See `examples.md` §9). Add an abstraction only at 3+ uses, 2+ implementations, or measurable failure of the simple form. A class is right when several operations share state. An interface is right when 2+ implementations exist, or when tests need a substitute at a real boundary (network, clock, file system). `[Write]` Do not create them. `[Edit]` Simplify only code added by this task. Report existing ones (removing a public interface or class is a public change).

---

## 10. Area 4: Tests

Treat unit tests as fast, standalone executable specs with clear Arrange, Act, and Assert phases. `[Write]` Co-locate unit tests when project conventions allow. `[Edit]` Do not move existing test files. Report suggested test-file moves under **Found, not changed**.

When scope contains tests, check every item below or state in the reviewer note why it does not apply.

- [ ] Separate Arrange, Act, and Assert phases with blank lines.
- [ ] Add a helper to fill irrelevant setup fields with fixed values.
- [ ] Replace copy-pasted cases with a one-line check helper using native data literals (`check_sort_filter([1, 2, -1, 3], [3, 2, 1])`), not custom string formats.
- [ ] Use framework equality assertions that print both values instead of plain `assert a == b`.
- [ ] Include input, expected, and actual values in custom failure messages.
- [ ] Use the simplest values that work (`-1`, `1, 2, 3`), not "loud" values (`-99998.7`, `123014`). Keep values that distinguish right from wrong behavior (e.g., equal boundaries).
- [ ] Split large multi-behavior tests into one small test per behavior (sort order, negatives, zero, duplicates, empty input).
- [ ] Generate large stress inputs in code instead of embedding them in source.
- [ ] Use descriptive test names (`test_sort_and_filter_removes_negatives`, not `test1`).
- [ ] Name asserting helpers `check_*`.
- [ ] Check that every expected value agrees with inputs and contract. Report wrong expected values instead of keeping or changing them silently.
- [ ] Check corner cases (empty, one item, duplicates, zero, boundaries, very large input) without weakening assertions or reducing coverage. Keep tests independent of run order and external state.

---

## 11. Testability signals

Report these signals in the reviewer note. Do not do a large redesign in a readability pass.

- [ ] Flag **global state** (tests must reset state. Side effects are hidden).
- [ ] Flag **many external dependencies** (heavy test setup. Risky failure modes).
- [ ] Flag **non-deterministic behavior** (time, random, threads causing flaky tests and races).
- [ ] `[Write]` Pass current time or random sources as parameters to keep code "clockless" and testable. `[Edit]` Suggest signature changes in the reviewer note instead of editing.
- [ ] Do not degrade real code solely for tests or chase 100% coverage on low-cost edge cases.
