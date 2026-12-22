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

type SearchRoot = { dir: string; scope: "project" | "global" };

function searchRoots(cwd: string): SearchRoot[] {
	return [
		{ dir: join(cwd, ".agents", "skills"), scope: "project" },
		{ dir: join(cwd, CONFIG_DIR_NAME, "skills"), scope: "project" },
		{ dir: join(homedir(), ".agents", "skills"), scope: "global" },
		{ dir: join(getAgentDir(), "skills"), scope: "global" },
	];
}

// loadSkillsFromDir is Pi's own loader. Frontmatter, gitignore, and layout
// rules match startup discovery.
function loadRoot(root: SearchRoot): Skill[] {
	if (!existsSync(root.dir)) return [];
	try {
		return loadSkillsFromDir({ dir: root.dir, source: root.scope }).skills;
	} catch {
		return [];
	}
}

function searchSkills(
	roots: SearchRoot[],
): { byName: Map<string, { skill: Skill; scope: "project" | "global" }>; searched: string[] } {
	const byName = new Map<string, { skill: Skill; scope: "project" | "global" }>();
	const searched: string[] = [];
	for (const root of roots) {
		if (!existsSync(root.dir)) continue;
		searched.push(root.dir);
		for (const skill of loadRoot(root)) {
			if (!byName.has(skill.name)) byName.set(skill.name, { skill, scope: root.scope });
		}
	}
	return { byName, searched };
}

function formatResults(results: DiscoveredSkill[], searched: string[]): string {
	const lines = results.map((result) =>
		result.found ? `${result.name} -> ${result.path} (${result.scope})` : `${result.name} -> not found`,
	);
	lines.push("");
	lines.push(`Searched: ${searched.join(", ") || "(no skill directories exist)"}`);
	return lines.join("\n");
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
			const { byName, searched } = searchSkills(searchRoots(ctx.cwd));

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

			return {
				content: [{ type: "text", text: formatResults(results, searched) }],
				details: { results, searched },
			};
		},
	});
}
