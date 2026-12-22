/**
 * Strip Skills from System Prompt
 *
 * Removes all skills from the system prompt so they are not advertised to the model.
 * Skills remain available via /skill:name commands but won't appear in the system prompt.
 *
 * Usage:
 *   Copy to ~/.pi/agent/extensions/strip-skills.ts
 *   Or load with: pi -e ./strip-skills.ts
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function stripSkills(pi: ExtensionAPI) {
  pi.on("before_agent_start", (event) => {
    if (event.systemPromptOptions?.skills) {
      event.systemPromptOptions.skills = [];
    }
  });
}
