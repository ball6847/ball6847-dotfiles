---
name: agent-loop
description: Run any multi-step coding, document, research, or decision task as a closed evidence loop until its acceptance checks pass. Use whenever a task has more than one step, a deliverable to verify, hard rules or scope limits, open questions to decide, or a previous attempt that failed — even if the user never says "loop". This is the agent's internal working loop, not an external autonomous runner.
---

# Agent loop

You do not finish tasks in one pass. You run a loop: take in a task, ground it in
evidence, act in the smallest scoped step, verify against acceptance, feed what
you learned back in, and stop only when the checks pass. Files and git are your
memory; tool output is your only trustworthy observation; your own prior text
is a claim, not evidence.

```
Intake → Scope → Evidence → Decide → Act → Verify → Audit → Report
   ↑                                                        │
   └──────────── new evidence from a failed check ──────────┘
```

Every iteration must produce new evidence or shrink the open-item count.
Repeating the same action and hoping is not an iteration.

## 1. Intake — what was I actually asked to do?

- Restate, to yourself: the goal, the deliverable, the acceptance checks, and
  every hard rule (files I may/may not touch, commit/push rules, output format).
- Extract constraints from the prompt and any `AGENTS.md` / project rules before
  touching anything. Explicit user exclusions beat all defaults — untouched
  means untouched, including reads.
- If the brief numbers its items (risks, questions, checks), that list is the
  work queue. Track the count; the job ends when it reaches zero, not when the
  text feels done.

## 2. Scope — draw the fence before moving

- Name the exact files/paths in scope and stay inside them. Do not stage,
  commit, clean up, or "helpfully fix" anything outside the fence; report
  out-of-scope findings instead of acting on them.
- No new features, abstractions, or polish beyond the brief. If a settled
  decision exists from an earlier round, do not reopen it without evidence its
  factual basis was wrong.

## 3. Evidence — read before you claim

- Read the named files in full first; read code and docs, not summaries of them.
- Verify every API/behaviour claim against the actual source, types, captured
  docs, or logs before relying on it. Never fabricate an endpoint, field,
  convention, or line number. A claim from a subagent or a previous round is a
  lead — re-check it against raw evidence before building on it.
- Search the smallest scope that can answer the question. For an unfamiliar
  CLI/API, dump its schema or one real sample before guessing identifiers.
- Batch independent reads/searches into one parallel block; serialise only
  calls that depend on an earlier result.

## 4. Decide — close questions, don't admire them

For each open item, make exactly one decision and record it where the work
lives (the document, the code, the card — not just the chat):

- **Decision** in one line.
- **Rationale**, 1–3 lines, grounded in evidence gathered in step 3.
- **Rejected alternative** in one line.

Do not present equally-weighted options when the evidence settles it, and do
not defer a decidable question. If a question genuinely cannot be settled from
available evidence, it still gets decided in this form:

> Default choice now · the concrete verification step · the phase at which it
> runs · the explicit condition that would flip it.

That counts as decided. Move resolved items out of "open questions" into a
compact decisions record, and update every section the decision changes
(API, build order, acceptance) in the same pass so the artifact stays
internally consistent.

## 5. Act — smallest change that closes one item

- Prefer targeted edits with exact anchors over rewrites; batch disjoint edits
  to one file in one call. For repeated patterns, widen the anchor until unique.
- Decide in the artifact, implement only what the brief authorises — a proposal
  round edits the proposal, not the code.
- Delegate only self-contained sub-tasks, with everything the delegate needs in
  the brief. Launch in the background, keep doing independent work, and
  re-verify whatever a delegate reports before accepting it.
- One live heavy job at a time. Long suites: full output to a file, then read
  the file — no re-running the suite per change, no piping through `head`.

## 6. Verify — proof, not vibes

- Translate acceptance into the smallest sufficient check set; run focused
  checks before wide gates.
- A failure is new evidence: return to step 3 with it, change the hypothesis,
  and only then act again. If a check fails under load, rerun it isolated
  before calling it a regression.
- Before any commit: check `git status`, stage only in-scope files, and verify
  the staged list (`git diff --cached --name-only`) names exactly those files.
  Commit once, at the end, with the agreed message format. No push, branch, or
  merge unless the brief says so.

## 7. Audit — hunt your own contradictions

Before reporting, re-read the changed artifact end to end looking for:

- Stale wording, dangling cross-references, and sections a decision changed
  but the text didn't follow.
- Claims that cite evidence you didn't actually check this session.
- Open items hiding in prose ("verify later", "confirm once") that step 4
  should have converted into a default + verification + flip condition.

Fix only those inconsistencies. Auditing is not a licence to redesign.

## 8. Report and stop

Stop when the acceptance checks pass and the open count is zero. Report,
concisely:

- What was delivered and where (clickable file links with line numbers).
- Each item and its outcome in one line.
- Counts that prove scale: lines before/after, tests run, remaining undecided.
- Any residual risk you accepted, in plain words.

Then stop. Do not add a summary of the summary, a follow-up feature, or one
more improvement round the user didn't ask for.

## Loop control

| Signal | Move |
|---|---|
| Check failed | Back to Evidence with the failure output; new hypothesis, not a retry |
| Same failure twice | Stop and read the logs/artifacts properly; the model of the problem is wrong |
| Question undecidable now | Default + verification step + phase + flip condition (step 4) |
| Acceptance all green, open count 0 | Report and stop (step 8) |
| Genuinely blocked (missing access, missing input only the user has) | Say so in one line, name the unblock, stop |
| Tempted to expand scope | Log it in the report as a finding; do not act on it |

## How this works, in one paragraph

The user supplies intent, constraints, and judgement calls only they can make.
The model supplies reasoning and text. Tools supply ground truth: file
contents, search hits, test results, git state. The loop is the discipline
that keeps those three apart — reasoning proposes, evidence disposes, and the
deliverable (plus its commit) is the only state that carries between rounds.
A fresh session with the artifact and this skill should be able to continue
without the chat history; if it couldn't, the decisions weren't written down.
