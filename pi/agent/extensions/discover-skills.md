# `discover_skills` — smarter proposal

Status: proposal, not implemented
Tool: [discover-skills.ts](discover-skills.ts#L75)
Related: [strip-skills.ts](strip-skills.ts) — removes the skill listing from the system prompt

## Problem

1. Exact-name lookup only — does `byName.get(name)`. The model must already know the exact, case-sensitive name.
2. No discoverable catalog — `strip-skills` empties `systemPromptOptions.skills`, so the model never sees names or descriptions. The only discovery path requires knowing what to look for. Dead end.
3. Useless miss — `not found` returns no suggestion and no catalog fallback.
4. No discovery parity — only `cwd`-level skill dirs are checked. Pi itself walks `.agents/skills` ancestors to the repo root (filesystem root if none); settings/package skill paths are missing too.
5. Wasteful + silent — every call rescans disk, and the bare `catch {}` hides malformed `SKILL.md` files. Shadowed duplicate names are also dropped silently.

## Goal

Make `discover_skills` the on-demand replacement for the stripped prompt listing: the model describes the task, gets ranked candidates with reasons, and can inline the chosen `SKILL.md` in one call.

## Proposed API

```ts
discover_skills({
  query?: string,              // "extract tables from a PDF", max 500 chars (over → validation error with length)
  names?: string[],            // exact lookup, unchanged behaviour
  limit?: number,              // default 5, clamped 1..20 (query-fill only; exact names never truncated)
  include?: "path" | "full",   // "full" inlines one SKILL.md: includeName if given and in results, else first result (rank #1 in ranked mode)
  includeName?: string,        // must be in this call's results, else validation error naming the valid hits
  refresh?: boolean,           // default false; true forces rescan, reports cacheHit: false
})
// details: { version: 1, kind: "exact" | "ranked" | "list" | "miss",
//            results: [{ name, found, score?, why?, matches?: [{ field: "name" | "desc", kind: "exact" | "substr", token }],
//                        description, path, baseDir, scope, modelInvocation? }],
//            searched, warnings, cacheHit }
```

- All params optional (`Type.Optional`); `{}` → list mode. Calls passing only `names` keep today's per-hit rows and per-name fields (`found`/`path`/`baseDir`/`scope`) — `details` gains only additive top-level fields (`version`, `kind`, `warnings`, `cacheHit`), a per-hit `description`, and `modelInvocation: false` only on exact hits for flagged skills (§policy); text gains only additive trailing lines (step 2+) and did-you-mean suffixes on misses. `score`/`why`/`matches` appear only on ranked/query-fill hits.
- `names` + `query` together: exact results for each name first (never truncated — explicit intent), then query-fill excluding already-listed names, fill capped so query-hits ≤ `limit`. Either alone behaves as its own mode.
- Cap `names` at 20 with a validation error stating the received count — one result row per name makes a 100-name call a token bomb.
- Blank/whitespace `query`, or a query that tokenizes to zero tokens (all stopwords / punctuation-only, e.g. `how to`), ≡ omitted → list mode with a one-line `No searchable terms in query; showing full catalog.` note. Zero-results here would teach "no such skill exists"; list mode teaches the catalog.
- One ranking pass feeds all three surfaces: text `content` for the TUI, `why` as the rendered match string (≤5 entries), `matches` as its machine-readable source in `details`. `version: 1` + `kind` let future contract changes be detected without string-sniffing.

### Tool description (the only affordance left)

Post-`strip-skills` the model never sees a catalog, so the tool `description` is the entire discovery affordance — today's text only describes exact-name lookup and actively teaches the dead end. Rewrite it to teach query formulation, e.g. "Describe the task as a `query` ('review Go error handling') to get ranked skills with reasons; use `names` only when you already know exact skill names; call with `{}` to list the catalog." 60-word hard cap (Decision R2): it ships with every tool declaration, so measure declaration bytes before/after and put the numbers in the PR.

### Result UX (text vs details)

- Ranked mode, one line per hit: `1. playwright-ci (project, score 23) — run Playwright tests in CI [matched: playwright, ci] -> /path/SKILL.md`. Render `description` verbatim as data, never framed as instruction (Decision R4), collapsed to one line (whitespace/newlines → single space, so frontmatter cannot forge extra rows), truncated to ~160 chars.
- List mode: `name (scope) — description`, one row per skill, no scores.
- `include: "full"`: appends one `SKILL.md` body — the `includeName` hit when given (validated in-results), else the first result (rank #1 in ranked mode) — capped at 8 KB with a `…[truncated, read <path> for rest]` marker. `full` never narrows the ranked list (keep the caller's `limit`): the alternatives are what the model needs when rank #1 is wrong, and inlining #2/#3 in one call beats a second tool call plus file read. Accepted residual (Decision R5): explicit `includeName` may inline a lower-ranked skill over rank #1 — that is deliberate intent, gated only by the same 8 KB cap + `scope` line, no extra UI.
- Every text response ends with `Searched: …` (as today) followed by a final `Warnings: (n)` line showing at most the first 10 after sorting by `path`, so the visible prefix is deterministic across runs; the full merged list (§Diagnostics) stays in `details.warnings`.
- `Searched:` lists scanned dirs; append `(missing: <basenames>)` for roots that didn't exist — today's code only pushes existing dirs, so a misconfigured path is otherwise invisible. `details.searched` keeps its shape (additive; names-only callers unaffected).
- Empty catalog: list mode returns one actionable line — `No skills found. Add one at <cwd>/.agents/skills/<name>/SKILL.md, then call again with {refresh: true}.` — not a bare header.
- `details.cacheHit: boolean` makes the cache observable (see acceptance check 8).

### Failure + validation contract (verified in docs/extensions.md)

- Shape errors never reach `execute()`: Pi validates params as JSON Schema first and the model sees pi-schema messages (`- limit: expected number, got string`). Don't restate those in the tool description. Semantic checks (query > 500 chars, `names` > 20, `includeName` not in results) run manually in `execute()` — `Type.Refine()` is not run on tool args.
- Semantic failures return `{ isError: true, content, details }`, never `throw`: throwing drops `details`; returning keeps `details`/`structuredContent` for scripts. `includeName`-miss keeps `details.results` so the model retries with a valid hit without re-querying.
- Coercion is Pi's job (single value → one-item array, `null` optional dropped — `names: "x"` arrives as `["x"]`). Only trim whitespace on `names`/`query` before use; report the trimmed form.
- Ranked miss (`kind: "miss"`) text: `No skills matched "<query>". Try fewer or different terms, or call with {} to browse the catalog.` — then the usual `Searched:`/`Warnings:` lines. (Exact-mode misses keep `kind: "exact"` with `found: false` plus did-you-mean; empty catalog keeps its own line; three miss shapes, no overlap.)
- `include: "full"` read race: `SKILL.md` deleted/unreadable between scan and inline read → path row + warning entry, never an error. A good ranking must not fail on a bad inline read.

## Scoring (Phase 1)

Local, deterministic, no embeddings, no network, no API cost — ~71 skills today, this is plenty. The whole scorer is ~40 lines; the golden set (acceptance check 12) guards every tweak.

1. Tokenise: lowercase, split on `[^a-z0-9]+`, drop a fixed stopword list (`a, an, the, of, for, to, in, on, and, or, with, how, do`), drop duplicates. Name tokens come from splitting `name` on `-`, plus the full name as one token.
2. Per distinct query token, first matching rule wins (no double counting):
   - token equals a name token, or token equals the name with hyphens removed (e.g. `playwrightci` → `playwright-ci`): **+10** (`why: name:<token>`)
   - token is a substring of the name or vice versa: **+4** (`why: name~<token>`)
   - token equals a description token: **+3** (`why: desc:<token>`)
   - token is a substring of the description: **+1** (`why: desc~<token>`)
3. Drop zero-score skills. Sort by score desc, then project-before-global, then name asc. Apply `limit`. Cap `why` at 5 entries.

Near-miss suggest (exact-mode misses only): case-insensitive substring matches first, else Levenshtein ≤ 2 on the name (inline ~15-line implementation, no dependency), top 3. Rendered as `playwright -> not found; did you mean: playwright-cli, playwright-core?`, omitted when nothing is close.

## Caching + discovery parity

- Ancestor walk (`.agents` only, mirroring Pi core): `<cwd>/<CONFIG_DIR_NAME>/skills` (`.pi/skills`; [discover-skills.ts](discover-skills.ts#L27-L32)) stays cwd-level — core loads project `.pi` skills only from `cwd` — while `.agents/skills` is collected from `cwd` upward (`collectAncestorAgentsSkillDirs`, `dist/core/package-manager.js:306`). At `cwd` keep both kinds in `searchRoots` order, then `.agents/skills` per ancestor nearest-first, stopping after the first directory containing `.git` (file or dir — core's `findGitRepoRoot`, `package-manager.js:293`, not `git rev-parse`); with no `.git` ancestor, continue to the filesystem root, as core does. The two global roots (`~/.agents/skills`, `<agentDir>/skills`) are not walked. Nearest-first, so first-wins matches Pi's documented collision rule ("Name collisions keep the first discovered skill"). Keep `loadSkillsFromDir` as the loader so frontmatter/gitignore/layout rules stay identical to startup. Pin the parity in a code comment naming both core rules (Decision R3); checks 7/11 guard drift. Scope (Decision D1): cwd-level `.pi` + walked `.agents` + the two global roots only — settings/package/`resources_discover` paths are out of scope for Phases 1–3 (no extension-facing accessor exists).
- Cache: module-level `Map` keyed by `path.resolve(cwd)` → `{ byName, searched, warnings, fileMtimes, walkStop }`, capped at ~20 entries with oldest-first eviction (long-lived process × many `cwd`s = unbounded growth otherwise; resolve once so `..`/symlinked `cwd` variants don't fragment the cap). No file watchers (extension guidance forbids background resources from the factory). Fingerprint per root = sorted entry names + sorted `(path, mtime)` pairs for its `SKILL.md` files — dir or max-mtime alone misses an in-place edit masked by a newer sibling or preserved timestamps, so a description rewrite would otherwise serve stale scores. Rescan when either changes (one stat per `SKILL.md`; trivial at current scale), otherwise `cacheHit: true`. Unreadable (`EACCES`) roots land in `warnings` and are excluded from the hit decision (re-stat'ed every call, never cached as clean). `refresh: true` skips the mtime fast-path and doesn't join a pre-refresh in-flight scan — concurrent `refresh` calls on the same key still singleflight together — rescans, refreshes the entry, and reports `cacheHit: false`. Accepted residual (Decision R1): on coarse-mtime filesystems a same-mtime replace can serve stale results until `refresh: true`, `/reload`, or an unrelated mtime flip; `refresh` is the documented escape hatch (the empty-catalog line already teaches it), no watcher or TTL is added. Memoize the `walkStop` per entry — no `.git` probing on a cache hit. Clear on `session_shutdown` / `resources_discover` with `reason: "reload"` — both are verified lifecycle events, so this is the `/reload` invalidation with no new hook needed (if module state turns out not to survive rebind, the clear is merely belt-and-braces; confirm once, don't build around it).
- Two-tier split (additive): global roots (`~/.agents/skills`, agent-dir skills) cached once in a shared entry; per-cwd entries hold only project roots plus the merged view. A single per-cwd entry re-parses identical global dirs for every new `cwd` — N worktrees × global parse on cold start. `cacheHit` stays one boolean: true only if both tiers hit. The entry shape above is the per-cwd tier (`fileMtimes` covers project roots only); the shared global entry holds the same fingerprint fields for the two global roots, is a single entry outside the 20-entry per-cwd cap, and a rescan of either tier rebuilds the merged `byName`.
- Singleflight rescans: `Map<key, Promise>` of in-progress rescans; concurrent calls with the same key await it instead of double-scanning (subagents fan out). Delete on settle so failures don't poison later calls.

## Diagnostics (reuse the loader's, don't invent new ones)

`loadSkillsFromDir` already returns `{ skills, diagnostics }` — `ResourceDiagnostic` (`{ type, message, path?, collision? }`, collisions carrying winner/loser paths; verified in `dist/core/skills.d.ts` + `dist/core/diagnostics.d.ts`). Today's code discards everything but `.skills`. Change `loadRoot` to return both and forward loader diagnostics verbatim into `details.warnings`: malformed-`SKILL.md` reporting comes free, no custom `{ path, reason }` envelope, no new parsing code. Only cross-root shadowing (a project root hiding a same-named global skill across separate `loadRoot` calls — invisible to any single loader invocation) still needs hand-tracking, in the same `ResourceDiagnostic` shape so `warnings` stays homogeneous and sortable by `path`: `{ type: "collision", message, path: <shadowed path>, collision: { resourceType: "skill", name, winnerPath: <kept path>, loserPath: <shadowed path> } }`.
- Cached warnings ride the same cache entry (see the `warnings` field in the entry shape above) — computed at rescan, zero per-call cost on hits. Per-call warnings (the `include: "full"` read race, §Failure) are merged into that call's rendered/`details.warnings` list before the sort-by-`path` prefix is taken, and are never written back to the cache entry.

## `disable-model-invocation` policy

Filtering happens in `formatSkillsForPrompt`, not the loader — verified (Decision D4): `Skill.disableModelInvocation` is a loader-set flag (`dist/core/skills.js:262`), filtered only in `formatSkillsForPrompt` (`skills.js:284`). So `discover_skills` currently surfaces skills even the unstripped prompt listing would hide; no bypass read is needed for exact lookup. Match the listing's semantics: omit flagged skills from `query` ranking and list mode, but still resolve them via exact `names` with a `modelInvocation: false` flag and a one-line `direct /skill:name invocation only` note. Rationale: query mode replaces the stripped listing, so it should show what the listing would have shown; exact lookup stays a deliberate, explicit path.

## Token / trust guards

- `include: "full"` caps at 8 KB with an explicit truncation marker + path fallback; default stays path-only; list mode never inlines.
- Inlined `SKILL.md` is untrusted third-party prompt input (project skills are already gated by project trust) — no new trust UI. The cap plus single-skill inline rule (`includeName` or first result, Decision R5) is the mitigation. Keep `scope` on every rendered line so the model can weight project vs global accordingly.

## Build order

### 1. `query` mode + scoring + result UX (~45 min)

- Optional params + validation (§API); one ranking pass feeding text + `details`.
- Keep exact `names` per-hit rows and per-name fields identical for `names`-only callers (§API; `details` changes are additive only; additive trailing text lands in step 2).

### 2. Fuzzy fallback + list mode + warnings (~30 min)

- Near-miss suggest, blank-query list mode, `warnings[]` envelope plus the `Warnings:` text line (that part of §Result UX lands here, not step 1). (Warnings move here from "later" — the `catch {}` fix is cheap once `loadRoot` returns reasons.)

### 3. Ancestor walk + two-tier cache + singleflight + `include: "full"`/`includeName` (~45 min)

- `.agents` nearest-first ancestor walk (cwd `.pi` stays local), mtime cache with reload-clear, single-skill full inline (`includeName` or first result) with cap.

### 4. Later, only with measurement

- Context boost (`go.mod` → `golang-*`): ship only if the golden set shows misses it would fix (Decision D3: build after Phase 3 acceptance, only if checks 12/16 miss 100% top-3 and a missed pair is context-fixable; otherwise never).
- Proactive `before_agent_start` injection: costs prompt tokens on every turn while `strip-skills` deliberately pays none — needs a context-cost justification first, not a default.

## Acceptance checks

1. `names: ["playwright-cli"]` → same per-hit row as today, project-before-global; additive trailing `Warnings:`/`Searched:` lines allowed (step 2+).
2. `query: "playwright test failing in CI"` → `playwright-ci` in the top 3, with `why` naming the matched terms.
3. `query: "review Go error handling"` → `golang-error-handling` in the top 3.
4. `names: ["playwright"]` (near miss) → suggests `playwright-cli` / `playwright-core`, not bare `not found`.
5. `{}` (and blank-query) → catalog lists every listing-eligible skill with its description (`disable-model-invocation` skills excluded — check 10).
6. `include: "full"` → top hit's `SKILL.md` content returned inline capped at 8 KB with truncation marker; default remains path-only.
7. Skill in a parent `.agents/skills/` (above `cwd`, below git root) is found; a skill only in a parent `.pi/skills/` is not (core parity).
8. Second identical call → `details.cacheHit: true`; skill added on disk → found on next call (mtime rescan).
9. Shadowed duplicate + malformed `SKILL.md` → loader diagnostics surface verbatim in `details.warnings` with paths; cross-root shadow tracked as a `collision` diagnostic with winner/loser paths; offending skills absent from ranked results.
10. `disable-model-invocation` skill: omitted from `query` ranking and `{}` listing, but exact `names` resolves it with `modelInvocation: false`.
11. 25 distinct `cwd`s then a repeat of the first → still correct (eviction exercised); no `.git` in any ancestor → `.agents` walk continues to the filesystem root and still lists cwd-level skills (core parity).
12. `discover-skills.queries.json` golden set (~10 query→expected pairs, checked in next to the extension) passes top-3 hit rate 100%; rerun ad hoc after any scoring tweak — no committed runner, the scorer stays dependency-free. Row shape: `{ "query": "...", "expect": "<skill-name>" }` — `expect` must land in the top 3.
13. `refresh: true` → `cacheHit: false` and surfaces a skill added within the same mtime-granularity window.
14. 10× parallel identical calls on a cold cache → one disk scan (count loader invocations in test); all ten return identical results.
15. `query: "how to"` / `"...!"` → list mode with the no-searchable-terms note; 600-char query → validation error stating the length; `includeName` outside results → validation error naming the valid hits.
16. Negative queries (~5, e.g. `"bake sourdough"`) → zero-results with an actionable line, and no golden positive drops out of its top-3.
17. Tool `description` ≤ 60 words; declaration bytes before/after recorded in the PR (Decision R2).
18. Error rendering in the TUI (Decision D6): in build step 1, a step-1 semantic error (e.g. over-long `query`) shows its retry-critical text in `content` without relying on `details`; in step 3 the same check is repeated for an `includeName` miss (valid hits readable in `content`). If the TUI does render error `details`, no change is needed.

## Risks

1. Stale cache on coarse filesystems — mtime granularity can hide a same-mtime replace until an unrelated mtime flips. **Decision: accept residual risk**; mitigation is `refresh: true` (taught by the empty-catalog line), not tool-description caveats. Reflected in §Caching; check 13 guards it. Rejected: file watchers/TTL (extension guidance forbids background resources from the factory — `docs/extensions.md:254`; §Non-goals records the same exclusion).
2. Description bloat eats the savings — the rewritten `description` ships with every turn while `strip-skills` pays zero skill tokens per turn. **Decision: adopt mitigation** — 60-word hard cap + before/after declaration bytes in the PR. Reflected in §Tool description; check 17. Rejected: longer teaching text.
3. Collision-rule drift — nearest-first first-wins is hand-rolled parity with Pi core; a core reorder silently diverges. **Decision: adopt mitigation** — code comment pinning the core rules + checks 7/11; residual drift on core upgrades accepted (comment makes it findable). Reflected in §Caching. Rejected: depending on internal `ResourceLoader` (not extension-facing, D1).
4. Description text is untrusted model input — frontmatter can set rendered `description`/`why` text. **Decision: adopt mitigation** — render verbatim as data on one collapsed line with per-line `scope` + path; never frame as instruction. Reflected in §Result UX. Rejected: sanitising/escaping content or new trust UI.
5. Explicit-name inline beats ranking — `includeName` can inline a lower-ranked skill over rank #1. **Decision: accept residual risk** — explicit name is intent; same 8 KB cap + `scope` line, no gate. Reflected in §Result UX. Rejected: restricting `include` to rank #1.

## Decisions

- **D1 Settings/package/`resources_discover` paths: out of scope, Phases 1–3.** Rationale: `ResourceLoader.getSkills()` exists internally (`dist/core/resource-loader.d.ts:36`) but neither `ExtensionAPI` nor `ExtensionContext`/`ExtensionToolContext` exposes it; `resources_discover` only lets an extension contribute its own paths. Scope is the `.agents` ancestor walk + cwd-level `.pi/skills` + the two global roots (§Caching) — core walks ancestors only for `.agents` (`package-manager.js:306`), so a parent `.pi/skills` is not parity. Rejected: capturing `systemPromptOptions.skills` in `before_agent_start` — ordering against `strip-skills` emptying it is not guaranteed. Flip condition: Pi exposes a merged-skills accessor to extensions → add those roots as a third tier in a later phase.
- **D2 `cacheHit`: keep one boolean** (true only if both tiers hit). Rationale: `version: 1` allows additive per-tier fields later; stale-tier debugging is served by `searched`/`warnings` meanwhile. Rejected: per-tier `{ project, global }` in v1. (Also settled: `include: "full"` keeps the caller's `limit`, §Result UX.)
- **D3 Context boost: do not build in Phases 1–3.** Default: token scoring only. Verification: golden set (checks 12/16) after Phase 3. Flip condition: top-3 < 100% and a missed pair is fixable by project-context signals → build step 4; otherwise never.
- **D4 `disable-model-invocation`: flag-only, verified — §policy stands as written.** Rationale: loader sets `Skill.disableModelInvocation` (`skills.js:262`); only `formatSkillsForPrompt` filters (`skills.js:284`), so exact `names` needs no bypass read. Rejected: build-time console-log probe (no longer needed; the dist source settles it).
- **D5 Bypass param name: keep `refresh`.** Rationale: no core tool exposes a cache-bypass param (searched `dist/core/tools/` — no `refresh`/`noCache`/`forceRefresh` convention to match), and `refresh` matches Pi's `/reload`/`resources_discover` vocabulary. Rejected: `forceRescan`, `noCache`.
- **D6 Error `details` in TUI: treat `content` as authoritative.** Default now: every retry-critical fact (e.g. valid hits on an `includeName` miss) lives in text `content`; `details` duplicates it for scripts/renderers, per docs (`extensions.md:2316` — returned `isError` keeps `details`/`structuredContent` "for rendering and scripts", but this tool has no custom `renderResult`). Verification: manual TUI check in build step 1 using a step-1 semantic error, repeated for the `includeName` miss in step 3 when `includeName` lands (check 18). Flip condition: none needed — if the TUI proves to render error `details`, behaviour is unchanged, only the redundancy becomes belt-and-braces.

## Non-goals

- No embeddings or LLM re-ranking in Phases 1–3. Add only if local scoring demonstrably misses (the golden set is the judge).
- No change to `strip-skills.ts` behaviour; the catalog stays out of every prompt and is fetched on demand.
- No file watchers or background timers for invalidation — mtime check per call plus reload-clear is the whole mechanism.
