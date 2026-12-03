# Refactoring technique catalog

Canonical reference: https://refactoring.guru/refactoring/techniques

Each technique below links to its canonical Refactoring.Guru page for the full mechanical steps. Descriptions here are original one-line triggers used during selection.

## Composing Methods
https://refactoring.guru/refactoring/techniques/composing-methods

- **[Extract Method](https://refactoring.guru/extract-method)** — pull a code fragment into a named function.
- **[Inline Method](https://refactoring.guru/inline-method)** — replace a trivial method call with its body.
- **[Extract Variable](https://refactoring.guru/extract-variable)** — name a complex sub-expression.
- **[Inline Temp](https://refactoring.guru/inline-temp)** — remove a variable used only once.
- **[Replace Temp with Query](https://refactoring.guru/replace-temp-with-query)** — turn a computed temp into a method.
- **[Split Temporary Variable](https://refactoring.guru/split-temporary-variable)** — give each purpose its own variable.
- **[Remove Assignments to Parameters](https://refactoring.guru/remove-assignments-to-parameters)** — stop mutating incoming parameters.
- **[Replace Method with Method Object](https://refactoring.guru/replace-method-with-method-object)** — extract a complex method into its own class.
- **[Substitute Algorithm](https://refactoring.guru/substitute-algorithm)** — swap the body for a clearer or faster equivalent.

## Moving Features between Objects
https://refactoring.guru/refactoring/techniques/moving-features-between-objects

- **[Move Method](https://refactoring.guru/move-method)** — relocate a method to the class whose data it uses.
- **[Move Field](https://refactoring.guru/move-field)** — relocate a field to its more natural owner.
- **[Extract Class](https://refactoring.guru/extract-class)** — split a class whose responsibilities have diverged.
- **[Inline Class](https://refactoring.guru/inline-class)** — fold a too-small class back into its caller.
- **[Hide Delegate](https://refactoring.guru/hide-delegate)** — encapsulate a delegation chain behind a single method.
- **[Remove Middle Man](https://refactoring.guru/remove-middle-man)** — let callers talk to the delegate directly when the middle man adds nothing.
- **[Introduce Foreign Method](https://refactoring.guru/introduce-foreign-method)** — add a helper alongside a class you cannot edit.
- **[Introduce Local Extension](https://refactoring.guru/introduce-local-extension)** — wrap a third-party class with a subclass or adapter.

## Organizing Data
https://refactoring.guru/refactoring/techniques/organizing-data

- **[Self Encapsulate Field](https://refactoring.guru/self-encapsulate-field)** — access fields through accessors even inside the class.
- **[Replace Data Value with Object](https://refactoring.guru/replace-data-value-with-object)** — promote a primitive to a small object with behavior.
- **[Change Value to Reference](https://refactoring.guru/change-value-to-reference)** / **[Change Reference to Value](https://refactoring.guru/change-reference-to-value)** — flip between shared instance and copied value semantics.
- **[Replace Array with Object](https://refactoring.guru/replace-array-with-object)** — name the array's positional meaning.
- **[Duplicate Observed Data](https://refactoring.guru/duplicate-observed-data)** — keep UI state and domain state in sync.
- **[Change Unidirectional Association to Bidirectional](https://refactoring.guru/change-unidirectional-association-to-bidirectional)** / **[Change Bidirectional Association to Unidirectional](https://refactoring.guru/change-bidirectional-association-to-unidirectional)** — adjust association direction.
- **[Replace Magic Number with Symbolic Constant](https://refactoring.guru/replace-magic-number-with-symbolic-constant)** — name literal values.
- **[Encapsulate Field](https://refactoring.guru/encapsulate-field)** / **[Encapsulate Collection](https://refactoring.guru/encapsulate-collection)** — gate direct access.
- **[Replace Type Code with Class](https://refactoring.guru/replace-type-code-with-class)** / **[Subclasses](https://refactoring.guru/replace-type-code-with-subclasses)** / **[State-Strategy](https://refactoring.guru/replace-type-code-with-state-strategy)** — replace type tags with type systems.
- **[Replace Subclass with Fields](https://refactoring.guru/replace-subclass-with-fields)** — collapse trivial subclasses into a flag.

## Simplifying Conditional Expressions
https://refactoring.guru/refactoring/techniques/simplifying-conditional-expressions

- **[Decompose Conditional](https://refactoring.guru/decompose-conditional)** — name each branch condition.
- **[Consolidate Conditional Expression](https://refactoring.guru/consolidate-conditional-expression)** — combine same-result branches.
- **[Consolidate Duplicate Conditional Fragments](https://refactoring.guru/consolidate-duplicate-conditional-fragments)** — pull shared code out of both branches.
- **[Remove Control Flag](https://refactoring.guru/remove-control-flag)** — use break/return instead of a boolean flag.
- **[Replace Nested Conditional with Guard Clauses](https://refactoring.guru/replace-nested-conditional-with-guard-clauses)** — early-return the edge cases.
- **[Replace Conditional with Polymorphism](https://refactoring.guru/replace-conditional-with-polymorphism)** — dispatch by type instead of by switch.
- **[Introduce Null Object](https://refactoring.guru/introduce-null-object)** — represent "nothing" as a real object.
- **[Introduce Assertion](https://refactoring.guru/introduce-assertion)** — make an implicit precondition explicit.

## Simplifying Method Calls
https://refactoring.guru/refactoring/techniques/simplifying-method-calls

- **[Rename Method](https://refactoring.guru/rename-method)** — use a name that reveals intent.
- **[Add Parameter](https://refactoring.guru/add-parameter)** / **[Remove Parameter](https://refactoring.guru/remove-parameter)** — adjust the signature.
- **[Separate Query from Modifier](https://refactoring.guru/separate-query-from-modifier)** — a method should read state or change it, not both.
- **[Parameterize Method](https://refactoring.guru/parameterize-method)** — fold several similar methods into one with a parameter.
- **[Replace Parameter with Explicit Methods](https://refactoring.guru/replace-parameter-with-explicit-methods)** — split a flag parameter into distinct methods.
- **[Preserve Whole Object](https://refactoring.guru/preserve-whole-object)** — pass the object, not its extracted fields.
- **[Replace Parameter with Method Call](https://refactoring.guru/replace-parameter-with-method-call)** — let the callee compute what it needs.
- **[Introduce Parameter Object](https://refactoring.guru/introduce-parameter-object)** — group related parameters.
- **[Remove Setting Method](https://refactoring.guru/remove-setting-method)** / **[Hide Method](https://refactoring.guru/hide-method)** — shrink the public surface.
- **[Replace Constructor with Factory Method](https://refactoring.guru/replace-constructor-with-factory-method)** — give construction a name.
- **[Replace Error Code with Exception](https://refactoring.guru/replace-error-code-with-exception)** / **[Replace Exception with Test](https://refactoring.guru/replace-exception-with-test)** — choose the right failure idiom.

## Dealing with Generalization
https://refactoring.guru/refactoring/techniques/dealing-with-generalization

- **[Pull Up Field](https://refactoring.guru/pull-up-field)** / **[Method](https://refactoring.guru/pull-up-method)** / **[Constructor Body](https://refactoring.guru/pull-up-constructor-body)** — promote shared members to the parent.
- **[Push Down Field](https://refactoring.guru/push-down-field)** / **[Method](https://refactoring.guru/push-down-method)** — demote members used by only one subclass.
- **[Extract Subclass](https://refactoring.guru/extract-subclass)** / **[Superclass](https://refactoring.guru/extract-superclass)** / **[Interface](https://refactoring.guru/extract-interface)** — introduce a new abstraction based on actual usage.
- **[Collapse Hierarchy](https://refactoring.guru/collapse-hierarchy)** — merge a parent and its only child.
- **[Form Template Method](https://refactoring.guru/form-template-method)** — put the shared algorithm in the parent, the varying steps in children.
- **[Replace Inheritance with Delegation](https://refactoring.guru/replace-inheritance-with-delegation)** / **[Replace Delegation with Inheritance](https://refactoring.guru/replace-delegation-with-inheritance)** — switch between composition and inheritance based on which fits.
