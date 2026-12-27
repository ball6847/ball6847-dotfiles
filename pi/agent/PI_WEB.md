## Subagent delegation (pi-web only)

- Use the `Agent` tool for all subagent delegation.
- Do NOT use `spawn_agent`, `check_subagents`, `send_to_subagent`, `cancel_subagent`, `run_workflow`, `workflow_control`, or `ask_vibe` for delegation.
- If a task needs background/parallel work, launch multiple `Agent` calls with `run_in_background=true` instead.
