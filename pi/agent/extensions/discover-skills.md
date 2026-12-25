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
  query?: string,              // "extract tables from a PDF", max 500 chars (over → validation error with length)
  names?: string[],            // exact lookup, unchanged behaviour
  limit?: number,              // default 5, clamped 1..20 (query-fill only; exact names never truncated)
  include?: "path" | "full",   // "full" inlines one SKILL.md: includeName if given and in results, else rank #1
  includeName?: string,        // must be in this call's results, else validation error naming the valid hits
  refresh?: boolean,           // default false; true forces rescan, reports cacheHit: false
})
// details: { version: 1, kind: "exact" | "ranked" | "list" | "miss",
//            results: [{ name, score, why, matches: [{ field: "name" | "desc", kind: "exact" | "substr", token }],
//                        description, path, baseDir, scope }],
//            searched, warnings, cacheHit }
```

- All params optional (`Type.Optional`); `{}` → list mode. Calls passing only `names` behave exactly as today — backward compatible.
- `names` + `query` together: exact results for each name first (never truncated — explicit intent), then query-fill excluding already-listed names, fill capped so query-hits ≤ `limit`. Either alone behaves as its own mode.
- Cap `names` at 20 with a validation error stating the received count — one result row per name makes a 100-name call a token bomb.
- Blank/whitespace `query`, or a query that tokenizes to zero tokens (all stopwords / punctuation-only, e.g. `how to`), ≡ omitted → list mode with a one-line `No searchable terms in query; showing full catalog.` note. Zero-results here would teach "no such skill exists"; list mode teaches the catalog.
- One ranking pass feeds all three surfaces: text `content` for the TUI, `why` as the rendered match string (≤5 entries), `matches` as its machine-readable source in `details`. `version: 1` + `kind` let future contract changes be detected without string-sniffing.

### Tool description (the only affordance left)

Post-`strip-skills` the model never sees a catalog, so the tool `description` is the entire discovery affordance — today's text only describes exact-name lookup and actively teaches the dead end. Rewrite it to teach query formulation, e.g. "Describe the task as a `query` ('review Go error handling') to get ranked skills with reasons; use `names` only when you already know exact skill names; call with `{}` to list the catalog." Keep it concise — it ships with every tool declaration.

### Result UX (text vs details)

- Ranked mode, one line per hit: `1. playwright-ci (project, score 23) — run Playwright tests in CI [matched: playwright, ci] -> /path/SKILL.md`. Truncate `description` to ~160 chars.
- List mode: `name (scope) — description`, one row per skill, no scores.
- `include: "full"`: appends one `SKILL.md` body — the `includeName` hit when given (validated in-results), else rank #1 — capped at 8 KB with a `…[truncated, read <path> for rest]` marker. `full` never narrows the ranked list (keep the caller's `limit`): the alternatives are what the model needs when rank #1 is wrong, and inlining #2/#3 in one call beats a second tool call plus file read.
- Every text response ends with `Searched: …` (as today) plus a `Warnings: (n)` line showing at most the first 10 after sorting by path, so the visible prefix is deterministic across runs; the full list stays in `details.warnings`.
- `Searched:` lists scanned dirs; append `(missing: <basenames>)` for roots that didn't exist — today's code only pushes existing dirs, so a misconfigured path is otherwise invisible. `details.searched` keeps its shape (additive; names-only callers unaffected).
- Empty catalog: list mode returns one actionable line — `No skills found. Add one at <cwd>/.agents/skills/<name>/SKILL.md, then call again with {refresh: true}.` — not a bare header.
- `details.cacheHit: boolean` makes the cache observable (see acceptance check 8).

### Failure + validation contract (verified in docs/extensions.md)

- Shape errors never reach `execute()`: Pi validates params as JSON Schema first and the model sees pi-schema messages (`- limit: expected number, got string`). Don't restate those in the tool description. Semantic checks (query > 500 chars, `names` > 20, `includeName` not in results) run manually in `execute()` — `Type.Refine()` is not run on tool args.
- Semantic failures return `{ isError: true, content, details }`, never `throw`: throwing drops `details`; returning keeps `details`/`structuredContent` for scripts. `includeName`-miss keeps `details.results` so the model retries with a valid hit without re-querying.
- Coercion is Pi's job (single value → one-item array, `null` optional dropped — `names: "x"` arrives as `["x"]`). Only trim whitespace on `names`/`query` before use; report the trimmed form.
- Ranked miss (`kind: "miss"`) text: `No skills matched "<query>". Try fewer or different terms, or call with {} to browse the catalog.` — then the usual `Searched:`/`Warnings:` lines. (Exact-mode misses keep did-you-mean; empty catalog keeps its own line; three miss shapes, no overlap.)
- `include: "full"` read race: `SKILL.md` deleted/unreadable between scan and inline read → path row + warning entry, never an error. A good ranking must not fail on a bad inline read.

## Scoring (Phase 1)

Local, deterministic, no embeddings, no network, no API cost — ~71 skills today, this is plenty. The whole scorer is ~40 lines; the golden set (acceptance check 12) guards every tweak.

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
- Cache: module-level `Map` keyed by `path.resolve(cwd)` → `{ byName, searched, warnings, dirMtimes, gitRoot }`, capped at ~20 entries with oldest-first eviction (long-lived process × many `cwd`s = unbounded growth otherwise; resolve once so `..`/symlinked `cwd` variants don't fragment the cap). No file watchers (extension guidance forbids background resources from the factory). Fingerprint per root = sorted entry names + max mtime over its `SKILL.md` files — dir mtime alone misses in-place content/description edits (only entry add/remove/rename bumps it), so a description rewrite would otherwise serve stale scores forever. Rescan when either changes (~2 stats per skill; trivial at current scale), otherwise `cacheHit: true`. Unreadable (`EACCES`) roots land in `warnings` and are excluded from the hit decision (re-stat'ed every call, never cached as clean). `refresh: true` skips the mtime fast-path and doesn't join a pre-refresh in-flight scan — concurrent `refresh` calls on the same key still singleflight together — rescans, refreshes the entry, and reports `cacheHit: false`. Memoize the `gitRoot` per entry — never shell `git rev-parse` on a cache hit. Clear on `session_shutdown` / `resources_discover` with `reason: "reload"` — both are verified lifecycle events, so this is the `/reload` invalidation with no new hook needed (if module state turns out not to survive rebind, the clear is merely belt-and-braces; confirm once, don't build around it).
- Two-tier split (additive): global roots (`~/.agents/skills`, agent-dir skills) cached once in a shared entry; per-cwd entries hold only project roots plus the merged view. A single per-cwd entry re-parses identical global dirs for every new `cwd` — N worktrees × global parse on cold start. `cacheHit` stays one boolean: true only if both tiers hit.
- Singleflight rescans: `Map<key, Promise>` of in-progress rescans; concurrent calls with the same key await it instead of double-scanning (subagents fan out). Delete on settle so failures don't poison later calls.

## Diagnostics (reuse the loader's, don't invent new ones)

`loadSkillsFromDir` already returns `{ skills, diagnostics }` — `ResourceDiagnostic` (`{ type, message, path?, collision? }`, collisions carrying winner/loser paths; verified in `dist/core/skills.d.ts` + `dist/core/diagnostics.d.ts`). Today's code discards everything but `.skills`. Change `loadRoot` to return both and forward loader diagnostics verbatim into `details.warnings`: malformed-`SKILL.md` reporting comes free, no custom `{ path, reason }` envelope, no new parsing code. Only cross-root shadowing (a project root hiding a same-named global skill across separate `loadRoot` calls — invisible to any single loader invocation) still needs hand-tracking: `{ name, kept: path, shadowed: path }`.
- Warnings ride the same cache entry (see the `warnings` field in the entry shape above) — computed at rescan, zero per-call cost on hits.

## `disable-model-invocation` policy

Filtering happens in `formatSkillsForPrompt`, not the loader — `Skill.disableModelInvocation` survives loading (verify at build time; see open question 4). So `discover_skills` currently surfaces skills even the unstripped prompt listing would hide. Match the listing's semantics: omit flagged skills from `query` ranking and list mode, but still resolve them via exact `names` with a `modelInvocation: false` flag and a one-line `direct /skill:name invocation only` note. Rationale: query mode replaces the stripped listing, so it should show what the listing would have shown; exact lookup stays a deliberate, explicit path.

## Token / trust guards

- `include: "full"` caps at 8 KB with an explicit truncation marker + path fallback; default stays path-only; list mode never inlines.
- Inlined `SKILL.md` is untrusted third-party prompt input (project skills are already gated by project trust) — no new trust UI. The cap plus top-hit-only rule is the mitigation. Keep `scope` on every rendered line so the model can weight project vs global accordingly.

## Build order

### 1. `query` mode + scoring + result UX (~45 min)

- Optional params + validation (§API); one ranking pass feeding text + `details`.
- Keep exact `names` behaviour byte-identical for `names`-only callers.

### 2. Fuzzy fallback + list mode + warnings (~30 min)

- Near-miss suggest, blank-query list mode, `warnings[]` envelope. (Warnings move here from "later" — the `catch {}` fix is cheap once `loadRoot` returns reasons.)

### 3. Ancestor walk + two-tier cache + singleflight + `include: "full"`/`includeName` (~45 min)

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
9. Shadowed duplicate + malformed `SKILL.md` → loader diagnostics surface verbatim in `details.warnings` with paths; cross-root shadow tracked with kept/shadowed paths; offending skills absent from ranked results.
10. `disable-model-invocation` skill: omitted from `query` ranking and `{}` listing, but exact `names` resolves it with `modelInvocation: false`.
11. 25 distinct `cwd`s then a repeat of the first → still correct (eviction exercised); `git rev-parse` failure → cwd-only fallback, still lists cwd-level skills.
12. `discover-skills.queries.json` golden set (~10 query→expected pairs, checked in next to the extension) passes top-3 hit rate 100%; rerun ad hoc after any scoring tweak — no committed runner, the scorer stays dependency-free. Row shape: `{ "query": "...", "expect": "<skill-name>" }` — `expect` must land in the top 3.
13. `refresh: true` → `cacheHit: false` and surfaces a skill added within the same mtime-granularity window.
14. 10× parallel identical calls on a cold cache → one disk scan (count loader invocations in test); all ten return identical results.
15. `query: "how to"` / `"...!"` → list mode with the no-searchable-terms note; 600-char query → validation error stating the length; `includeName` outside results → validation error naming the valid hits.
16. Negative queries (~5, e.g. `"bake sourdough"`) → zero-results with an actionable line, and no golden positive drops out of its top-3.

## Risks

1. Stale cache on coarse filesystems — mtime granularity (network mounts, sub-second writes, same-mtime replace) can hide a new skill until an unrelated mtime flips. Mitigation is `refresh`, not docs: the per-turn tool description has no room for caveats (risk 2).
2. Description bloat eats the savings — the rewritten `description` ships with every turn's tool declarations while `strip-skills` exists to pay zero skill tokens per turn. Cap it at ~60 words; measure declaration bytes before/after and put the numbers in the PR.
3. Collision-rule drift — nearest-first first-wins is hand-rolled parity with Pi core, not a shared code path. If core reorders discovery, extension results silently diverge. Pin with a code comment naming the core rule; check 7 guards the parent-dir case.
4. Description text is untrusted model input — rendered `description`/`why` lines come from `SKILL.md` frontmatter any project skill can set. Render verbatim, never frame as instruction; the existing per-line `scope` + path is the whole mitigation.
5. Explicit-name inline beats ranking — `includeName` lets the model inline a lower-ranked skill's instructions over rank #1's. Same 8 KB cap + `scope` line as mitigation, no new trust UI; the explicit name is intent, not confusion.

## Open questions

1. Settings/package-resolved skill paths: is there a runtime accessor for the merged skill dirs (incl. `resources_discover` contributions), or does parity stop at the ancestor walk? If none, the ancestor walk plus the four current roots is the documented scope.
2. `cacheHit` is one boolean across two tiers — enough, or should `details` carry per-tier `{ project, global }` for debugging stale-global vs stale-project? One bit keeps the contract small; two bits diagnose faster. (Decided: `full` keeps the caller's `limit`.)
3. Does the golden set actually need the context boost, or does token scoring already cover it? Don't build step 4 on intuition.
4. Does `loadSkillsFromDir` pre-filter `disable-model-invocation` skills, or only flag them? The §policy above assumes flag-only — one console-log at build time settles it; if the loader already drops them, exact-`names` resolution needs its own bypass read.
5. Cache-bypass naming: `refresh` vs Pi core conventions — check existing core tools for a bypass-param name before finalizing so the affordance reads idiomatic.
6. Do error results (`isError: true`) surface `details` in the TUI, or only `content`? Docs guarantee `details` survive for scripts — if the TUI hides them on error, the `includeName`-miss retry value is visible only via `content`. Confirm once during build step 1.

## Non-goals

- No embeddings or LLM re-ranking in Phases 1–3. Add only if local scoring demonstrably misses (the golden set is the judge).
- No change to `strip-skills.ts` behaviour; the catalog stays out of every prompt and is fetched on demand.
- No file watchers or background timers for invalidation — mtime check per call plus reload-clear is the whole mechanism.
