---
name: kanban-card
description: Create a Kanban card in the house format — Goal, Context, and acceptance criteria where every criterion names its required proof (a screenshot or video of the real flow or state; source, command output, and logs are supporting evidence, never proof). Use when asked to create, write, draft, or rewrite a Kanban card, task, or ticket on the board.
---

# Kanban card

Every card uses exactly this format, plus the optional sections below when
they apply. Goal says why, acceptance criteria say what proof closes the
card. No proof posted = not done.

## Template

```markdown
Title: <verb> <thing>

## Goal
<1–2 sentences: end state + why>

## Design decision (approved)
<only when a decision is already made: the chosen option, its placement,
its defaults, and the limit it accepts>

## Fact check
<only claims the implementation rests on, each verified against the pinned
source or the live environment, with file and line or the command that
checked it>

## Context
Spec: <doc/board/scene pointer> · Files: <paths> · Out of scope: <...>

## Verification plan
<only when proof needs more than one row: the matrix of cases, negative
controls, a seeded stand-in when a live demo is impossible, and the rule
that every screenshot is read back before work continues. For agent or
UI work the flow is the proof: the chat or user action invoking the
feature, on camera, then the resulting state>

## Implementation sketch
<only when the approach is already decided: numbered steps, files, and the
skills to run in order (start mode, smoke test, cleanup pass, review)>

## Acceptance criteria
1. <check> — Proof: screenshot of <screen/state> showing <expected result>, at <path>
2. <check> — Proof: video of <flow: start state, the action, end state> showing <expected result>, at <path>
3. All project gates pass — checked by `<gate commands>`; their output is supporting evidence, not proof.

## Done = proof posted
Proof is a screenshot or a video of the real flow or state, read back
after capture. Source code, command output, and log excerpts are
supporting evidence only: they can explain a proof, they never close
an AC alone. An end-state shot proves the state only; a claim about
an action or invocation needs the action in the frame.
If this card delivers as a PR/MR: put one proof item per AC in the PR/MR
description (screenshot or video) and comment the PR/MR link
on this card. Otherwise comment the proofs on this card directly.
All proofs must be secret-redacted. A proof exposing a secret fails the
card: remove it, rotate the secret, repost redacted.
No proof = not done, whatever the lane says.
```

## Rules

1. Title is a verb + thing ("Delete lease from code"), never a phrase or question.
2. Goal = end state + why, 1–2 sentences. No tasks, no steps.
3. Context holds pointers only (IDs, paths, known risks, decisions already made,
   out of scope). Never paste spec or code content into the card.
4. Every AC is falsifiable and names its proof: a screenshot or a video
   of the real flow or state, plus the expected result visible in it.
   Source code, command output, and logs are supporting evidence and
   never close an AC alone. If a check cannot fail, it is not an AC.
5. No implementation steps unless the approach is already decided; the
   implementer chooses how. Open decisions are stated in Context as decisions
   for the implementer, with the constraint that matters.
6. Include the project's gates as one AC (from AGENTS.md or equivalent when
   present) instead of repeating them as a separate section.
7. Cap each section at 5 bullets/lines where possible. Longer means the card
   is probably two cards.
8. Security: every proof must be secret-redacted before posting — tokens,
   passwords, private keys, auth headers, env values, credential-bearing
   URLs, and secrets visible in screenshots. Show shape, not value
   (`<redacted>`, first 4 chars max if identity matters). A proof that
   exposes a secret is never acceptable: delete the proof, rotate the
   secret, repost redacted, and the AC counts as unproven until then.
9. Design decision (approved) holds a decision already made, never an open
   one. Rule 5 still governs open decisions: they stay in Context.
10. Fact check verifies every load-bearing claim against the pinned source
    (file and line) or the live environment before anyone codes. A claim
    nobody checked does not belong on the card.
11. Verification plan is a matrix when one proof row cannot show the work:
    name the cases, the negative control, and any seeded stand-in for a
    case that cannot run live, with why the stand-in still proves it.
    A screenshot counts only after it is read back; capture alone is not
    proof, and work does not continue past an unread screenshot.
12. Implementation sketch names the skills to run and their order when the
    board or the project requires them (start mode, smoke test, cleanup
    pass before review). A sketch without a decided approach violates
    rule 5.

## Procedure

1. Search the board (`kanban search`) for a duplicate before creating.
2. Create in Backlog unless the user names a lane.
3. Report the new card's key (e.g. `RIG-2`) and nothing else extraneous.
4. Rewriting an existing card: preserve every decision it already encodes;
   change format, not meaning, and say what you dropped if anything.

## Verifying a card is done (for implementers)

- Proof goes where the work is reviewed: if the card delivers as a PR/MR,
  the proofs (in AC order) go in the PR/MR description and the card gets
  one comment linking that PR/MR. If there is no PR/MR, the proofs go in
  a comment on the card itself.
- Proof is a screenshot or a video, read back after capture. Source code,
  command output, and logs are supporting evidence: quote them beside
  the proof when they help, never in place of it. A shot of an end state
  proves that state only; when the AC claims an action ran, the frame
  must show the action or its invocation.
- Before posting any proof, scan it for secrets and redact: crop or blur
  screenshot and video regions showing credentials, mask values in any
  supporting output, never include `.env` contents or full tokens. When
  in doubt, redact more — shape and exit codes carry the point.
- Screenshots and videos live where the repo keeps evidence; the comment
  gives the path, never just "verified".
- If any AC has no matching proof, the card is not done — move it back,
  say which proof is missing.
- Card comments carry the working record, in this order when they apply:
  a labeled sub-task result (`<CARD>-<n>`), gate counts before and after
  the change, an independent read-only review with each finding tracked
  to a fix or a rejection, and a Done comment with a short retro (time
  span, what went wrong, what was slow). A gate failure counts as
  pre-existing only when the same failure is shown on the clean baseline.
- Only the coordinator session moves the card. A delegated session that
  moves a lane early gets restored, and the move is named in the retro.
