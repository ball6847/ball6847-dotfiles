# Prevention and cleanup

Use this when the user wants slop removed or stopped, not just reported.

## Four review gates

Run these before reading the implementation:

1. No bare `except` or `except Exception` that swallows without context.
2. Every read-modify-write on shared state is atomic or locked.
3. Every unfamiliar API, config key, and dependency is verified against real docs or the registry.
4. Every authorization check is re-read for boolean logic and for values the client controls.

Each gate costs about a minute per diff. Findings that recur should become checks, not prose rules: an agent can skip an instruction but cannot merge past a failing programmatic check.

## Machine checks

- Python: enable `BLE001` (blind except) and `PLC0415` (import inside function) in Ruff; `pyflakes` for unused imports; `import-linter` contracts such as "utils must not import UI modules"; a short pre-commit script for file order.
- JS/TS: ESLint for unused imports, unsafe assertions, and naming; schema validation at fetch boundaries.
- Security: CodeQL or equivalent SAST, `npm audit`, `pip audit`, `govulncheck`, `cargo audit`, Dependabot.
- AI-specific: `npx aislop@latest scan --changes` for fixed-shape patterns.
- CI: flag test deletions, assertion-count reductions, lockfile changes, CI config changes, and rules-file changes. Pin third-party GitHub Actions to a commit SHA.
- Treat every `# noqa` / suppression as a review question, not a solution.

## Test quality

- A new test must fail on the main branch before the fix.
- Ask for a runnable "how to test" snippet that ends with what should be seen before and after.
- Assert an independently known value, not `sum(...)` copied from the implementation, not a mock of the unit under test.
- Add adversarial and negative cases the model did not generate: invalid input, expired token, malformed payload, boundary, concurrent access.
- Write authentication, authorization, validation, and crypto tests by hand.

## Repo hygiene

- Keep an `AGENTS.md` that routes to detailed docs instead of dumping rules; include a check that every path it lists still exists.
- Prefer small, focused modules and consistent nearby names so an agent finds existing helpers by meaning. Give it semantic search or a codebase index if available.
- Keep PRs to one change a reviewer can hold in their head and revert on its own. Use CODEOWNERS for sensitive files.
- Require a human owner for every AI-assisted change; record tool and model if the team wants provenance.

## Review prompt

```
Review this change against the whole repo, not just the diff.
- For each new function, search the repo for one that already does the same job.
- For each comment, check that what it claims is true.
- For each try/except, say how the code inside could fail. If it can't, remove the except.
- List the constants and helpers that are used only once.
- For each fix, say whether it's where the problem starts or where it showed up.
```

## Quick triage without being technical

Open three random files and read the first 50 lines of each. Ask:

- What fraction would I delete without changing behavior? More than 20% means slop.
- Pick one function: why does it exist and who calls it? If nobody can answer in one sentence, it is slop.
- Open its test: does it exercise the real function or only mocks?

## Cleanup order

1. Delete dead guards, single-use constants that add nothing, and wrappers that only reword an error. Most of the time nothing breaks.
2. Rewrite the worst file from scratch with a clear mental model, often the auth file.
3. If fixing review comments would touch most of the diff, split the change or start over; cleanup is slower than a smaller, clearer request.
4. When the same finding keeps coming up, turn it into a lint, CI check, or skill entry, then verify after the next model release that it still earns its place.
