---
name: kanban-card
description: Create a Kanban card in the house format — Goal, Context, and acceptance criteria where every criterion names its required proof (command output, screenshot, log, link). Use when asked to create, write, draft, or rewrite a Kanban card, task, or ticket on the board.
---

# Kanban card

Every card uses exactly this format. Goal says why, acceptance criteria say
what proof closes the card. No proof posted = not done.

## Template

```markdown
Title: <verb> <thing>

## Goal
<1–2 sentences: end state + why>

## Context
Spec: <doc/board/scene pointer> · Files: <paths> · Out of scope: <...>

## Acceptance criteria
1. <check> — Proof: `<command>` output showing <expected result>
2. <check> — Proof: screenshot of <screen/state> at <path>
3. <check> — Proof: log excerpt from <file/service> containing <line>
4. All project gates pass — Proof: gate command outputs

## Done = proof posted
If this card delivers as a PR/MR: put one proof item per AC in the PR/MR
description (output, screenshot, log excerpt) and comment the PR/MR link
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
4. Every AC is falsifiable and names its proof type — command output,
   screenshot, log excerpt, or link — plus the expected value in it.
   If a check cannot fail, it is not an AC.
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
- Command proofs must be re-runnable by a second agent verbatim.
- Before posting any proof, scan it for secrets and redact: mask values in
  command output and logs, crop or blur screenshot regions showing
  credentials, never include `.env` contents or full tokens. When in
  doubt, redact more — shape and exit codes prove the point.
- Screenshots and logs live where the repo keeps evidence; the comment
  gives the path, never just "verified".
- If any AC has no matching proof, the card is not done — move it back,
  say which proof is missing.
