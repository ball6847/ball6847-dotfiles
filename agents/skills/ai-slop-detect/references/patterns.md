# Slop pattern catalog

Named patterns with minimal illustrations. Use the names in the report so a contributor has something concrete to fix.

## P1 — block merge

- **Swallowed exception**: `catch (e) { console.error(e); return [] }` reads as "no invoices" during an outage. Rethrow with context or return a typed failure.
- **Catch-and-rethrow with no context**: `except Exception as e: raise e` changes nothing and invites the next edit to swallow.
- **Triple fallback / universal fallback**: three `try` blocks ending in `null`/`[]`/`""`; a 401, a parse bug, and a slow network become the same path. Keep only the recoverable branch and mark degraded data as stale.
- **Retry without a budget**: `while True` with no timeout, cap, backoff, or jitter; add an idempotency key if a request can arrive twice.
- **Race condition blind spot**: `u = db.get(id); u.credits += n; db.save(u)` loses an update under concurrent requests. Use `UPDATE t SET credits = credits + ? WHERE id = ?`.
- **Security non-check**: `if user.is_owner or user.is_member` grants members owner access; checks against the wrong field or a client-supplied value.
- **Confident hallucination**: a plausible method that does not exist, or a config key the library silently ignores. Most common with smaller libraries. Verify against real docs.
- **Hallucinated dependency**: an invented or typo-squatted package name. Check registry, repository, maintainers, age, license before install.
- **Outdated dependency**: a version current at training time with known CVEs since. Run `npm audit`, `pip audit`, `govulncheck`, `cargo audit`.
- **Type-system escape hatch**: `as User`, `as unknown as User`, `any` make any payload compile. Parse at the boundary with a schema.
- **Injection family**: SQL injection, XSS, log injection, insecure deserialization, weak crypto. AI code fails XSS defense especially often.
- **Test fabrication**: `.skip`, deletion, weakened assertion, asserting the mock rather than the function, tautological expected value, or a huge snapshot approved by scrolling.
- **Out-of-scope edits**: lockfiles, CI config, unrelated tests, formatting, `AGENTS.md`/`CLAUDE.md`/`.cursorrules` changes the request never mentioned. Review anchoring on the PR description misses these.
- **Prompt injection in the loop**: issue bodies, PR comments, README, changelogs, error traces, web pages, MCP tool descriptions. Bidi overrides (U+202A–U+202E, U+2066–U+2069) and zero-width characters (U+200B–U+200D, U+FEFF) hide instructions. Roll back and start a fresh session after an untrusted fetch; do not try to prompt a poisoned session back on course.
- **Excessive agency**: auto-accept mode, `--dangerously-skip-permissions`, full developer credentials, unrestricted egress. Sandbox and use ephemeral scoped credentials.

## P2 — fix this sprint

- **Near-duplicate implementation**: writing a helper that already exists elsewhere in the repo, often with dropped edge cases. The single most common form.
- **Thin wrapper**: `formatDateHelper()` that only calls `formatDate()`; one more name to learn and one more hop.
- **Over-abstraction**: factory/strategy/interface with exactly one implementation; a maintenance tax with no payoff.
- **Config cargo cult / phantom feature**: a flag with one read site, one default, no write site and no UI. Inline the default.
- **Defensive coat of paint**: 18 guard clauses in a 30-line function called from one place with a guaranteed non-empty string.
- **Impossible-state check**: `if (!status)` when the type is `"active" | "paused"`; a fallback hides a missing third state instead of failing compilation.
- **Boolean blindness**: `exportReport(report, true, false, true)`; two swapped booleans still type-check. Use a named options type.
- **Oversized orchestration**: parsing, validation, persistence, billing, email, and response formatting in one handler.
- **Pattern drift / wrong era**: blocking I/O in an async service, deprecated APIs, class-based views in a function-based codebase.
- **Fix at the symptom**: `.strip()` added at every caller instead of fixing the helper once; editing a test's expected value to match wrong output.
- **Drive-by rewrite**: a one-line fix bundled with a rename, a type change, and unrequested new semantics.
- **Single-use constant**: a module-level constant referenced exactly once; keep it inline until a second caller exists.
- **Import chaos**: unused imports, imports buried in functions, stale deprecated module paths.
- **Dead approach residue**: abandoned helper, `console.log("called", id)`, commented-out corpse.
- **Validate everywhere**: the same email rule in the handler and the repository; change one and the copies drift.

## P3 — style only

- **Narrative comment**: `# Initialize the counter` above `count = 0`. Doubles the diff and buries the one comment worth keeping.
- **Comment says what, not why**: docstring repeating the function name; comment repeating the constant name. Keep only constraints, workarounds, and the reason behind a number.
- **Decoration**: `// ================`, `/* IMPORTANT: do not modify */`, emoji in comments or folder names.
- **Narrative variable name**: `theResultOfTheUserLookupAfterValidation`; average name length over 25 characters. Opposite failure: `data`, `result`, `handler`.
- **Magic number garden**: `timeout=37`, `range(0, 256)`, `sleep(1.5)` with no source.
- **Suspiciously perfect formatting**: identical structure in every function, no dead imports, no leftovers. A weak signal because humans write clean code too.

## Process tells

- PRs of 1,000–2,000 lines; a reviewer who cannot explain a function in one sentence.
- Producer comprehension gap: the author cannot say what their own code does.
- "Death loops" of confident-but-wrong fixes; hallucinated external service then mocked out, producing a fictional integration.
- Code and tests generated from the same prompt, so tests confirm the model's assumptions instead of the requirement.
- Slop snowball: an agent copies slop it reads into the next change.
