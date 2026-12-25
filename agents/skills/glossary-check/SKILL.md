---
name: glossary-check
description: "Review PRDs, plans, docs, and code diffs for consistent business terminology against the workspace GLOSSARY.md. Use as a quality gate before finalizing a PRD, plan, or code diff that introduces domain wording, whenever terms must match a canonical glossary, or when the user asks to check wording, terms, or naming against a glossary. Skips cleanly when no GLOSSARY.md exists."
---

# Glossary Check

Enforce the canonical business terms in `GLOSSARY.md` across PRDs, plans, and
code diffs. The glossary is the single source of truth. Read it every run.
Never hardcode terms in this skill.

## Locate the glossary

1. Use the path the user gives.
2. Otherwise use `GLOSSARY.md` at the workspace root.
3. If no glossary exists, stop and report "no glossary found". Do not invent
   terms.

## Steps

1. Read the glossary fully: domain terms, user roles, statuses, products and
   pages, and the Avoid list.
2. Scan the artifact under review:
   - Every Avoid entry: the avoided word must not appear where its canonical
     replacement is meant. Example: if the glossary replaces "hotel" with
     "property", the text must say "property", not "hotel".
   - Canonical terms used consistently. Flag synonyms or paraphrases the
     glossary does not define.
   - Enumerated values, such as statuses, types, and codes, come only from the
     active lists. Deprecated entries never appear in prose or new code.
3. Report each violation with its location and the canonical replacement.

## Output

- Verdict: PASS (clean) or FAIL (violations found)
- One line per violation: location, term found, canonical term to use
- Code scope: only added/changed lines in the diff. Never demand renames of
  pre-existing identifiers.