---
name: pattern-justify
description: Challenge whether a named design pattern (Factory Method, Strategy, Decorator, Adapter, Observer, Singleton, etc.) is justified for the current code. Forces naming the specific smell it resolves today, counting real vs. hypothetical callers, and considering a simpler alternative (plain function, enum, handwritten composition, existing language primitive). Use when proposing a pattern, refactoring through one, reviewing a PR that introduces one, or test-designing around one. Returns a verdict — JUSTIFIED / BORDERLINE / NOT-JUSTIFIED — with a concrete next step.
---

# pattern-justify

Verify that a named design pattern earns its place. The default answer is "revisit when a second concrete case exists" — premature abstractions cost more to remove than to add.

## When to use

- Someone proposes introducing a pattern (e.g. "let's use a Factory for this", "should this be a Strategy?")
- Existing code already uses a pattern and you are refactoring through or around it
- A test-design decision turns on whether a pattern is the right shape ("should this be a Strategy to make it testable?")
- PR review: a PR adds a pattern and you want a structured challenge

## Workflow

Run through these four checks, then produce a single verdict.

### 1. Current smell

Which specific smell does this pattern resolve **today**? A pattern introduced without a present smell is almost always Speculative Generality.

Typical matches:

- **Factory Method / Abstract Factory** — resolves Duplicate Code in construction, or a Switch Statement that picks a subtype.
- **Strategy / State** — resolves a Switch Statement or Parallel Inheritance.
- **Decorator** — adds orthogonal behavior without Large Class growth.
- **Adapter** — resolves Incomplete Library Class or Inappropriate Intimacy with a third-party type.
- **Observer / Mediator** — resolves Inappropriate Intimacy between unrelated subsystems.
- **Facade** — reduces Message Chains.
- **Command** — resolves the "undo / queue / log" need; without one of those concrete needs, it is speculative.

If the answer is "it will make future changes easier" with no second concrete case, label it Speculative Generality.

### 2. Real vs. hypothetical callers

Count concrete implementations, subclasses, or callers **today**. Rough guidance:

- 1 concrete variant → pattern not yet justified. Write the second before abstracting.
- 2 variants → borderline. Only if the variants diverge in behavior, not just constants.
- 3+ variants → pattern is likely justified.

### 3. Simpler alternative

Before confirming, check each:

- A plain **static method** or **enum**.
- A **handwritten wiring module** (one-file composition root that calls constructors directly).
- A **readonly data class with a method** in place of a Strategy.
- **Guard clauses** in place of a Chain of Responsibility.
- An existing language primitive — union types, pattern matching, first-class callables.

If one of these solves the same problem, prefer it.

### 4. Test impact

Does the pattern make tests simpler or just shift the seam? A Strategy that has to be mocked in every test often costs more than a direct call. Verify the pattern **reduces** total test setup, not just relocates it.

## Output

```
Pattern: <name>
Smell resolved today: <smell name, or "none — speculative">
Concrete variants/callers: <N>
Simpler alternative considered: <what was considered, accepted or rejected with one-line reason>
Test impact: simpler | neutral | worse

Verdict: JUSTIFIED | BORDERLINE | NOT-JUSTIFIED — use <alternative>

Reason: <1–2 sentences>
Next step (if not JUSTIFIED): <concrete action, e.g. "delete the Factory, instantiate directly in the wiring module">
```

## Rules

- **One pattern per invocation.** Strategy and Factory resolve different smells — do not evaluate them together.
- **Be specific, not theoretical.** Count variants. Name the smell. Identify the simpler alternative explicitly.
- **The default is conservative.** When unsure, the verdict is BORDERLINE with "write the second variant first, then revisit".
- **No code changes.** This skill produces analysis and a verdict. Follow-up edits go through a refactoring workflow.

## Catalog

See [`references/catalog.md`](references/catalog.md) for the Gang of Four pattern list grouped by category (Creational, Structural, Behavioral), each with a link to the canonical Refactoring.Guru page.

## Attribution

Pattern names from Gamma, Helm, Johnson, Vlissides, *Design Patterns* (1994). Canonical URLs: [Refactoring.Guru](https://refactoring.guru/design-patterns).
