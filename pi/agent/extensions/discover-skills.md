# `discover_skills` — smarter proposal

Status: proposal, not implemented
Tool: [discover-skills.ts](discover-skills.ts#L75)
Related: [strip-skills.ts](strip-skills.ts) — removes the skill listing from the system prompt

## Problem

1. Exact-name lookup only — does `byName.get(name)`. The model must already know the exact, case-sensitive name.
2. No discoverable catalog — `strip-skills` empties `systemPromptOptions.skills`, so the model never sees names or descriptions. The only discovery path requires knowing what to look for. Dead end.
3. Useless miss — `not found` returns no suggestion and no catalog fallback.
4. No discovery parity — only `cwd`-level skill dirs are checked. Pi itself walks ancestors to the repo root; settings/package skill paths are missing too.
5. Wasteful + silent — every call rescans disk, and the bare `catch {}` hides malformed `SKILL.md` files. Shadowed duplicate names are also dropped silently.

## Goal

Make `discover_skills` the on-demand replacement for the stripped prompt listing: the model describes the task, gets ranked candidates with reasons, and can inline the chosen `SKILL.md` in one call.

## Proposed API

```ts
discover_skills({
  query?: string,              // "extract tables from a PDF"
  names?: string[],            // exact lookup, unchanged behaviour
  limit?: number,              // default 5, clamped 1..20
  include?: "path" | "full",   // "full" inlines the top hit's SKILL.md
})
// details: { results: [{ name, score, why, description, path, baseDir, scope }],
//            searched, warnings, cacheHit }
```

- All params optional (`Type.Optional`); `{}` → list mode. Calls passing only `names` behave exactly as today — backward compatible.
- `names` + `query` together: exact results for each name first, then top query hits excluding already-listed names, truncated to `limit`. Either alone behaves as its own mode.
- Blank/whitespace `query` ≡ omitted (list mode, not zero-results).
- One ranking pass feeds both contracts: text `content` for the TUI, `details` for machine use.

### Result UX (text vs details)

- Ranked mode, one line per hit: `1. playwright-ci (project, score 23) — run Playwright tests in CI [matched: playwright, ci] -> /path/SKILL.md`. Truncate `description` to ~160 chars.
- List mode: `name (scope) — description`, one row per skill, no scores.
- `include: "full"`: appends only the top hit's `SKILL.md` body, capped at 8 KB with a `…[truncated, read <path> for rest]` marker — bounds the token cost of a careless `limit: 20`.
- Every text response ends with `Searched: …` (as today) plus a `Warnings: (n)` line showing at most the first 10; the full list stays in `details.warnings`.
- `details.cacheHit: boolean` makes the cache observable (see acceptance check 8).

## Scoring (Phase 1)

Local, deterministic, no embeddings, no network, no API cost — ~71 skills today, this is plenty. The whole scorer is ~40 lines; the golden set (acceptance check 10) guards every tweak.

1. Tokenise: lowercase, split on `[^a-z0-9]+`, drop a fixed stopword list (`a, an, the, of, for, to, in, on, and, or, with, how, do`), drop duplicates. Name tokens come from splitting `name` on `-`, plus the full name as one token.
2. Per distinct query token, first matching rule wins (no double counting):
   - token equals a name token, or the de-hyphenated query equals the name: **+10** (`why: name:<token>`)
   - token is a substring of the name or vice versa: **+4** (`why: name~<token>`)
   - token equals a description token: **+3** (`why: desc:<token>`)
   - token is a substring of the description: **+1** (`why: desc~<token>`)
3. Drop zero-score skills. Sort by score desc, then project-before-global, then name asc. Apply `limit`. Cap `why` at 5 entries.

Near-miss suggest (exact-mode misses only): case-insensitive substring matches first, else Levenshtein ≤ 2 on the name (inline ~15-line implementation, no dependency), top 3. Rendered as `playwright -> not found; did you mean: playwright-cli, playwright-core?`, omitted when nothing is close.

## Caching + discovery parity

- Ancestor walk: for each project root kind (`.agents/skills`, `<agentDir>/skills` per current `searchRoots`), walk from `cwd` up to the git root (`git rev-parse --show-toplevel`; cwd-only fallback when git fails). Nearest-first, so first-wins matches Pi's documented collision rule ("Name collisions keep the first discovered skill"). Keep `loadSkillsFromDir` as the loader so frontmatter/gitignore/layout rules stay identical to startup.
- Cache: module-level `Map` keyed by `cwd` → `{ byName, searched, warnings, dirMtimes }`. No file watchers (extension guidance forbids background resources from the factory). Each call stats the known skill dirs and rescans only on mtime change, otherwise `cacheHit: true`. Clear on `session_shutdown` with `reason: "reload"` and on `resources_discover` with `reason: "reload"` — both are verified lifecycle events, so this is the `/reload` invalidation with no new hook needed.

## Diagnostics (replaces the silent `catch {}`)

- `loadRoot` records instead of swallowing: `{ path, reason }` for unreadable/malformed `SKILL.md`.
- `searchSkills` records shadowed duplicates: `{ name, kept: { path, scope }, shadowed: path }`.
- Both land in `details.warnings`; text shows only the count + first 10. Warnings are computed at rescan time and cached with the results — zero per-call cost on cache hits.

## Token / trust guards

- `include: "full"` caps at 8 KB with an explicit truncation marker + path fallback; default stays path-only; list mode never inlines.
- Inlined `SKILL.md` is untrusted third-party prompt input (project skills are already gated by project trust) — no new trust UI. The cap plus top-hit-only rule is the mitigation. Keep `scope` on every rendered line so the model can weight project vs global accordingly.

## Build order

### 1. `query` mode + scoring + result UX (~45 min)

- Optional params + validation (§API); one ranking pass feeding text + `details`.
- Keep exact `names` behaviour byte-identical for `names`-only callers.

### 2. Fuzzy fallback + list mode + warnings (~30 min)

- Near-miss suggest, blank-query list mode, `warnings[]` envelope. (Warnings move here from "later" — the `catch {}` fix is cheap once `loadRoot` returns reasons.)

### 3. Ancestor walk + cache + `include: "full"` (~30 min)

- Nearest-first walk, mtime cache with reload-clear, top-hit-only full inline with cap.

### 4. Later, only with measurement

- Context boost (`go.mod` → `golang-*`): ship only if the golden set shows misses it would fix.
- Proactive `before_agent_start` injection: costs prompt tokens on every turn while `strip-skills` deliberately pays none — needs a context-cost justification first, not a default.

## Acceptance checks

1. `names: ["playwright-cli"]` → same result as today, project-before-global.
2. `query: "playwright test failing in CI"` → `playwright-ci` in the top 3, with `why` naming the matched terms.
3. `query: "review Go error handling"` → `golang-error-handling` in the top 3.
4. `names: ["playwright"]` (near miss) → suggests `playwright-cli` / `playwright-core`, not bare `not found`.
5. `{}` (and blank-query) → catalog lists every discoverable skill with its description.
6. `include: "full"` → top hit's `SKILL.md` content returned inline capped at 8 KB with truncation marker; default remains path-only.
7. Skill in a parent `.agents/skills/` (above `cwd`, below git root) is found.
8. Second identical call → `details.cacheHit: true`; skill added on disk → found on next call (mtime rescan).
9. Shadowed duplicate + malformed `SKILL.md` → present in `details.warnings` with paths, absent from ranked results.
10. `queries.json` golden set (~10 query→expected pairs) passes top-3 hit rate 100%; rerun after any scoring tweak.

## Open questions

1. Settings/package-resolved skill paths: is there a runtime accessor for the merged skill dirs (incl. `resources_discover` contributions), or does parity stop at the ancestor walk? If none, the ancestor walk plus the four current roots is the documented scope.
2. Is 8 KB the right `full` cap, and should `full` force `limit: 1` server-side regardless of what the model passes?
3. Does the golden set actually need the context boost, or does token scoring already cover it? Don't build step 4 on intuition.

## Non-goals

- No embeddings or LLM re-ranking in Phases 1–3. Add only if local scoring demonstrably misses (the golden set is the judge).
- No change to `strip-skills.ts` behaviour; the catalog stays out of every prompt and is fetched on demand.
- No file watchers or background timers for invalidation — mtime check per call plus reload-clear is the whole mechanism.
