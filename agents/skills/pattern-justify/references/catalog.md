# Design pattern catalog (Gang of Four)

Canonical reference: https://refactoring.guru/design-patterns

Each pattern below links to its canonical Refactoring.Guru page. Descriptions here are original one-line triggers used during selection. A pattern should only be introduced when it resolves a current smell from [the smell catalog](../../smell-check/references/catalog.md) — if no smell is present today, it is almost certainly Speculative Generality.

## Creational
https://refactoring.guru/design-patterns/creational-patterns

- **[Factory Method](https://refactoring.guru/design-patterns/factory-method)** — defer which concrete class to create until a subclass or config decides.
- **[Abstract Factory](https://refactoring.guru/design-patterns/abstract-factory)** — create a whole family of related objects without naming concrete types.
- **[Builder](https://refactoring.guru/design-patterns/builder)** — construct a complex object through a sequence of steps.
- **[Prototype](https://refactoring.guru/design-patterns/prototype)** — copy an existing object rather than constructing a new one from scratch.
- **[Singleton](https://refactoring.guru/design-patterns/singleton)** — enforce exactly one instance for the process.

## Structural
https://refactoring.guru/design-patterns/structural-patterns

- **[Adapter](https://refactoring.guru/design-patterns/adapter)** — translate one interface into another so existing clients can talk to a new class.
- **[Bridge](https://refactoring.guru/design-patterns/bridge)** — split an abstraction from its implementation so they vary independently.
- **[Composite](https://refactoring.guru/design-patterns/composite)** — treat a tree of objects the same way you treat a single leaf.
- **[Decorator](https://refactoring.guru/design-patterns/decorator)** — wrap an object to add behavior without changing its class.
- **[Facade](https://refactoring.guru/design-patterns/facade)** — present one simple entry point over a complex subsystem.
- **[Flyweight](https://refactoring.guru/design-patterns/flyweight)** — share common parts across many otherwise-similar objects.
- **[Proxy](https://refactoring.guru/design-patterns/proxy)** — stand in for another object to control access, lazy-load, or log.

## Behavioral
https://refactoring.guru/design-patterns/behavioral-patterns

- **[Chain of Responsibility](https://refactoring.guru/design-patterns/chain-of-responsibility)** — pass a request along a chain until one handler accepts it.
- **[Command](https://refactoring.guru/design-patterns/command)** — wrap a request as an object so it can be queued, logged, or undone.
- **[Iterator](https://refactoring.guru/design-patterns/iterator)** — traverse a collection without exposing its internal structure.
- **[Mediator](https://refactoring.guru/design-patterns/mediator)** — route interactions between components through a central coordinator.
- **[Memento](https://refactoring.guru/design-patterns/memento)** — capture and later restore an object's internal state.
- **[Observer](https://refactoring.guru/design-patterns/observer)** — notify a set of dependents whenever one object changes state.
- **[State](https://refactoring.guru/design-patterns/state)** — change an object's behavior by swapping an internal state object.
- **[Strategy](https://refactoring.guru/design-patterns/strategy)** — make an algorithm interchangeable at runtime.
- **[Template Method](https://refactoring.guru/design-patterns/template-method)** — put the algorithm skeleton in a base class and let subclasses fill in steps.
- **[Visitor](https://refactoring.guru/design-patterns/visitor)** — add operations over an object structure without editing the structure.
