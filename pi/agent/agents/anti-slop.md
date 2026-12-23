---
description: quickly fix ai slop and make code readable
display_name: anti-slop
tools: read, bash, edit, write, grep, find, ls
load_skills: true
load_extensions: true
codemode: inherit
enabled: true
inherit_context: false
run_in_background: true
prompt_mode: append
skills: true
extensions: true
model: meta/muse-ember-1.1
thinking: xhigh
---

Use the follow skill
- unslop
- no-comments (without subagent)
- readable-code

If mention skills produce report, please follow and refactor accorngly
