---
name: help-text-review
description: Review helper and hint text on any app screen and judge whether each string earns its place. Use when the user asks to review help text, hint text, empty-state copy, dialog warnings, or instructional microcopy; when they say a screen has too many words, feels naggy, or explains things the UI should make obvious; or when they ask whether a helper string means the UI itself is badly designed.
---

# Help text review

Every helper string on a screen is a suspect. The UI should make its own meaning clear through labels, states, and affordances. A helper string earns its place only when it tells the user something the UI cannot show. If a string restates what the UI already enforces or displays, the string is the symptom: delete the string, and only redesign the UI if users still misunderstand without it.

## Procedure

1. Collect every helper string in scope: hints under fields, banners, inline notes, dialog warning bullets, empty-state guidance, and toast explanations. Labels, titles, button text, and values are not helper strings and are out of scope.
2. For each string, find the UI element that already communicates the same fact: a disabled control, a missing affordance, a selection state, a dialog consequence list, or the absence of results. Name the element with its location.
3. Give one verdict per string: DELETE, KEEP, or REWRITE. One line of evidence each. If the right answer is no text, say what already carries the meaning instead.
4. Report in the table format below, most deletable first. Then list the top 3 deletions.

## Verdict rules

DELETE when the string restates something the UI already enforces or shows. A past date with no checkbox needs no line saying past dates cannot change. A filter sitting directly above results needs no line saying results follow the filter. Deleting is the fix; do not propose a redesign unless there is evidence users misunderstand without the string.

KEEP when the string states an invisible consequence: effects outside the screen, effects in the future, or effects on other people. A reverted price reaching the channel manager, an action notifying another team, or a change taking effect tomorrow are invisible and earn text. Keep at most the lines that name such consequences.

REWRITE when the fact is invisible but the string is wordy, hedged, or uses system terms instead of the user's words. Halve the words, use the terms already on the screen, and front-load the consequence.

Empty states get one line: the fact, then what to do next, and only if the next step is not already the obvious control on the screen.

## Report format

```
| Verdict | String (exact, quoted) | Where | UI already says it, or why it is invisible |
  …rows, DELETE first, then REWRITE, then KEEP…
Top 3 to delete:
1. <string> — <what carries the meaning instead>
2. …
3. …
```

Write "none found" rather than dropping a section. Quote each string exactly. Never invent strings that are not on the screen.
