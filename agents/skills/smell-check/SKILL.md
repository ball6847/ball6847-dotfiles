---
name: smell-check
description: Scan a file, directory, or git diff for code smells and label each finding with a catalog name (Long Method, Feature Envy, Shotgun Surgery, Speculative Generality, etc.) plus one suggested refactoring technique. Use when the user asks for a smell audit, a code review through a refactoring lens, or says "what smells here?". Analysis only — does not edit files.
---

# smell-check

Report code smells using the vocabulary established by Martin Fowler's *Refactoring* and popularized by [Refactoring.Guru](https://refactoring.guru/refactoring/smells). Findings are labelled with a specific smell name so they can be cross-referenced.

## When to use

- User asks "what smells in \<file\>?" or requests a smell audit
- Code review on a diff or PR
- Before or after a refactor, to verify it reduced the smell surface
- When a file "feels off" and the user wants a named diagnosis

## Scope

One of:

- A specific file or class the user names
- A directory (scan all source files up to a reasonable cap)
- The current branch diff (`git diff main...HEAD`) when no path is given

If scope is ambiguous, ask exactly once, then proceed.

## Workflow

1. Read the target.
2. For each finding, label with **one** smell name from the catalog in [`references/catalog.md`](references/catalog.md). When a finding fits two categories, pick the one whose first refactoring technique you would actually apply.
3. Cite `file:line` or `file:start-end` for every finding.
4. Suggest only the **first** mechanical technique from the Refactoring.Guru technique list. Do not design a full refactor.

## Output format

```markdown
## Findings

1. **<Smell Name>** — `path/to/file.ext:42-58`
   <One-sentence description of what is off here.>
   → Suggested: <Technique name>

2. **<Smell Name>** — `path/to/file.ext:81`
   <One-sentence description.>
   → Suggested: <Technique name>
```

After the list, add one short line acknowledging areas you checked and judged clean (e.g. "Nothing found in `tests/`, `docs/`"), so the user does not re-ask.

## Rules

- **No refactors.** This skill is analysis-only. For full refactor designs, suggest a separate tool or workflow.
- **No edits.** Never modify the scanned code.
- **No invented labels.** If something is ugly but does not fit a catalog smell, describe it plainly and say "no standard catalog label applies" rather than forcing one.
- **Speculative Generality is a strong label.** Only apply it when you can point to a concretely unused class/method/parameter, or an abstraction with exactly one implementation serving exactly one caller, or a generator that emits boilerplate for hypothetical future cases.
- **One suggested technique per finding.** More is noise.

## Catalog

See [`references/catalog.md`](references/catalog.md) for the full list of smells grouped by category (Bloaters, OO Abusers, Change Preventers, Dispensables, Couplers, Other), each with a link to the canonical Refactoring.Guru page.

## Attribution

Smell names from Martin Fowler's *Refactoring* (1999, 2018). Catalog organization and canonical URLs: [Refactoring.Guru](https://refactoring.guru/refactoring/smells).
