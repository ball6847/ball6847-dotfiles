import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "fs";
import { homedir } from "os";
import { dirname, join, resolve } from "path";
import { Type } from "typebox";
import {
	CONFIG_DIR_NAME,
	getAgentDir,
	loadSkillsFromDir,
	type ExtensionAPI,
	type ResourceDiagnostic,
	type Skill,
} from "@earendil-works/pi-coding-agent";

const DiscoverSkillsParams = Type.Object({
	query: Type.Optional(
		Type.String({ description: "Task to match against skill names and descriptions" }),
	),
	names: Type.Optional(
		Type.Array(Type.String(), {
			description: 'Exact skill names to locate, e.g. ["pdf-tools", "git-checkpoint"]',
		}),
	),
	limit: Type.Optional(
		Type.Integer({ description: "Max ranked query-fill results (default 5, clamped 1..20)" }),
	),
	include: Type.Optional(
		Type.Union([Type.Literal("path"), Type.Literal("full")], {
			description: 'Result detail level; "full" inlines the first found skill',
		}),
	),
	refresh: Type.Optional(
		Type.Boolean({ description: "Force a rescan instead of using any cached scan" }),
	),
});

interface DiscoveredSkill {
	name: string;
	found: boolean;
	path?: string;
	baseDir?: string;
	scope?: "project" | "global";
	description?: string;
	score?: number;
	why?: string[];
	modelInvocation?: boolean;
}

type SearchRoot = { dir: string; scope: "project" | "global" };
type Kind = "exact" | "ranked" | "list" | "miss";

const STOPWORDS = new Set([
	"a",
	"an",
	"the",
	"of",
	"for",
	"to",
	"in",
	"on",
	"and",
	"or",
	"with",
	"how",
	"do",
]);

function canonicalCwd(cwd: string): string {
	try {
		return realpathSync(cwd);
	} catch {
		return resolve(cwd);
	}
}

function hasGit(dir: string): boolean {
	return existsSync(join(dir, ".git"));
}

function filesystemRoot(dir: string): string {
	let current = resolve(dir);
	while (dirname(current) !== current) current = dirname(current);
	return current;
}

function findWalkStop(cwd: string): string {
	let dir = resolve(cwd);
	while (true) {
		if (hasGit(dir)) return dir;
		const parent = dirname(dir);
		if (parent === dir) return dir;
		dir = parent;
	}
}

// Core parity (dist/core/package-manager.js collectAncestorAgentsSkillDirs +
// findGitRepoRoot): name collisions keep the first discovered skill, so this
// served-root order is first-wins; and the .agents ancestor walk stops after
// the first ancestor containing .git (file or dir), otherwise it continues to
// the filesystem root. cwd <CONFIG_DIR_NAME>/skills stays cwd-only.
function buildRoots(cwd: string, knownWalkStop?: string): { roots: SearchRoot[]; walkStop: string } {
	const walkStop = knownWalkStop ?? findWalkStop(cwd);
	const homeAgents = join(homedir(), ".agents", "skills");
	const samePath = (a: string, b: string) => resolve(a) === resolve(b) || realPath(a) === realPath(b);
	const roots: SearchRoot[] = [];
	const pushAgents = (dir: string, scope: "project" | "global") => {
		const candidate = join(dir, ".agents", "skills");
		// Core serves ~/.agents/skills once, as the global root.
		if (scope === "project" && samePath(candidate, homeAgents)) return;
		roots.push({ dir: candidate, scope });
	};
	pushAgents(cwd, "project");
	roots.push({ dir: join(cwd, CONFIG_DIR_NAME, "skills"), scope: "project" });
	if (resolve(cwd) !== walkStop) {
		let dir = dirname(resolve(cwd));
		while (true) {
			pushAgents(dir, "project");
			if (dir === walkStop) break;
			const parent = dirname(dir);
			if (parent === dir) break;
			dir = parent;
		}
	}
	roots.push({ dir: homeAgents, scope: "global" });
	roots.push({ dir: join(getAgentDir(), "skills"), scope: "global" });
	return { roots, walkStop };
}

function walkChanged(cwd: string, memoizedStop: string): boolean {
	let dir = resolve(cwd);
	while (true) {
		if (hasGit(dir)) return dir !== memoizedStop;
		if (dir === memoizedStop) return memoizedStop !== filesystemRoot(cwd);
		const parent = dirname(dir);
		if (parent === dir) return true;
		dir = parent;
	}
}

const IGNORE_FILE_NAMES = new Set([".gitignore", ".ignore", ".fdignore"]);

function fingerprintRoot(rootDir: string): { fp: string; unreadable: boolean } {
	if (!existsSync(rootDir)) return { fp: "absent", unreadable: false };
	let rootEntries: string[];
	try {
		rootEntries = readdirSync(rootDir).sort();
	} catch {
		return { fp: "unreadable", unreadable: true };
	}
	const files: [string, number][] = [];
	let unreadable = false;
	const visited = new Set<string>();
	const walk = (dir: string, isRoot: boolean) => {
		const real = realPath(dir);
		if (visited.has(real)) return;
		visited.add(real);
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			unreadable = true;
			return;
		}
		for (const entry of entries) {
			const full = join(dir, entry.name);
			if (IGNORE_FILE_NAMES.has(entry.name)) {
				try {
					files.push([full, statSync(full).mtimeMs]);
				} catch {}
				continue;
			}
			let isFile = entry.isFile();
			let isDir = entry.isDirectory();
			if (entry.isSymbolicLink()) {
				try {
					const stats = statSync(full);
					isFile = stats.isFile();
					isDir = stats.isDirectory();
				} catch {
					continue;
				}
			}
			if (isFile && (entry.name === "SKILL.md" || (isRoot && entry.name.endsWith(".md")))) {
				try {
					files.push([full, statSync(full).mtimeMs]);
				} catch {}
			}
			if (isDir) walk(full, false);
		}
	};
	walk(rootDir, true);
	files.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
	return { fp: JSON.stringify({ entries: rootEntries, files }), unreadable };
}

interface ScanEntry {
	byName: Map<string, { skill: Skill; scope: "project" | "global" }>;
	searched: string[];
	missing: string[];
	warnings: ResourceDiagnostic[];
	fingerprints: Map<string, string>;
	unreadable: Set<string>;
	walkStop: string;
	roots: SearchRoot[];
}

const skillCache = new Map<string, ScanEntry>();
const inflight = new Map<string, { promise: Promise<ScanEntry>; refresh: boolean }>();
const latestScanSeq = new Map<string, number>();

function clearSkillCache() {
	skillCache.clear();
	inflight.clear();
	latestScanSeq.clear();
}

function sortWarnings(warnings: ResourceDiagnostic[]): ResourceDiagnostic[] {
	return [...warnings].sort(
		(a, b) =>
			(a.path ?? "").localeCompare(b.path ?? "") ||
			a.message.localeCompare(b.message) ||
			a.type.localeCompare(b.type),
	);
}

function serveView(entry: ScanEntry, trusted: boolean) {
	if (trusted) return entry;
	const projectRoots = entry.roots.filter((r) => r.scope === "project").map((r) => r.dir);
	const underProject = (p?: string) =>
		p !== undefined && projectRoots.some((root) => p === root || p.startsWith(`${root}/`));
	return {
		byName: new Map([...entry.byName].filter(([, hit]) => hit.scope === "global")),
		searched: entry.searched.filter((dir) => !projectRoots.includes(dir)),
		missing: entry.missing.filter((dir) => !projectRoots.includes(dir)),
		warnings: entry.warnings.filter((warning) => !underProject(warning.path)),
	};
}

async function getScan(
	cwd: string,
	refresh: boolean,
): Promise<{ entry: ScanEntry; cacheHit: boolean }> {
	const key = canonicalCwd(cwd);
	if (!refresh) {
		const entry = skillCache.get(key);
		if (entry && entry.unreadable.size === 0 && !walkChanged(cwd, entry.walkStop)) {
			const { roots } = buildRoots(cwd, entry.walkStop);
			let hit =
				roots.length === entry.roots.length &&
				roots.every((root, i) => root.dir === entry.roots[i].dir && root.scope === entry.roots[i].scope);
			if (hit) {
				for (const root of roots) {
					const current = fingerprintRoot(root.dir);
					if (current.unreadable || current.fp !== entry.fingerprints.get(root.dir)) {
						hit = false;
						break;
					}
				}
			}
			if (hit) return { entry, cacheHit: true };
		}
	}
	const existing = inflight.get(key);
	if (existing && !(refresh && !existing.refresh)) {
		return { entry: await existing.promise, cacheHit: false };
	}
	const seq = (latestScanSeq.get(key) ?? 0) + 1;
	latestScanSeq.set(key, seq);
	const promise = (async (): Promise<ScanEntry> => {
		// Yield once so concurrent same-key callers join this scan.
		await Promise.resolve();
		const { roots, walkStop } = buildRoots(cwd);
		const scanned = searchSkills(roots);
		const entry: ScanEntry = { ...scanned, walkStop, roots };
		if (latestScanSeq.get(key) === seq) {
			if (skillCache.has(key)) skillCache.delete(key);
			else
				while (skillCache.size >= 20) {
					const oldest = skillCache.keys().next().value;
					if (oldest === undefined) break;
					skillCache.delete(oldest);
				}
			skillCache.set(key, entry);
		}
		return entry;
	})();
	inflight.set(key, { promise, refresh });
	const cleanup = () => {
		if (inflight.get(key)?.promise === promise) inflight.delete(key);
	};
	promise.then(cleanup, cleanup);
	return { entry: await promise, cacheHit: false };
}

function realPath(filePath: string): string {
	try {
		return realpathSync(filePath);
	} catch {
		return filePath;
	}
}

// loadSkillsFromDir is Pi's own loader. Frontmatter, gitignore, and layout
// rules match startup discovery. Its diagnostics are forwarded verbatim; the
// loader swallows root readdir failures, so the wrapper probes the root
// itself to synthesise a warning for unreadable roots.
function loadRoot(root: SearchRoot): { skills: Skill[]; diagnostics: ResourceDiagnostic[] } {
	if (!existsSync(root.dir)) return { skills: [], diagnostics: [] };
	try {
		readdirSync(root.dir);
	} catch (error) {
		const message = error instanceof Error ? error.message : "failed to read skill directory";
		return { skills: [], diagnostics: [{ type: "warning", message, path: root.dir }] };
	}
	try {
		return loadSkillsFromDir({ dir: root.dir, source: root.scope });
	} catch (error) {
		const message = error instanceof Error ? error.message : "failed to load skills";
		return { skills: [], diagnostics: [{ type: "warning", message, path: root.dir }] };
	}
}

function searchSkills(roots: SearchRoot[]): {
	byName: Map<string, { skill: Skill; scope: "project" | "global" }>;
	searched: string[];
	missing: string[];
	warnings: ResourceDiagnostic[];
	fingerprints: Map<string, string>;
	unreadable: Set<string>;
} {
	const byName = new Map<string, { skill: Skill; scope: "project" | "global" }>();
	const searched: string[] = [];
	const missing: string[] = [];
	const warnings: ResourceDiagnostic[] = [];
	const fingerprints = new Map<string, string>();
	const unreadable = new Set<string>();
	const seenRealPaths = new Set<string>();
	for (const root of roots) {
		const fingerprint = fingerprintRoot(root.dir);
		fingerprints.set(root.dir, fingerprint.fp);
		if (fingerprint.unreadable) unreadable.add(root.dir);
		if (!existsSync(root.dir)) {
			missing.push(root.dir);
			continue;
		}
		searched.push(root.dir);
		const { skills, diagnostics } = loadRoot(root);
		warnings.push(...diagnostics);
		for (const skill of skills) {
			const skillRealPath = realPath(skill.filePath);
			// Same file reached again via an aliased/symlinked root: skip silently.
			if (seenRealPaths.has(skillRealPath)) continue;
			seenRealPaths.add(skillRealPath);
			const kept = byName.get(skill.name);
			if (!kept) {
				byName.set(skill.name, { skill, scope: root.scope });
			} else if (realPath(kept.skill.filePath) !== skillRealPath) {
				warnings.push({
					type: "collision",
					message: `name "${skill.name}" collision`,
					path: skill.filePath,
					collision: {
						resourceType: "skill",
						name: skill.name,
						winnerPath: kept.skill.filePath,
						loserPath: skill.filePath,
					},
				});
			}
		}
	}
	return { byName, searched, missing, warnings: sortWarnings(warnings), fingerprints, unreadable };
}

function tokenizeQuery(query: string): string[] {
	const tokens: string[] = [];
	for (const token of query.toLowerCase().split(/[^a-z0-9]+/)) {
		if (!token || STOPWORDS.has(token) || tokens.includes(token)) continue;
		tokens.push(token);
	}
	return tokens;
}

function scoreSkill(
	skill: Skill,
	queryTokens: string[],
): { score: number; why: string[] } {
	const lowerName = skill.name.toLowerCase();
	const nameTokens = new Set(lowerName.split("-").filter(Boolean));
	nameTokens.add(lowerName);
	const squashedName = lowerName.replaceAll("-", "");
	const lowerDescription = skill.description.toLowerCase();
	const descriptionTokens = new Set(lowerDescription.split(/[^a-z0-9]+/).filter(Boolean));

	let score = 0;
	const why: string[] = [];
	for (const token of queryTokens) {
		if (nameTokens.has(token) || token === squashedName) {
			score += 10;
			why.push(`name:${token}`);
		} else if (lowerName.includes(token) || token.includes(lowerName)) {
			score += 4;
			why.push(`name~${token}`);
		} else if (descriptionTokens.has(token)) {
			score += 3;
			why.push(`desc:${token}`);
		} else if (lowerDescription.includes(token)) {
			score += 1;
			why.push(`desc~${token}`);
		}
	}
	return { score, why: why.slice(0, 5) };
}

function collapseDescription(description: string): string {
	const collapsed = description.replace(/\s+/g, " ").trim();
	return collapsed.length > 160 ? `${collapsed.slice(0, 157)}...` : collapsed;
}

function exactResult(
	name: string,
	hit: { skill: Skill; scope: "project" | "global" } | undefined,
): DiscoveredSkill {
	if (!hit) return { name, found: false };
	const result: DiscoveredSkill = {
		name,
		found: true,
		path: hit.skill.filePath,
		baseDir: hit.skill.baseDir,
		scope: hit.scope,
		description: hit.skill.description,
	};
	if (hit.skill.disableModelInvocation) result.modelInvocation = false;
	return result;
}

function levenshtein(a: string, b: string): number {
	let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const cur = [i];
		for (let j = 1; j <= b.length; j++) {
			cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
		}
		prev = cur;
	}
	return prev[b.length];
}

function nearMisses(
	name: string,
	byName: Map<string, { skill: Skill; scope: "project" | "global" }>,
): string[] {
	const query = name.toLowerCase();
	const names = [...byName.keys()];
	const substring = names.filter((candidate) => {
		const lower = candidate.toLowerCase();
		return lower.includes(query) || query.includes(lower);
	});
	if (substring.length > 0) return substring.slice(0, 3);
	return names
		.map((candidate) => ({ candidate, distance: levenshtein(query, candidate.toLowerCase()) }))
		.filter(({ distance }) => distance <= 2)
		.sort((a, b) => a.distance - b.distance)
		.map(({ candidate }) => candidate)
		.slice(0, 3);
}

function searchedLine(searched: string[], missing: string[]): string {
	const line = `Searched: ${searched.join(", ") || "(no skill directories exist)"}`;
	return missing.length > 0 ? `${line} (missing: ${missing.join(", ")})` : line;
}

function warningsLine(warnings: ResourceDiagnostic[]): string {
	if (warnings.length === 0) return "Warnings: (0)";
	const shown = warnings
		.slice(0, 10)
		.map((warning) => (warning.path ? `${warning.message} (${warning.path})` : warning.message))
		.join("; ");
	return `Warnings: (${warnings.length}) ${shown}`;
}

function trailingLines(searched: string[], missing: string[], warnings: ResourceDiagnostic[]): string[] {
	return ["", searchedLine(searched, missing), warningsLine(warnings)];
}

function exactTextLine(result: DiscoveredSkill, suggestions: string[] = []): string {
	if (!result.found) {
		return suggestions.length > 0
			? `${result.name} -> not found; did you mean: ${suggestions.join(", ")}?`
			: `${result.name} -> not found`;
	}
	const line = `${result.name} -> ${result.path} (${result.scope})`;
	return result.modelInvocation === false
		? `${line} — direct /skill:${result.name} invocation only`
		: line;
}

function details(
	kind: Kind,
	results: DiscoveredSkill[],
	searched: string[],
	warnings: ResourceDiagnostic[] = [],
	cacheHit = false,
) {
	return { version: 1 as const, kind, results, searched, warnings, cacheHit };
}

function errorResult(kind: Kind, message: string) {
	return {
		isError: true,
		content: [{ type: "text" as const, text: message }],
		details: details(kind, [], []),
	};
}

export default function discoverSkills(pi: ExtensionAPI) {
	if (typeof pi.on === "function") {
		pi.on("session_shutdown", () => {
			clearSkillCache();
		});
		pi.on("resources_discover", (event) => {
			if (event.reason === "reload") clearSkillCache();
		});
	}
	pi.registerTool({
		name: "discover_skills",
		label: "Discover Skills",
		description:
			"Describe the task as a query ('review Go error handling') to get ranked skills with reasons; " +
			"use names only when you already know exact skill names; call with {} to list the catalog.",
		parameters: DiscoverSkillsParams,

		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {

			const query = params.query?.trim() ?? "";
			const names = (params.names ?? []).map((name) => name.trim());
			const queryTokens = tokenizeQuery(query);
			const searchable = queryTokens.length > 0;
			const wouldBeKind: Kind = searchable ? "ranked" : names.length > 0 ? "exact" : "list";

			if (query.length > 500) {
				return errorResult(
					wouldBeKind,
					`query is too long: ${query.length} chars (max 500). Shorten the query and try again.`,
				);
			}
			if (names.length > 20) {
				return errorResult(
					wouldBeKind,
					`names has ${names.length} entries (max 20). Reduce the list and try again.`,
				);
			}

			const trusted =
				typeof ctx.isProjectTrusted === "function" ? ctx.isProjectTrusted() : true;
			const { entry: scanEntry, cacheHit } = await getScan(ctx.cwd, params.refresh === true);
			const { byName, searched, missing, warnings } = serveView(scanEntry, trusted);

			if (!searchable && names.length === 0) {
				const results: DiscoveredSkill[] = [];
				const lines: string[] = [];
				if (params.query !== undefined) {
					lines.push("No searchable terms in query; showing full catalog.");
				}
				for (const { skill, scope } of byName.values()) {
					if (skill.disableModelInvocation) continue;
					results.push({
						name: skill.name,
						found: true,
						path: skill.filePath,
						baseDir: skill.baseDir,
						scope,
						description: skill.description,
					});
					lines.push(`${skill.name} (${scope}) — ${collapseDescription(skill.description)}`);
				}
				if (results.length === 0) {
					lines.push(
						`No skills found. Add one at ${join(ctx.cwd, ".agents", "skills", "<name>", "SKILL.md")}, then call again with {refresh: true}.`,
					);
				}
				lines.push(...trailingLines(searched, missing, warnings));
				return {
					content: [{ type: "text" as const, text: lines.join("\n") }],
					details: details("list", results, searched, warnings, cacheHit),
				};
			}

			const results: DiscoveredSkill[] = [];
			const lines: string[] = [];

			for (const name of names) {
				const result = exactResult(name, byName.get(name));
				results.push(result);
				lines.push(exactTextLine(result, result.found ? [] : nearMisses(name, byName)));
			}

			if (searchable) {
				const limit = Math.min(20, Math.max(1, params.limit ?? 5));
				const listed = new Set(names);
				const ranked: DiscoveredSkill[] = [];
				for (const { skill, scope } of byName.values()) {
					if (skill.disableModelInvocation || listed.has(skill.name)) continue;
					const { score, why } = scoreSkill(skill, queryTokens);
					if (score === 0) continue;
					ranked.push({
						name: skill.name,
						found: true,
						path: skill.filePath,
						baseDir: skill.baseDir,
						scope,
						description: skill.description,
						score,
						why,
					});
				}
				ranked.sort(
					(a, b) =>
						(b.score ?? 0) - (a.score ?? 0) ||
						(a.scope === b.scope ? 0 : a.scope === "project" ? -1 : 1) ||
						a.name.localeCompare(b.name),
				);
				for (const [index, hit] of ranked.slice(0, limit).entries()) {
					results.push(hit);
					lines.push(
						`${index + 1}. ${hit.name} (${hit.scope}, score ${hit.score}) — ${collapseDescription(hit.description ?? "")} [matched: ${(hit.why ?? []).join(", ")}] -> ${hit.path}`,
					);
				}
			}

			const kind: Kind = searchable ? (results.length === 0 ? "miss" : "ranked") : "exact";
			if (kind === "miss") {
				lines.push(
					`No skills matched "${query}". Try fewer or different terms, or call with {} to browse the catalog.`,
				);
			}
			let callWarnings = warnings;
			if (params.include === "full") {
				const first = results.find((result) => result.found && result.path);
				if (first?.path) {
					try {
						const body = readFileSync(first.path);
						lines.push(
							body.length > 8192
								? `${body.subarray(0, 8192).toString("utf-8")}\n…[truncated, read ${first.path} for rest]`
								: body.toString("utf-8"),
						);
					} catch (error) {
						const message =
							error instanceof Error ? error.message : "failed to read skill file";
						callWarnings = sortWarnings([
							...warnings,
							{ type: "warning", message, path: first.path },
						]);
					}
				}
			}
			lines.push(...trailingLines(searched, missing, callWarnings));

			return {
				content: [{ type: "text", text: lines.join("\n") }],
				details: details(kind, results, searched, callWarnings, cacheHit),
			};
		},
	});
}
