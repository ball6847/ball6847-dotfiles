import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Skills stay available via /skill:name. Only the prompt listing is removed.
export default function stripSkills(pi: ExtensionAPI) {
  pi.on("before_agent_start", (event) => {
    if (!event.systemPromptOptions?.skills) return;
    event.systemPromptOptions.skills = [];
  });
}
