---
name: deno-codebase-refactor
description: Apply unslop, no-comments, and readable-code skills across an entire Deno codebase using subagents grouped by architectural layer. Use when the user wants to clean up, refactor, or apply code quality skills to all files in a Deno project. Triggers on phrases like "apply unslop to all files", "clean up this Deno codebase", "refactor all files", "apply no-comments and readable-code", or mentions of any of the three skills (unslop, no-comments, readable-code) in the context of a codebase-wide pass.
---

# Deno Codebase Refactor

Orchestrates the `unslop`, `no-comments`, and `readable-code` skills across an entire Deno codebase using subagents grouped by architectural layer.

## When to use

- User wants to apply code quality skills to all files in a project
- User mentions `unslop`, `no-comments`, or `readable-code` in a codebase-wide context
- User says "clean up", "refactor", or "apply skills to all files" in a Deno project

## Prerequisites

The following skills must be available in the skill catalog:
- `unslop` — cuts AI tells (narration, filler, AI vocabulary)
- `no-comments` — removes comments from edited files
- `readable-code` — applies Boswell & Foucher readable code principles

## Workflow

### Phase 1: Analyze

1. Read `deno.json` to understand tasks, imports, and formatting config
2. Read `AGENTS.md` (if present) for project conventions
3. Map the directory structure — identify architectural layers:
   - `src/cmds/` — CLI command actions
   - `src/services/` — use-case orchestration
   - `src/adapters/` — concrete I/O implementations
   - `src/domain/` — pure business logic
   - `src/ports/` — interfaces
   - `src/libs/` — utilities
   - `src/testing/` — shared fakes
   - `src/integration/` — integration tests
4. Count test files and check test infrastructure (`src/testing/fakes.ts` or similar)
5. Check `list_sessions` for concurrent sessions before spawning subagents

### Phase 2: Plan

1. Group files by architectural layer
2. Propose a delegation plan to the user:
   - One subagent per layer (or grouped layers for smaller projects)
   - Each subagent applies all 3 skills (unslop, no-comments, readable-code) to its files
   - Identify foundational work (e.g., fakes refactor) that must happen first
3. Wait for user approval before spawning subagents

### Phase 3: Execute

For each group, spawn a subagent with `config_name: "general"` and detailed instructions in the `message` field:

```
Apply the unslop, no-comments, and readable-code skills to all TypeScript files in [layer].

Specifically:
- Load and apply the unslop skill: remove AI narration, filler, AI vocabulary
- Load and apply the no-comments skill: remove comments from edited files
- Load and apply the readable-code skill: improve naming, reduce nesting, extract complex conditionals

Constraints:
- Follow project conventions from AGENTS.md and deno.json
- Do not change business logic — only readability and comment removal
- Use tabs, double quotes, 200-char line width (from deno.json)
- Preserve Result<T, AppError> error handling patterns
- Do not introduce try/catch in application code

Report back:
- Files changed and what was removed/changed
- Any architectural violations spotted (e.g., cmds importing adapters, services using Deno.Command)
- Any issues that need follow-up fixes
```

**Rules for subagent spawning:**
- Use unique agent names — names are permanent and cannot be reused after interrupt
- Use `config_name: "general"` with all instructions in the `message` field (not both `config_name` and `instructions`)
- Check `list_sessions` before spawning to avoid concurrent file edits
- Spawn groups in parallel when they don't depend on each other

### Phase 4: Fix

After all subagents complete:

1. Collect all flagged issues from subagent reports
2. Categorize: architectural violations, renames needing call-site updates, singleton removal, missing fakes, etc.
3. Fix issues — may require additional subagents or direct edits:
   - Create missing ports/adapters (e.g., `EditorPort` + `DenoEditor`)
   - Remove singletons, inject dependencies instead
   - Rename fields/types and update ALL call sites (grep before committing)
   - Replace string-based error matching with `AppErrorCode` comparisons
   - Add missing fakes for new ports
4. If fakes need restructuring (e.g., splitting a god-file into per-port modules):
   - Keep a re-export barrel at the old path so existing imports don't break
   - Add new fakes to the new structure

### Phase 5: Verify

Run ALL quality gates:

```bash
deno fmt          # apply formatting
deno check main.ts  # type check entry point
deno lint         # lint all files
deno task test    # run full test suite (NOT bare `deno test` — needs -A flag)
```

All must pass before committing. If tests fail:
- Check if failures are pre-existing (stash changes, run tests, compare)
- Grep for missed rename call sites
- Check for `WM_CONCURRENCY` or other env var leakage

### Phase 6: Commit

```bash
git add -A
git commit -m "refactor: apply unslop, no-comments, and readable-code skills across codebase"
```

## Deno-Specific Knowledge

### Commands

| Command | Purpose |
|---------|---------|
| `deno task test` | Run tests with `-A` permissions (from deno.json) |
| `deno test` | Bare — FAILS without permission flags |
| `deno check main.ts` | Type-check entry point |
| `deno lint` | Lint all files |
| `deno fmt` | Format all files |

### Architectural patterns to detect

- **Layer violation**: cmd importing concrete adapter (should go through service/port)
- **Layer violation**: service using `Deno.Command` or raw FS (should use ports)
- **Singleton**: global instance instead of constructor injection
- **Error handling**: `try/catch` in application code (should use `Result`)
- **Error handling**: string matching on error messages (should use error codes)

### Testing patterns

- Fakes over mocks — inject fake port implementations
- Collocated `*_test.ts` files (Deno convention)
- Split god-file fakes into per-port modules under `testing/fakes/`
- Keep re-export barrel at old path for backwards compatibility
- Replace fragile `failNext` string pattern with per-method failure queues

## Examples

**Input:** "Apply unslop, no-comments, and readable-code to all files in this project"

**Output:** Executes Phases 1-6, spawning subagents per architectural layer, fixing flagged issues, running quality gates, and committing.

**Input:** "Clean up this Deno codebase"

**Output:** Same as above — detects it's a Deno project, proposes the delegation plan, executes.
