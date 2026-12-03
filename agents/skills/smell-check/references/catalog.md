# Code smell catalog

Canonical reference: https://refactoring.guru/refactoring/smells

Each smell below links to its canonical Refactoring.Guru page for the mechanical how-to. Short descriptions in this file are original triggers written for this skill; they do not reproduce Refactoring.Guru's own "Signs and Symptoms" prose. The smell concepts themselves originate with Martin Fowler's *Refactoring* (1999, 2018).

## Bloaters
https://refactoring.guru/refactoring/smells/bloaters — code or constructs that have grown too large to reason about.

- **[Long Method](https://refactoring.guru/smells/long-method)** — a function that does too much in one place. → Extract Method, Replace Temp with Query, Replace Method with Method Object.
- **[Large Class](https://refactoring.guru/smells/large-class)** — a class accumulating unrelated responsibilities. → Extract Class, Extract Subclass, Replace Data Value with Object.
- **[Primitive Obsession](https://refactoring.guru/smells/primitive-obsession)** — using raw strings/ints/arrays where a small domain object would clarify intent. → Replace Data Value with Object, Replace Type Code with Class, Introduce Parameter Object.
- **[Long Parameter List](https://refactoring.guru/smells/long-parameter-list)** — more than a handful of parameters, often passing the same group repeatedly. → Introduce Parameter Object, Preserve Whole Object, Replace Parameter with Method Call.
- **[Data Clumps](https://refactoring.guru/smells/data-clumps)** — the same group of variables travelling together across many signatures. → Extract Class, Introduce Parameter Object, Move Field.

## Object-Orientation Abusers
https://refactoring.guru/refactoring/smells/oo-abusers — misuses of OO mechanisms.

- **[Switch Statements](https://refactoring.guru/smells/switch-statements)** — a branching block that selects behavior by type or mode. → Replace Conditional with Polymorphism, Extract Method, Consolidate Conditional Expression.
- **[Temporary Field](https://refactoring.guru/smells/temporary-field)** — a field set only in certain conditions and empty otherwise. → Extract Class, Move Method, Introduce Parameter Object.
- **[Refused Bequest](https://refactoring.guru/smells/refused-bequest)** — a subclass that inherits methods it does not use or overrides with exceptions. → Push Down Method, Extract Superclass, Replace Inheritance with Delegation.
- **[Alternative Classes with Different Interfaces](https://refactoring.guru/smells/alternative-classes-with-different-interfaces)** — two classes doing the same job under different method names. → Rename Method, Extract Superclass, Extract Interface.

## Change Preventers
https://refactoring.guru/refactoring/smells/change-preventers — structural issues that make future changes expensive.

- **[Divergent Change](https://refactoring.guru/smells/divergent-change)** — a single class that must be edited for unrelated reasons. → Extract Class, Extract Method, Move Method.
- **[Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery)** — one logical change requiring edits in many places. → Move Method, Move Field, Inline Class, Extract Class.
- **[Parallel Inheritance Hierarchies](https://refactoring.guru/smells/parallel-inheritance-hierarchies)** — two hierarchies where adding a subclass on one forces a matching subclass on the other. → Move Method, Move Field, Extract Superclass, Replace Inheritance with Delegation.

## Dispensables
https://refactoring.guru/refactoring/smells/dispensables — code that earns less than it costs.

- **[Comments](https://refactoring.guru/smells/comments)** — comments compensating for code that does not explain itself. → Extract Method, Rename Method.
- **[Duplicate Code](https://refactoring.guru/smells/duplicate-code)** — the same logic appears in multiple spots; editing one copy requires remembering the others. → Extract Method, Extract Class, Pull Up Method.
- **[Lazy Class](https://refactoring.guru/smells/lazy-class)** — a class that does not pull its weight. → Inline Class, Collapse Hierarchy.
- **[Data Class](https://refactoring.guru/smells/data-class)** — fields and getters with no behavior of its own. → Move Method, Encapsulate Field.
- **[Dead Code](https://refactoring.guru/smells/dead-code)** — declarations the project no longer reaches — safe to remove without behavior change. → delete.
- **[Speculative Generality](https://refactoring.guru/smells/speculative-generality)** — abstractions added "just in case" with no current caller. → Remove Parameter, Inline Class, Collapse Hierarchy.

## Couplers
https://refactoring.guru/refactoring/smells/couplers — classes that know too much about each other.

- **[Feature Envy](https://refactoring.guru/smells/feature-envy)** — the body of a method manipulates fields that live on a different class. If it moved there, the code would read more naturally. → Extract Method, Move Method.
- **[Inappropriate Intimacy](https://refactoring.guru/smells/inappropriate-intimacy)** — two classes using each other's internals. → Move Method, Move Field, Extract Class, Hide Delegate.
- **[Message Chains](https://refactoring.guru/smells/message-chains)** — a chain of calls like `a.b().c().d()` reaching across many objects. → Hide Delegate, Extract Method.
- **[Middle Man](https://refactoring.guru/smells/middle-man)** — a class whose only job is to forward calls to another. → Remove Middle Man, Inline Class.

## Other
https://refactoring.guru/refactoring/smells/other

- **[Incomplete Library Class](https://refactoring.guru/smells/incomplete-library-class)** — a third-party class that does not quite meet your needs and cannot be edited. → Introduce Foreign Method, Introduce Local Extension.
