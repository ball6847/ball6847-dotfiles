# `discover_skills` — smarter proposal

Status: implemented (build steps 1–3); check 18 manual-pending; golden set checked in ([discover-skills.queries.json](discover-skills.queries.json))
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
  limit?: number,              // integer schema; default 5, clamped 1..20 (query-fill only; exact names never truncated)
  include?: "path" | "full",   // "full" inlines the first found result (rank #1 in ranked mode); oversized files return a read-path notice, never a partial body; use names + "full" to inline a specific skill
  refresh?: boolean,           // default false; true forces rescan, reports cacheHit: false
})
// details: { version: 1, kind: "exact" | "ranked" | "list" | "miss",
//            results: [{ name, found, score?, why?,
//                        description?, path?, baseDir?, scope?, modelInvocation? }],
//            searched, warnings, cacheHit }
```

- All params optional (`Type.Optional`); `{}` → list mode. Calls passing only `names` keep today's per-hit rows and per-name fields (`found`/`path`/`baseDir`/`scope`) — `details` gains only additive top-level fields (`version`, `kind`, `warnings`, `cacheHit`), a per-hit `description`, and `modelInvocation: false` only on exact hits for flagged skills (§policy); text gains only additive trailing lines (step 2+), did-you-mean suffixes on misses, and the §policy note on flagged exact hits. `score`/`why` appear only on ranked/query-fill hits.
- `names` + `query` together: exact results for each name first (never truncated — explicit intent), then query-fill excluding already-listed names, fill capped so query-hits ≤ `limit`. Either alone behaves as its own mode. `kind` is total: names-only → `"exact"`; a searchable query present → `"ranked"` (→ `"miss"` only when `results` is empty, so a names+query call whose exact rows all miss stays `"ranked"`); no names and no searchable query → `"list"`.
- Cap `names` at 20 with a validation error stating the received count — one result row per name makes a 100-name call a token bomb.
- Blank/whitespace `query`, or a query that tokenizes to zero tokens (all stopwords / punctuation-only, e.g. `how to`), ≡ omitted: with no `names` → list mode with a one-line `No searchable terms in query; showing full catalog.` note; with `names` → exact mode only (no catalog). Zero-results here would teach "no such skill exists"; list mode teaches the catalog.
- One ranking pass feeds both surfaces: text `content` for the TUI and `why` in `details`, both the same rendered match string (≤5 entries). `version: 1` + `kind` let future contract changes be detected without string-sniffing.

### Tool description (the only affordance left)

Post-`strip-skills` the model never sees a catalog, so the tool `description` is the entire discovery affordance — today's text only describes exact-name lookup and actively teaches the dead end. Rewrite it to teach query formulation, e.g. "Describe the task as a `query` ('review Go error handling') to get ranked skills with reasons; use `names` only when you already know exact skill names; call with `{}` to list the catalog." 60-word hard cap (Decision R2): it ships with every tool declaration, so measure declaration bytes before/after and put the numbers in the PR.

### Result UX (text vs details)

- Ranked mode, one line per hit: `1. playwright-ci (project, score 20) — run Playwright tests in CI [matched: name:playwright, name:ci] -> /path/SKILL.md`. Render `description` verbatim as data, never framed as instruction (Decision R4), collapsed to one line (whitespace/newlines → single space, so frontmatter cannot forge extra rows), truncated to ~160 chars.
- List mode: `name (scope) — description`, one row per skill, no scores, rows in merged `byName` order (served-root order, loader order within a root); description rendered with the same collapse-to-one-line + ~160-char truncation as ranked mode (R4 forge guard applies here too).
- `include: "full"`: appends one skill-file body — the first found result (rank #1 in ranked mode); to inline a specific skill, call with `names: ["<name>"]` + `include: "full"` so that skill is the first found result. With no found result, nothing is appended and the normal miss/list result stands — if the body exceeds the 64 KiB (65,536 bytes) inline limit, no partial body is appended — the output gives a `…[not inlined: <N> bytes — read <path> for the full skill]` notice instead. `full` never narrows the ranked list (keep the caller's `limit`): the alternatives are what the model needs when rank #1 is wrong.
- Every successful text response ends with `Searched: …` (as today) followed by a final `Warnings: (n)` line showing at most the first 10 after sorting by `path`, so the visible prefix is deterministic across runs; the full merged list (§Diagnostics) stays in `details.warnings`.
- `Searched:` lists scanned dirs; append `(missing: <full paths>)` for roots that didn't exist (every root's basename is `skills`, so basenames would identify nothing) — today's code only pushes existing dirs, so a misconfigured path is otherwise invisible. `details.searched` keeps its shape (additive; names-only callers unaffected).
- Empty catalog: list mode returns the actionable line — `No skills found. Add one at <cwd>/.agents/skills/<name>/SKILL.md, then call again with {refresh: true}.` — followed by the standard `Searched:`/`Warnings:` tail, not a bare header. (With project trust off, that project path only helps once trust is granted; global roots are unaffected — §Caching.)
- `details.cacheHit: boolean` makes the cache observable (see acceptance check 8).

### Failure + validation contract (verified in docs/extensions.md)

- Shape errors never reach `execute()`: Pi validates params as JSON Schema first and the model sees pi-schema messages (`- limit: expected number, got string`). Don't restate those in the tool description. Semantic checks (query > 500 chars, `names` > 20) run manually in `execute()` — `Type.Refine()` is not run on tool args.
- Semantic failures return `{ isError: true, content, details }`, never `throw`: throwing drops `details`; returning keeps `details` for renderers/session consumers (no `outputSchema`/`structuredContent` is declared, so codemode scripts see text content — `docs/extensions.md:2332`). `details` keeps the same top-level shape on errors: pre-scan validation failures use empty `results`/`searched`/`warnings`, `cacheHit: false`, and the would-be `kind` (§API).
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

- Ancestor walk (`.agents` only, mirroring Pi core): `<cwd>/<CONFIG_DIR_NAME>/skills` (`.pi/skills`; [discover-skills.ts](discover-skills.ts#L27-L32)) stays cwd-level — core loads project `.pi` skills only from `cwd` — while `.agents/skills` is collected from `cwd` upward (`collectAncestorAgentsSkillDirs`, `dist/core/package-manager.js:306`). Served root order is today's `searchRoots` order with ancestors inserted before the globals: cwd `.agents/skills`, cwd `.pi/skills`, then `.agents/skills` per ancestor nearest-first (skipping the cwd duplicate), then `~/.agents/skills`, then `<agentDir>/skills`; this preserves today's exact-name winners — core's own precedence between the cwd kinds and between the global kinds differs, so parity is claimed only for the ancestor chain and first-wins, not core's full ordering. The ancestor walk stops after the first directory containing `.git` (file or dir — core's `findGitRepoRoot`, `package-manager.js:293`, not `git rev-parse`); with no `.git` ancestor, continue to the filesystem root, as core does. Drop any project `.agents` candidate equal to `~/.agents/skills` (core's filter, `package-manager.js` in `collectAncestorAgentsSkillDirs`' caller): it is served once, as the global root. Project roots are excluded at merge/serve time on every call while `ctx.isProjectTrusted()` is false (extension-facing, `docs/extensions.md` §`ctx.isProjectTrusted()`; core gates both project kinds on trust) — never listed, ranked, or inlined then. Nearest-first, so first-wins matches Pi's documented collision rule ("Name collisions keep the first discovered skill"). Keep `loadSkillsFromDir` as the loader so frontmatter/gitignore/layout rules stay identical to startup. Pin the parity in a code comment naming both core rules (Decision R3); checks 7/11 guard drift. Scope (Decision D1): cwd-level `.pi` + walked `.agents` + the two global roots only — settings/package/`resources_discover` paths are out of scope for Phases 1–3 (no extension-facing accessor exists).
- Cache: module-level `Map` keyed by canonical `cwd` (`fs.realpathSync(cwd)`, falling back to `path.resolve(cwd)` — plain `path.resolve` is lexical and does not resolve symlinks) → `{ byName, searched, warnings, fingerprints, walkStop }` (`fingerprints` = per-root sorted entry names + `(path, mtime)` pairs, below), capped at exactly 20 entries with oldest-first eviction (long-lived process × many `cwd`s = unbounded growth otherwise; canonicalise once so `..`/symlinked `cwd` variants don't fragment the cap). No file watchers (extension guidance forbids background resources from the factory). Fingerprint per candidate root (a missing root fingerprints as an absent marker, so creating the root later is detected) = sorted entry names + sorted `(path, mtime)` pairs for every skill file the loader can load under it — each `SKILL.md` found recursively, plus root-level standalone `*.md` skills (`loadSkillsFromDir` loads those too, `dist/core/skills.js` root-file branch), plus `(path, mtime)` for each `.gitignore`/`.ignore`/`.fdignore` in walked dirs (the loader consults them per directory, `dist/core/skills.js:12`, so editing one can hide/unhide a skill without touching its mtime) — dir or max-mtime alone misses an in-place edit masked by a newer sibling or preserved timestamps, so a description rewrite would otherwise serve stale scores. Rescan when either changes (one stat per skill file; trivial at current scale), otherwise `cacheHit: true`. Unreadable (`EACCES`) roots land in `warnings` and are excluded from the hit decision (re-stat'ed every call, never cached as clean). `refresh: true` skips the mtime fast-path and doesn't join a pre-refresh in-flight scan — concurrent `refresh` calls on the same key still singleflight together — rescans, refreshes the entry, and reports `cacheHit: false`; only the latest-started scan for a key may write the entry, so a slower superseded scan cannot overwrite fresher results. Accepted residual (Decision R1): on coarse-mtime filesystems a same-mtime replace can serve stale results until `refresh: true`, `/reload`, or an unrelated mtime flip; `refresh` is the documented escape hatch (the empty-catalog line already teaches it), no watcher or TTL is added. Memoize the `walkStop` per entry, but on a hit re-check `.git` existence from `cwd` up to that stop and recompute the walk if the boundary changed (a few `existsSync` calls; otherwise `git init`/removal above `cwd` would keep serving the old ancestor set until refresh/reload). Clear on `session_shutdown` / `resources_discover` with `reason: "reload"` — both are verified lifecycle events, so this is the `/reload` invalidation with no new hook needed (if module state turns out not to survive rebind, the clear is merely belt-and-braces; confirm once, don't build around it).
- One cache entry per canonical `cwd` holds every served root (project + global) in the entry shape above; there is no shared global tier. Cold-start re-parsing of the two global roots per new `cwd` is accepted at ~71 skills until measurement shows it hurts.
- Singleflight rescans: `Map<key, Promise>` of in-progress rescans, keyed by canonical `cwd`; concurrent calls with the same key await it instead of double-scanning (subagents fan out). Delete on settle only if the mapped promise is still that promise, so failures don't poison later calls and a superseded scan cannot evict its replacement.

## Diagnostics (reuse the loader's, don't invent new ones)

`loadSkillsFromDir` already returns `{ skills, diagnostics }` — `ResourceDiagnostic` (`{ type, message, path?, collision? }`, collisions carrying winner/loser paths; verified in `dist/core/skills.d.ts` + `dist/core/diagnostics.d.ts`). Today's code discards everything but `.skills`. Change `loadRoot` to return both and forward loader diagnostics verbatim into `details.warnings`: malformed-`SKILL.md` reporting comes free, no custom `{ path, reason }` envelope, no new parsing code. Two things still need hand-tracking, in the same `ResourceDiagnostic` shape so `warnings` stays homogeneous and sortable by `path`: (a) any duplicate name from a different real file dropped by `byName` first-wins, within one root or across roots — skip silently when `fs.realpathSync` (falling back to the raw path) makes the duplicate's `filePath` equal to the kept skill's, i.e. the same file via aliased/symlinked roots such as this machine's two global roots (core's `loadSkills` makes the same real-path skip before colliding, `dist/core/skills.js` `addSkills`); `loadSkillsFromDir` returns duplicate skills with no collision diagnostic (deduplication lives in the full `loadSkills`, which this tool does not call), so without this every shadowed duplicate is silent again (Problem 5): `{ type: "collision", message, path: <shadowed path>, collision: { resourceType: "skill", name, winnerPath: <kept path>, loserPath: <shadowed path> } }`; (b) unreadable roots — the loader's internal `catch {}` swallows root `readdir` failures and emits nothing, so synthesise `{ type: "warning", message, path: <root dir> }` when the wrapper's own scan of a root fails.
- Cached warnings ride the same cache entry (see the `warnings` field in the entry shape above) — computed at rescan, zero per-call cost on hits. Per-call warnings (the `include: "full"` read race, §Failure) are merged into that call's rendered/`details.warnings` list before the sort-by-`path` prefix is taken, and are never written back to the cache entry.

## `disable-model-invocation` policy

Filtering happens in `formatSkillsForPrompt`, not the loader — verified (Decision D4): `Skill.disableModelInvocation` is a loader-set flag (`dist/core/skills.js:262`), filtered only in `formatSkillsForPrompt` (`skills.js:284`). So `discover_skills` currently surfaces skills even the unstripped prompt listing would hide; no bypass read is needed for exact lookup. Match the listing's semantics: omit flagged skills from `query` ranking and list mode, but still resolve them via exact `names` with a `modelInvocation: false` flag and a one-line `direct /skill:name invocation only` note. Rationale: query mode replaces the stripped listing, so it should show what the listing would have shown; exact lookup stays a deliberate, explicit path.

## Token / trust guards

- `include: "full"` inlines only within the 64 KiB (65,536 bytes) limit; oversized files are never partially inlined — the output gives a not-inlined notice + path so the agent reads the file itself. Default stays path-only; list mode never inlines.
- Inlined `SKILL.md` is untrusted third-party prompt input (project roots are gated per call via `ctx.isProjectTrusted()`, §Caching) — no new trust UI. The cap plus single-skill inline rule (first found result only) is the mitigation. Keep `scope` on every rendered line so the model can weight project vs global accordingly.

## Build order

### 1. `query` mode + scoring + result UX (~45 min)

- Optional params + validation (§API); one ranking pass feeding text + `details`.
- Keep exact `names` per-hit rows and per-name fields identical for `names`-only callers (§API; `details` changes are additive only; additive trailing text lands in step 2).

### 2. Fuzzy fallback + list mode + warnings (~30 min)

- Near-miss suggest, blank-query list mode, `warnings[]` envelope plus the `Warnings:` text line (that part of §Result UX lands here, not step 1). (Warnings move here from "later" — the `catch {}` fix is cheap once `loadRoot` returns reasons.)

### 3. Ancestor walk + cache + singleflight + `include: "full"` (~45 min)

- `.agents` nearest-first ancestor walk (cwd `.pi` stays local), mtime cache with reload-clear, single-skill full inline (first found result) with cap.

### 4. Later, only with measurement

- Context boost (`go.mod` → `golang-*`): ship only if the golden set shows misses it would fix (Decision D3: build after Phase 3 acceptance, only if checks 12/16 miss 100% top-3 and a missed pair is context-fixable; otherwise never).
- Proactive `before_agent_start` injection: costs prompt tokens on every turn while `strip-skills` deliberately pays none — needs a context-cost justification first, not a default.

## Acceptance checks

1. `names: ["playwright-cli"]` → same per-hit row as today, project-before-global; additive trailing `Warnings:`/`Searched:` lines allowed (step 2+).
2. `query: "playwright test failing in CI"` → `playwright-ci` in the top 3, with `why` naming the matched terms.
3. `query: "review Go error handling"` → `golang-error-handling` in the top 3.
4. `names: ["playwright"]` (near miss) → suggests `playwright-cli` / `playwright-core`, not bare `not found`.
5. `{}` (and blank-query) → catalog lists every listing-eligible skill with its description (`disable-model-invocation` skills excluded — check 10).
6. `include: "full"` → top hit's `SKILL.md` content returned inline when within the 64 KiB limit; an oversized file returns a not-inlined notice + path with no partial body; default remains path-only.
7. Skill in a parent `.agents/skills/` (above `cwd`, below git root) is found; a skill only in a parent `.pi/skills/` is not (core parity); with project trust off, no project-root skill is found, ranked, or inlined, while global skills still are.
8. Second identical call → `details.cacheHit: true`; skill added on disk → found on next call (mtime rescan).
9. Shadowed duplicate + malformed `SKILL.md` → loader diagnostics surface verbatim in `details.warnings` with paths; any shadowed duplicate from a different real file (within- or cross-root) tracked as a `collision` diagnostic with winner/loser paths, and the same file reached via aliased/symlinked roots producing no collision; loader-unloadable malformed skills absent from ranked results.
10. `disable-model-invocation` skill: omitted from `query` ranking and `{}` listing, but exact `names` resolves it with `modelInvocation: false`.
11. In a single process (throwaway harness driving `execute()` with stub contexts, as in check 14): 25 distinct `cwd`s then a repeat of the first → still correct (eviction exercised). No `.git` in any ancestor → `.agents` walk continues to the filesystem root and still lists cwd-level skills (core parity).
12. `discover-skills.queries.json` golden set (~10 query→expected pairs, checked in next to the extension) passes top-3 hit rate 100%; rerun ad hoc after any scoring tweak — no committed runner, the scorer stays dependency-free. Row shape: `{ "query": "...", "expect": "<skill-name>" }` — `expect` must land in the top 3.
13. `refresh: true` → `cacheHit: false` and surfaces a skill added within the same mtime-granularity window.
14. 10× parallel identical calls on a cold cache → one disk scan (count loader invocations via temporary instrumentation in a single-process throwaway harness — no committed test harness, cf. check 12); all ten return identical results.
15. `query: "how to"` / `"...!"` → list mode with the no-searchable-terms note; 600-char query → validation error stating the length.
16. Negative queries (~5, e.g. `"bake sourdough"`) → zero-results with an actionable line, and no golden positive drops out of its top-3.
17. Tool `description` ≤ 60 words; declaration bytes before/after recorded in the PR (Decision R2).
18. Error rendering in the TUI (Decision D6): in build step 1, a step-1 semantic error (e.g. over-long `query`) shows its retry-critical text in `content` without relying on `details`. `content` stays authoritative even if the TUI does render error `details` (D6: no flip).

## Risks

1. Stale cache on coarse filesystems — mtime granularity can hide a same-mtime replace until an unrelated mtime flips. **Decision: accept residual risk**; mitigation is `refresh: true` (taught by the empty-catalog line), not tool-description caveats. Reflected in §Caching; check 13 guards it. Rejected: file watchers/TTL (extension guidance forbids background resources from the factory — `docs/extensions.md:254`; §Non-goals records the same exclusion).
2. Description bloat eats the savings — the rewritten `description` ships with every turn while `strip-skills` pays zero skill tokens per turn. **Decision: adopt mitigation** — 60-word hard cap + before/after declaration bytes in the PR. Reflected in §Tool description; check 17. Rejected: longer teaching text.
3. Collision-rule drift — nearest-first first-wins is hand-rolled parity with Pi core; a core reorder silently diverges. **Decision: adopt mitigation** — code comment pinning the core rules + checks 7/11; residual drift on core upgrades accepted (comment makes it findable). Reflected in §Caching. Rejected: depending on internal `ResourceLoader` (not extension-facing, D1).
4. Description text is untrusted model input — frontmatter can set rendered `description`/`why` text. **Decision: adopt mitigation** — render verbatim as data on one collapsed line with per-line `scope` + path; never frame as instruction. Reflected in §Result UX. Rejected: sanitising/escaping content or new trust UI.


## Decisions

- **D1 Settings/package/`resources_discover` paths: out of scope, Phases 1–3.** Rationale: `ResourceLoader.getSkills()` exists internally (`dist/core/resource-loader.d.ts:36`) but neither `ExtensionAPI` nor `ExtensionContext`/`ExtensionToolContext` exposes it; `resources_discover` only lets an extension contribute its own paths. Scope is the `.agents` ancestor walk + cwd-level `.pi/skills` + the two global roots (§Caching) — core walks ancestors only for `.agents` (`package-manager.js:306`), so a parent `.pi/skills` is not parity. Rejected: capturing `systemPromptOptions.skills` in `before_agent_start` — ordering against `strip-skills` emptying it is not guaranteed. Flip condition: Pi exposes a merged-skills accessor to extensions → add those roots in a later phase.
- **D2 `cacheHit`: keep one boolean** (the single per-`cwd` entry hit or missed; the two-tier split it once qualified was removed in Round 1). Rationale: `version: 1` allows additive per-root fields later; stale-entry debugging is served by `searched`/`warnings` meanwhile. Rejected: per-root breakdown in v1. (Also settled: `include: "full"` keeps the caller's `limit`, §Result UX.)
- **D3 Context boost: do not build in Phases 1–3.** Default: token scoring only. Verification: golden set (checks 12/16) after Phase 3. Flip condition: top-3 < 100% and a missed pair is fixable by project-context signals → build step 4; otherwise never.
- **D4 `disable-model-invocation`: flag-only, verified — §policy stands as written.** Rationale: loader sets `Skill.disableModelInvocation` (`skills.js:262`); only `formatSkillsForPrompt` filters (`skills.js:284`), so exact `names` needs no bypass read. Rejected: build-time console-log probe (no longer needed; the dist source settles it).
- **D5 Bypass param name: keep `refresh`.** Rationale: no core tool exposes a cache-bypass param (searched `dist/core/tools/` — no `refresh`/`noCache`/`forceRefresh` convention to match), and `refresh` matches Pi's `/reload`/`resources_discover` vocabulary. Rejected: `forceRescan`, `noCache`.
- **D6 Error `details` in TUI: treat `content` as authoritative.** Default now: every retry-critical fact lives in text `content`; `details` duplicates it for renderers/session consumers, per docs (`extensions.md:2316` — a returned `isError` keeps `details` for rendering; no `outputSchema`/`structuredContent` is declared, so codemode scripts see the text per `extensions.md:2332`, and this tool has no custom `renderResult`). Verification: manual TUI check in build step 1 using a step-1 semantic error (check 18). Flip condition: none needed — if the TUI proves to render error `details`, behaviour is unchanged, only the redundancy becomes belt-and-braces.

## Non-goals

- No embeddings or LLM re-ranking in Phases 1–3. Add only if local scoring demonstrably misses (the golden set is the judge).
- No change to `strip-skills.ts` behaviour; the catalog stays out of every prompt and is fetched on demand.
- No file watchers or background timers for invalidation — mtime check per call plus reload-clear is the whole mechanism.

## Loop log

Round 1: Removed the two-tier cache split — the single per-`cwd` cache entry now holds all served roots, singleflight is keyed by canonical `cwd` only, and D1/D2/build-step-3 references updated to match — verified: `tier` survives only in negations/the D2 history note, Decision IDs R1–R5 and D1–D6 and checks 1–18 all still present, 165 lines (< 300).
Round 2: Removed `includeName` — `include: "full"` now inlines only the first found result (a specific skill via `names` + `"full"`), deleting its validation/retry path and retiring Risk R5 with its mechanism — verified: `includeName` 0 occurrences in spec text outside this log, Decision IDs R1–R4 and D1–D6 and checks 1–18 all still present, 165 lines (< 300).
Round 3: Removed the `matches` structured field — `why` is now the sole match representation in text and `details` — verified: `matches` 0 occurrences in spec text outside this log, Decision IDs D1–D6 and Risks R1–R4 and checks 1–18 all still present, 166 lines (< 300).
Impl round 1: Query mode + scoring (+10/+4/+3/+1, why capped at 5) + ranked result UX, semantic validation, flagged-skill policy, and 33-word tool description landed in discover-skills.ts; include/refresh accepted but deferred — harness at /tmp/discover-harness/harness.ts: ALL PASS (23 checks).
Impl round 2: Fuzzy fallback (substring, then Levenshtein ≤2, top 3) + list mode (byName order, flagged excluded, blank-query note, empty-catalog line) + warnings (loader diagnostics verbatim, hand-tracked collisions with realpath symlink skip, unreadable-root synthesis, sorted by path, Searched missing appendix, Warnings:(n) tail) landed in discover-skills.ts — harness at /tmp/discover-harness/harness.ts: ALL PASS (42 checks).
Impl round 3: Ancestor .agents walk (cwd .pi stays local, stops at first .git ancestor, ~/.agents dedup) + per-call project-trust scope filter + canonical-cwd cache (cap 20, per-root fingerprints incl. ignore files, walkStop re-check, unreadable roots never hit) + singleflight/refresh sequencing + include:"full" (first found, 8 KB cap, per-call read-race warning) + lifecycle clear on session_shutdown/resources_discover reload landed in discover-skills.ts — harness at /tmp/discover-harness/harness.ts: ALL PASS (74 checks).
Impl round 4: Golden set discover-skills.queries.json (10 rows) passes 10/10 top-3 against the real catalog (check-2 query replaced: the real playwright-ci is disable-model-invocation, excluded from ranking by policy; fixture check 2 still passes), 5/5 negative queries zero-hit, fixture harness re-run ALL PASS (74 checks; checks 1–17 mapped to harness/real evidence, declaration 527→833 bytes at 33 words) — check 18 manual-pending (content carries the retry text; TUI rendering not claimed).
