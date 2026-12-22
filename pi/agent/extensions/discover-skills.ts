/**
 * Discover Skills Extension
 *
 * Registers the "discover_skills" tool so the agent can locate skills on disk
 * on demand, without them being advertised in the system prompt.
 *
 * Search order (first match per skill name wins), mirroring how Pi discovers skills:
 *   1. <cwd>/.agents/skills      (project, Agent Skills spec)
 *   2. <cwd>/.pi/skills          (project, this Pi's config dir)
 *   3. ~/.agents/skills          (global, Agent Skills spec)
 *   4. ~/.pi/agent/skills        (global, this Pi's agent dir)
 *
 * Uses Pi's own loadSkillsFromDir() so discovery semantics (frontmatter name,
 * description requirement, gitignore handling, SKILL.md layout) are identical
 * to what Pi itself does at startup.
 *
 * Usage:
 *   Copy to ~/.pi/agent/extensions/discover-skills.ts
 *   Or load with: pi -e ./discover-skills.ts
 */

import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { Type } from "typebox";
import {
	CONFIG_DIR_NAME,
	getAgentDir,
	loadSkillsFromDir,
	type ExtensionAPI,
	type Skill,
} from "@earendil-works/pi-coding-agent";

const DiscoverSkillsParams = Type.Object({
	names: Type.Array(Type.String(), {
		description: 'Skill names to locate, e.g. ["pdf-tools", "git-checkpoint"]',
	}),
});

interface DiscoveredSkill {
	name: string;
	found: boolean;
	path?: string;
	baseDir?: string;
	scope?: "project" | "global";
}

export default function discoverSkills(pi: ExtensionAPI) {
	pi.registerTool({
		name: "discover_skills",
		label: "Discover Skills",
		description:
			"Locate skills on disk by name. Searches project skills then global skills in the same order Pi discovers them. " +
			"Returns the SKILL.md path of the first match for each requested name. Use when a task needs a skill that was " +
			"not listed in the system prompt, then read the returned SKILL.md file for its instructions.",
		parameters: DiscoverSkillsParams,

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const cwd = ctx.cwd;
			const roots: Array<{ dir: string; scope: "project" | "global" }> = [
				{ dir: join(cwd, ".agents", "skills"), scope: "project" },
				{ dir: join(cwd, CONFIG_DIR_NAME, "skills"), scope: "project" },
				{ dir: join(homedir(), ".agents", "skills"), scope: "global" },
				{ dir: join(getAgentDir(), "skills"), scope: "global" },
			];

			// Load each root with Pi's own skill loader. First root to provide a
			// name wins, matching Pi's collision handling.
			const byName = new Map<string, { skill: Skill; scope: "project" | "global" }>();
			const searched: string[] = [];
			for (const root of roots) {
				if (!existsSync(root.dir)) continue;
				searched.push(root.dir);
				try {
					const { skills } = loadSkillsFromDir({ dir: root.dir, source: root.scope });
					for (const skill of skills) {
						if (!byName.has(skill.name)) {
							byName.set(skill.name, { skill, scope: root.scope });
						}
					}
				} catch {
					// Unreadable root: skip, other roots still searched.
				}
			}

			const results: DiscoveredSkill[] = params.names.map((name) => {
				const hit = byName.get(name);
				if (!hit) return { name, found: false };
				return {
					name,
					found: true,
					path: hit.skill.filePath,
					baseDir: hit.skill.baseDir,
					scope: hit.scope,
				};
			});

			const lines = results.map((r) =>
				r.found
					? r.name + " -> " + r.path + " (" + r.scope + ")"
					: r.name + " -> not found",
			);
			lines.push("");
			lines.push("Searched: " + (searched.join(", ") || "(no skill directories exist)"));

			return {
				content: [{ type: "text", text: lines.join("\n") }],
				details: { results, searched },
			};
		},
	});
}
