# Readability Checklist

Use this file with `SKILL.md`. Each section matches one area. Each check gives a symptom to find and a fix. The examples are short and use several languages. The principles apply to all languages.

The checks are candidates, not mandatory rewrites. Apply a check only when it reduces the reviewer's work and keeps behavior the same. Lines marked **Behavior risk** name the ways that the edit can change behavior.

## Contents

1. Area 1: Names
2. Area 1: Comments
3. Area 1: Layout
4. Area 2: Control flow and error handling
5. Area 2: Expressions
6. Area 2: Variables
7. Area 3: Subproblems
8. Area 3: One task at a time
9. Area 3: Plain-English design
10. Area 3: Less code
11. Area 4: Tests
12. Testability signals

---

## 1. Area 1: Names

Think of a name as a very small comment. The reader sees it at every use.

| Symptom | Fix | Example |
|---|---|---|
| Vague verb (`get`, `do`, `handle`, `process`) | Use the specific action | `get_report()` → `download_report()` or `build_report()` |
| Vague noun (`size`, `data`, `info`, `value`) | Say which quantity or thing | `tree.size()` → `tree.node_count()` or `tree.height()` |
| Empty name (`tmp`, `retval`, `res`, `foo`) | Name the content or purpose | `retval += x * x` → `sum_of_squares += x * x` |
| `tmp` holds a long-lived or important value | Name the value | `tmp = name + phone` → `contact_line = name + phone` |
| Nested loops with `i`, `j`, `k` | Use index names that match the collections | `teams[ti].players[pi]` |
| Abstract name | Use a concrete name that says what the code does | `server_can_start()` → `can_listen_on_port()` |
| Flag named after a situation | Name the effect. Use two flags for two effects | `--dev_mode` → `--verbose_logging`, `--use_local_db` |
| Number without unit | Add the unit | `delay` → `delay_secs`, `limit` → `max_kbps`, `angle` → `degrees_cw` |
| Value in a dangerous state | Add the state | `password` → `plaintext_password`, `url` → `untrusted_url`, `body` → `escaped_body` |
| Project-only abbreviation | Spell it out | `BEMgr` → `BackendManager` |
| Extra words | Remove them | `convert_to_string()` → `to_string()` |
| Mixed case style | Follow the project convention for each kind of name | Classes, constants, members, and locals each have one style |
| Unexplained literal | Give it a named constant | `if age > 7:` → `if age_days > DAYS_IN_WEEK:`. Keep `0`, `1`, `""` inline. |

Read the implementation before you choose a name. A name must describe what the code does, not what the name suggests. Do not label a value `safe`, `escaped`, or `trusted` unless the transformation gives that guarantee. Match name length to scope. Use short names for small scopes and longer names for wide scopes. Use only abbreviations that a new teammate knows.

Before you rename, decide if the name is public or private by the language convention (see Public and Private Names in `SKILL.md`). Rename private names and locals freely. Keep public names and public keyword-parameter names unless the user gives permission.

### Names that can be misread

Ask: "What other meaning can a reader take from this name?"

| Ambiguous | Problem | Better |
|---|---|---|
| `filter(cond)` | Keep or remove? | `select(cond)` / `exclude(cond)` |
| `clip(text, length)` | Remove `length` chars, or cut to `length`? Bytes or chars? | `truncate(text, max_chars)` |
| `LIMIT = 10` | Is 10 allowed? | `MAX_ITEMS = 10` |
| `range(start, stop)` | Is `stop` included? | Inclusive: `first`/`last`. Half-open: `begin`/`end` |
| `read_password` | Must read, or was read? | `needs_password` / `is_authenticated` |
| `space_left()` | Number or boolean? | `has_space_left()` |
| `disable_cache = False` | Double negative | `use_cache = True` |
| `get_mean()` that loops over all data | Callers expect a cheap accessor | `compute_mean()` |
| `count()` used as a verb | Noun or verb? | `add(count)` / `record_event()` |

Keep standard library names and framework idioms. `list.filter()` in JavaScript or `filter()` in Python is clear to readers of that language. Fix names in your own code, not in established APIs. If a name cannot remove the ambiguity, state the boundary in a comment.

---

## 2. Area 1: Comments

A comment gives the reader what the writer knew and the code does not show.

### Delete

- Comments that repeat the code: `// Constructor`, `# increment i`.
- Comments that repeat the function signature in sentence form.
- Comments that excuse a bad name. Rename instead.
  - Before: `// Releases the handle. Does not change the registry.` above `delete_registry(key)`
  - After: `release_registry_handle(key)` with no comment.
- Commented-out code. Version control keeps it.
- Journal comments: `// 2024-01-05: changed by John`. Version control keeps them.

### Add

| Kind | When | Example |
|---|---|---|
| Director commentary | You made a non-obvious choice | `# Use a sorted list here. The keys arrive in order, so inserts are cheap.` |
| Known limit | A reader may think it is a bug | `// This heuristic misses some words. Full accuracy costs too much.` |
| Flaw marker | Work is not finished | `// TODO: support PNG. Only JPEG works now.` |
| Constant story | The value has a reason or a tolerance | `WORKERS = 8  # Any value >= 2 * CPU count works.` |
| Surprise | A reader will ask "why not the obvious way?" | `// Swap with an empty vector to release memory. clear() keeps it.` |
| Caller trap | A call is slow, blocks, or fails in an unusual way | `// Calls an external mail service. Can block for 60 seconds.` |
| Big picture | File or class purpose is not clear from the code | `// Glue between business rules and the database. App code must not call this directly.` |
| Block summary | A long function has distinct steps | `# Find items that customers bought for themselves.` |

Comment the what, the why, or the how. Pick whichever one helps the reader most.

Write only facts that you can verify from the code, the tests, the commit history, or the user. Do not invent a history, a benchmark result, a performance claim, or a guarantee. If you do not know why a constant has its value, do not write a reason. Report the question in the reviewer note.

Correct a stale comment only when evidence shows the intended behavior.

### Make precise and compact

| Problem | Fix |
|---|---|
| Three lines that describe a mapping | `// category_id -> (score, weight)` |
| Unclear pronoun | `// Check if the data is too big before you insert the data into the cache.` |
| Loose sentence | `# Give higher priority to URLs that were not crawled before.` |
| Unclear behavior | `// Count the '\n' bytes in the file.` instead of `// Count lines.` |
| Abstract rule | Add one example with corner cases: `// strip("abba/a/ba", "ab") returns "/a/"` |
| Comment describes mechanics | State intent: `// Show prices from highest to lowest.` A wrong loop direction now conflicts with the comment, so the reader sees the bug. |
| Unclear literal arguments | Use keyword arguments, or `connect(/* timeout_ms= */ 10, /* use_tls= */ false)`. Put the label before the value. |
| Long explanation of a known pattern | Use the pattern name: `// Cache layer in front of the database.` |

If you cannot start a comment, write the first thought. Then replace each vague phrase with a specific one.

---

## 3. Area 1: Layout

- Similar calls have the same line breaks and shape.
- Use column alignment for tables of similar lines, when the project and its formatter allow it. Alignment makes typos easy to see. Do not realign existing lines only for style. The whitespace diff hides the real change.
- Move repeated parameter comments into one header comment above a table of calls.
- When test calls repeat setup, add a helper so each line shows only the data that changes. Example: `check_full_name("Doug Adams", "Mr. Douglas Adams", "")`.
- Use one order for the same fields everywhere (form order, importance, or alphabetical).
- Group declarations by purpose with a short header comment for each group.
- Split long functions into paragraphs with blank lines. A one-line summary comment per paragraph helps if the steps are not obvious.

---

## 4. Area 2: Control flow and error handling

| Symptom | Fix |
|---|---|
| `if (10 <= length)` | `if (length >= 10)`. Changing value on the left, stable value on the right. |
| `if (!x) { ... } else { ... }` with an important positive case | Put the positive or interesting case first |
| Ternary with calculations in each branch | Use `if/else` |
| `do { } while (cond)` | In new code, prefer `while (cond) { }`. **Behavior risk:** a `do/while` always runs the body once, and `continue` jumps to the condition. Convert only if the first run and `continue` behavior stay the same. |
| Nested `if` blocks that alternate success and failure | Handle each failure first with a guard clause and `return`. **Behavior risk:** check that cleanup, logging, and shared final steps still run on every path. |
| Nested `if` inside a loop | `if (bad) continue;` at the top of the loop body |
| Nesting deeper than 3 levels | Guard clauses first. If the inner block still nests, extract it into a function with a clear name. |
| `if`/`else if` chain with more than 5 branches that maps input to a value | Lookup table: `STATUS = {"A": "Active", "P": "Pending"}` then `STATUS.get(code, "Unknown")`. **Behavior risk:** keep the same default, and do not use `\|\|` when a mapped value can be falsy. |
| Several `goto` targets, or an upward `goto` | Use structured loops and functions |
| Much hidden flow (callbacks, threads, exceptions, virtual calls) | Limit hidden flow to the places that need it. Comment where execution goes. Do not remove a callback, exception, or concurrency that the code needs only to make the flow look linear. |

Before:

```python
if user_ok:
    if not perm_ok:
        reply.error("no permission")
        return
    reply.ok()
else:
    reply.error(user_err)
```

After:

```python
if not user_ok:
    reply.error(user_err)
    return
if not perm_ok:
    reply.error("no permission")
    return
reply.ok()
```

In the example, the guard-clause version has the same paths. The original calls `reply.ok()` only when both checks pass, and so does the new version. Do this comparison for every guard-clause edit.

When you add code to an existing function, read the whole function again. Do not only check that the diff looks clean.

### Error handling

Error paths are control flow. Unclear error handling hides failures and makes stack traces hard to read.

| Symptom | Fix (Write mode) |
|---|---|
| Broad `try` block that wraps setup or post-processing | Wrap only the call that can fail |
| Broad catch (`except Exception`, `catch (e)`) or swallowed error | Catch specific errors and handle or propagate them |
| Rethrow or error message without context | Chain the original error and include the operation or input context (for example, file path or ID) |
| Magic sentinel return (`-1`, `None`, `null`) on failure | Raise an idiomatic error or return a typed result when the language and API support it |

Before:

```python
try:
    raw = Path(config_path).read_text()
    data = json.loads(raw)
    timeout = data["api"]["timeout_ms"]
    return int(timeout)
except Exception:
    return -1
```

After (Write mode):

```python
try:
    raw = Path(config_path).read_text()
except OSError as err:
    raise FileNotFoundError(f"Cannot read config file {config_path}") from err

try:
    data = json.loads(raw)
except json.JSONDecodeError as err:
    raise ValueError(f"Invalid JSON in {config_path}") from err
```

**Mode rule and behavior risk:** Apply these rules in **Write mode** for new code. In **Edit mode**, do not change swallowed errors, overly broad catches, bare rethrows, or sentinel returns. Changing them changes runtime error behavior. Report them under **Found, not changed** in the reviewer note. In **Review-only mode**, report them as findings.

---

## 5. Area 2: Expressions

People hold about three or four things in mind at once. Keep each expression below that limit.

| Technique | Before | After |
|---|---|---|
| Explaining variable | `if line.split(':')[0].strip() == "root":` | `username = line.split(':')[0].strip()` then `if username == "root":` |
| Summary variable | `if req.user.id == doc.owner_id:` (used several times) | `user_owns_doc = req.user.id == doc.owner_id` |
| De Morgan's laws | `if (!(exists && !locked))` | `if (!exists \|\| locked)` |
| No short-circuit tricks | `assert(!(b = find(k)) \|\| !b->full());` | `b = find(k);` then `if (b) assert(!b->full());` |
| Solve the opposite | Many overlap cases | `if other.end <= begin: return False` / `if other.begin >= end: return False` / `return True` |
| Remove repetition | Six copies of `$("#up" + id)` and a misspelled class name | Variables for each repeated element and the class name |
| Split dense pipeline | `items.filter(...).map(...).reduce(...)` or nested comprehension | Named intermediate steps or a plain loop |
| Replace mixed promise chain | Nested `.then().catch()` in an `async` codebase | `async`/`await` with explicit steps |

Before:

```javascript
const total = orders
  .filter(o => o && o.status === 'paid')
  .map(o => o.items.filter(i => i.qty > 0).reduce((a, i) => a + i.qty * i.price, 0))
  .reduce((a, b) => a + b, 0);
```

After:

```javascript
const paidOrders = orders.filter(order => order && order.status === 'paid');
let total = 0;
for (const order of paidOrders) {
  for (const item of order.items) {
    if (item.qty > 0) {
      total += item.qty * item.price;
    }
  }
}
```

Keep the idiom `x = a || b || c` (first truthy value) where the language and team use it. **Behavior risk:** `||` and `or` skip `0`, `""`, and `false`. Use `??` or an explicit `is None` check when those values are valid. Do not replace an explicit check (`== ''`, `is None`, `== 0`) with a truthiness check (`if x`, `not x`). A truthiness check also matches `0`, `False`, `[]`, and other empty values.

**Behavior risk for each technique:**

- Explaining and summary variables evaluate the expression once, at the assignment. Do not use them if the value can change between uses, or if the expression has side effects.
- De Morgan's laws keep the truth value but can change which operand runs first. Check short-circuit order, side effects, and overloaded operators.
- "Solve the opposite" conditions often fail at boundaries. Test equal endpoints and empty inputs. The overlap check above assumes `begin < end`. An empty range needs a separate decision.
- Rewriting chained pipelines, comprehensions, or promise chains can change evaluation order, lazy vs. eager iteration, short-circuiting, and when an exception happens. Check empty inputs and falsy values.

Target: each `if` compares at most two values.

---

## 6. Area 2: Variables

| Symptom | Fix |
|---|---|
| Variable used once for a clear expression | Inline it: `msg.viewed_at = now()`. **Behavior risk:** keep the variable if it holds a snapshot that the code needs (for example, one timestamp shared by two writes). |
| Variable holds a result that the code uses later | Use the result at once and return |
| `done` or `found` flag in a loop | `break` or `return`. For nested loops, move the loop into a function. |
| Class member used by one or two methods | Make it a local variable or a parameter. Private members only. |
| Method does not use instance state | Make it static or a free function, if it is not part of a public or overridable interface |
| Variable defined at the top, used far below | Move the definition to just before its first use. **Behavior risk:** if the definition calls a function, does I/O, or can throw, the move changes when that happens. Move only plain values freely. |
| Variable assigned inside a block, used outside (Python, JavaScript) | Define it in the nearest common scope, or handle the value inside the block |
| Global or module state used by one function | Use a closure, a class, or a module-private name |
| JavaScript assignment without `let`/`const` | Declare it. Prefer `const`. |
| Mutable variable that does not change | Prefer `const`, `final`, and immutable values. Check the real scope rules of the language. |
| Variable assigned in many places | Restructure so each variable gets its value once |
| One variable reused for two meanings | Use two variables with two names |

Before:

```javascript
let found = false, i = 1, el = byId('in' + i);
while (el !== null) {
  if (el.value === '') { found = true; break; }
  i++; el = byId('in' + i);
}
if (found) el.value = v;
return el;
```

After:

```javascript
for (let i = 1; ; i++) {
  const el = byId('in' + i);
  if (el === null) return null;  // No empty input.
  if (el.value === '') {
    el.value = v;
    return el;
  }
}
```

---

## 7. Area 3: Subproblems

1. Write the high-level goal of the function in one sentence.
2. For each line, ask: does this line work directly for the goal?
3. Group the lines that solve a different, general problem.
4. Move each group into a function. The function does not know why it is called.

Common unrelated subproblems:

- Math or geometry (for example, distance between two coordinates).
- String clean-up (for example, convert a name to a URL slug).
- Pretty-print or format a structure.
- Read a whole file, parse a config string, read cookies.
- Glue for a clumsy API: serialize, encrypt, encode in one call (`url_safe_encrypt(obj)`).

Benefits: the caller reads at one level. The helper is easy to test and improve alone. Edge cases are easier to add to a small function.

Do not split too far. A chain of one-line wrappers, each called once, makes the reader jump for no gain. Keep a small function only if it has a clear name and hides real detail. Put a new helper near its caller unless an existing module is a better fit.

A function over 30 lines is a reason to look for subproblems, not a reason to split. A 40-line function that reads top to bottom as one task can stay as it is. Split it only when the parts have clear names and the caller reads better.

---

## 8. Area 3: One task at a time

1. List every task in the block. Tasks can be small: "parse the input", "choose a default", "update the total".
2. Separate the tasks into functions or into blocks.

Example: a vote changes a score.

- Before: one block parses old and new votes and updates the score with nested conditions.
- After: `vote_value(vote)` returns +1, -1, or 0. Then `score -= vote_value(old)` and `score += vote_value(new)`.

Example: a function reads several optional fields with defaults.

- Block 1: set every default.
- Block 2: try to read each field.
- Block 3: use the values.

Or write one helper per field that returns the value or the default. Both shapes work. Separation is the important part.

**Behavior risk:** do not reorder tasks if a later task depends on an earlier mutation, or if the order decides which error happens first.

---

## 9. Area 3: Plain-English design

1. Describe the code in simple sentences, as to a colleague.
2. Note the key words in the description.
3. Make the code follow the description.

Example. Description: "A user can see the page if the user is an admin, or if the user owns the current document. All other users get an error."

```php
if (is_admin_request()) {
    // authorized
} elseif ($document && $document['owner'] == $session_user) {
    // authorized
} else {
    return not_authorized();
}
```

The code has no negations and matches the description.

Apply the method again inside each helper. If a description does not mention the specific data, use general names in the helper (`iter1`, `t1`).

If you cannot describe the code in words, the design has a gap. Report it.

---

## 10. Area 3: Less code

- Do not add features that the task did not ask for.
- Question each requirement when you design new code. A simpler version of the problem often meets the real need. Example: a one-item cache gave most of the benefit of an LRU cache for repeated reads. In a readability pass, do not remove a requirement. Suggest it in the reviewer note.
- Use the standard library: `list(dict.fromkeys(items))` removes duplicates and keeps order. `set(items)` removes duplicates but does not keep order. **Behavior risk:** before you replace custom code with a library call, check order, duplicates, encoding, numeric behavior, and errors.
- Use existing project helpers before you write new ones. Check that the helper has the same contract.
- Delete code that the current task added and no longer uses. Delete other code only with evidence that nothing calls it. Search for callers, reflection, config, and public exports. Missing test coverage is not evidence.
- Do not add a dependency only for readability.
- A shell pipeline or a one-off script can replace a program that runs only once.

The minute/hour counter in the book shows how to split storage, time movement, and the public interface into separate classes. Use that split when the task needs separate responsibilities. Do not copy the book's sample code as production code. Changes to time precision, memory use, or performance need permission.

### Speculative abstraction

Agents often add structure that the task does not need. Add an abstraction only when the pattern appears 3 or more times, 2 or more implementations exist now, or the simple approach fails measurably.

| Pattern | Simpler form |
|---|---|
| Interface with one implementation | Use the class or function directly. Add the interface when a second implementation exists. |
| Class that wraps one stateless function | A function |
| Factory that only calls a constructor | Call the constructor, or a plain `create_x()` function |
| Strategy pattern for a fixed, simple choice | An `if` or a lookup table |
| Plugin or registry system for a fixed set of cases | Direct calls |

In Write mode, do not create these. In Edit mode, simplify them only in code that the current task added. For existing code, report them: removing a public interface or class is a public change.

A class is right when several operations share state. An interface is right when 2 or more implementations exist, or when tests need a substitute at a real boundary (network, clock, file system).

---

## 11. Area 4: Tests

Test code is documentation of how the real code behaves. Readable tests make people add more tests. When the scope contains test code, go through every item in this section. Apply each item, or state in the reviewer note why it does not apply.

| Problem | Fix |
|---|---|
| Long setup with irrelevant fields | Helper that fills irrelevant fields with fixed values |
| Each case needs copy and paste | One-line check helper: `check_sort_filter([1, 2, -1, 3], [3, 2, 1])`. Use native data literals, not a custom string format that needs a parser. |
| Plain `assert a == b` | Framework equality assertion that prints both values |
| Failure message without context | Custom message with input, expected, and actual values |
| "Loud" values (`-99998.7`, `123014`) | Simplest values that do the job (`-1`, `1, 2, 3`) |
| One large test for all behavior | One small test per behavior: sort order, negative values removed, zero, duplicates, empty input |
| Large stress input in the source | Generate it in code |
| Names like `test1` | `test_sort_and_filter_removes_negatives` |
| Helper asserts but has a neutral name | Name assert helpers `check_*` |

Check that each expected value agrees with the inputs and with the function's contract. A wrong expected value is a defect. Report it. Do not keep it silently, and do not change it silently.

Check the corner cases: empty input, one item, duplicates, zero, boundary values, very large input.

Do not reduce coverage when you simplify test values. Keep a value if it separates correct from incorrect behavior, such as an equal boundary. Do not weaken an assertion so that a readability edit passes. Keep tests independent of run order and external state.

---

## 12. Testability signals

If code is hard to test, the design is often hard to read. Report these signals in the reviewer note. Do not do a large redesign in a readability pass.

| Signal | Test problem | Design problem |
|---|---|---|
| Global state | Each test must reset state | Side effects are hard to see |
| Many external dependencies | Much setup per test | More failure modes. Changes are risky. |
| Non-deterministic behavior (time, random, threads) | Flaky tests | Race conditions. Bugs are hard to reproduce. |

Good signals: little internal state, one job per class or function, few dependencies, simple interfaces. In new code, pass the current time or random source as a parameter. This makes the code "clockless" and easy to test. For existing code, this is a signature change. Suggest it in the reviewer note.

Do not make the real code worse only to support tests. Do not chase 100% coverage when the remaining cases have a low cost of failure.
