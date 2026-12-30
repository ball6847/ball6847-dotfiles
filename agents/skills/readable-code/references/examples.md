# Readability Examples

This file is a required companion to `checklist.md`. Review both files together before applying readability edits.

Each section uses the same number and heading as `checklist.md`. This file omits sections with no multi-line examples or long comparison tables.

## Contents

1. Area 1: Names
4. Area 2: Control flow and error handling
5. Area 2: Expressions
6. Area 2: Variables
8. Area 3: One task at a time
9. Area 3: Less code

---

## 1. Area 1: Names

### Names that can be misread

Ask: "What other meaning can a reader take from this name?"

| Ambiguous | Problem | Better |
|---|---|---|
| `filter(cond)` | Keep or remove? | `select(cond)` / `exclude(cond)` |
| `clip(text, length)` | Remove `length` chars, or cut to `length`? Bytes or chars? | `truncate(text, max_chars)` |
| `LIMIT = 10` | Does the limit allow 10? | `MAX_ITEMS = 10` |
| `range(start, stop)` | Does the range include `stop`? | Inclusive: `first`/`last`. Half-open: `begin`/`end` |
| `read_password` | Must read, or already read? | `needs_password` / `is_authenticated` |
| `space_left()` | Number or boolean? | `has_space_left()` |
| `disable_cache = False` | Double negative | `use_cache = True` |
| `get_mean()` that loops over all data | Callers expect a cheap accessor | `compute_mean()` |
| `count()` used as a verb | Noun or verb? | `add(count)` / `record_event()` |

For example, `array.filter()` in JavaScript or `filter()` in Python is clear to readers of that language.

---

## 4. Area 2: Control flow and error handling

### Guard clauses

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

### Error handling and boundary types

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

After (`[Write]`):

```python
try:
    raw = Path(config_path).read_text()
except OSError as err:
    raise OSError(f"Cannot read config file {config_path}") from err

try:
    data = json.loads(raw)
except json.JSONDecodeError as err:
    raise ValueError(f"Invalid JSON in {config_path}") from err

try:
    timeout = data["api"]["timeout_ms"]
except (KeyError, TypeError) as err:
    raise ValueError(f"Missing api.timeout_ms in {config_path}") from err

return int(timeout)
```

---

## 5. Area 2: Expressions

### Split dense pipeline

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

---

## 6. Area 2: Variables

### Remove `done` or `found` flag in a loop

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

## 8. Area 3: One task at a time

### Vote score update

- Before: one block parses old and new votes and updates the score with nested conditions.
- After: `vote_value(vote)` returns +1, -1, or 0. Then `score -= vote_value(old)` and `score += vote_value(new)`.

### Optional fields with defaults

- Block 1: set every default.
- Block 2: try to read each field.
- Block 3: use the values.

Or write one helper per field that returns the value or the default. Both shapes work. Separation is the important part.

---

## 9. Area 3: Less code

### Speculative abstraction

See `checklist.md` §9 for the full threshold and mode rules.

| Pattern | Simpler form |
|---|---|
| Interface with one implementation | Use the class or function directly. Add the interface when a second implementation exists. |
| Class that wraps one stateless function | A function |
| Factory that only calls a constructor | Call the constructor, or a plain `create_x()` function |
| Strategy pattern for a fixed, simple choice | An `if` or a lookup table |
| Plugin or registry system for a fixed set of cases | Direct calls |
