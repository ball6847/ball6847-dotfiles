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

const MAX_QUERY_CHARS = 500;
const MAX_EXACT_NAMES = 20;
const MAX_RANKED_RESULTS = 20;
const MAX_CACHED_SCANS = 20;
const MAX_DESCRIPTION_CHARS = 160;
const MAX_INLINE_SKILL_BYTES = 8192;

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

// Pi core defines this parity in collectAncestorAgentsSkillDirs and
// findGitRepoRoot in dist/core/package-manager.js. Name collisions keep the
// first skill, so root order is first-wins here too. The .agents walk stops
// after the first ancestor with .git, or at the filesystem root. The cwd
// CONFIG_DIR_NAME skills root stays cwd-only.
function buildRoots(cwd: string, knownWalkStop?: string): { roots: SearchRoot[]; walkStop: string } {
	const walkStop = knownWalkStop ?? findWalkStop(cwd);
	const homeAgents = join(homedir(), ".agents", "skills");
	const sameResolvedPath = (a: string, b: string) => resolve(a) === resolve(b) || realPath(a) === realPath(b);
	const roots: SearchRoot[] = [];
	const pushAgentsRoot = (dir: string, scope: "project" | "global") => {
		const candidate = join(dir, ".agents", "skills");
		// Core serves ~/.agents/skills once, as the global root.
		if (scope === "project" && sameResolvedPath(candidate, homeAgents)) return;
		roots.push({ dir: candidate, scope });
	};
	pushAgentsRoot(cwd, "project");
	roots.push({ dir: join(cwd, CONFIG_DIR_NAME, "skills"), scope: "project" });
	if (resolve(cwd) !== walkStop) {
		let dir = dirname(resolve(cwd));
		while (true) {
			pushAgentsRoot(dir, "project");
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

function fingerprintRoot(rootDir: string): { fingerprint: string; unreadable: boolean } {
	if (!existsSync(rootDir)) return { fingerprint: "absent", unreadable: false };
	let rootEntries: string[];
	try {
		rootEntries = readdirSync(rootDir).sort();
	} catch {
		return { fingerprint: "unreadable", unreadable: true };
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
	return { fingerprint: JSON.stringify({ entries: rootEntries, files }), unreadable };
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

type ScanView = Pick<ScanEntry, "byName" | "searched" | "missing" | "warnings">;

function applyTrustFilter(entry: ScanEntry, trusted: boolean): ScanView {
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

function cacheEntryStillValid(entry: ScanEntry, cwd: string): boolean {
	if (entry.unreadable.size > 0 || walkChanged(cwd, entry.walkStop)) return false;
	const { roots } = buildRoots(cwd, entry.walkStop);
	const rootsUnchanged =
		roots.length === entry.roots.length &&
		roots.every((root, i) => root.dir === entry.roots[i].dir && root.scope === entry.roots[i].scope);
	if (!rootsUnchanged) return false;
	return roots.every((root) => {
		const current = fingerprintRoot(root.dir);
		return !current.unreadable && current.fingerprint === entry.fingerprints.get(root.dir);
	});
}

function rememberScan(key: string, seq: number, entry: ScanEntry) {
	if (latestScanSeq.get(key) !== seq) return;
	skillCache.delete(key);
	while (skillCache.size >= MAX_CACHED_SCANS) {
		const oldest = skillCache.keys().next().value;
		if (oldest === undefined) break;
		skillCache.delete(oldest);
	}
	skillCache.set(key, entry);
}

async function getScan(
	cwd: string,
	refresh: boolean,
): Promise<{ entry: ScanEntry; cacheHit: boolean }> {
	const key = canonicalCwd(cwd);
	if (!refresh) {
		const cachedEntry = skillCache.get(key);
		if (cachedEntry && cacheEntryStillValid(cachedEntry, cwd)) {
			return { entry: cachedEntry, cacheHit: true };
		}
	}
	const existing = inflight.get(key);
	if (existing && !(refresh && !existing.refresh)) {
		return { entry: await existing.promise, cacheHit: false };
	}
	const seq = (latestScanSeq.get(key) ?? 0) + 1;
	latestScanSeq.set(key, seq);
	let resolveScan!: (entry: ScanEntry) => void;
	let rejectScan!: (error: unknown) => void;
	const promise = new Promise<ScanEntry>((resolve, reject) => {
		resolveScan = resolve;
		rejectScan = reject;
	});
	inflight.set(key, { promise, refresh });
	Promise.resolve().then(() => {
		try {
			const { roots, walkStop } = buildRoots(cwd);
			const scanned = searchSkills(roots);
			const entry: ScanEntry = { ...scanned, walkStop, roots };
			rememberScan(key, seq, entry);
			resolveScan(entry);
		} catch (error) {
			rejectScan(error);
		}
	});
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

// Pi's loadSkillsFromDir matches startup discovery for frontmatter, gitignore,
// and layout rules. The loader swallows root readdir failures with an empty
// catch. This wrapper probes the root and adds a warning for unreadable roots.
// Diagnostics from the loader pass through unchanged.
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
	const loadedSkillRealPaths = new Set<string>();
	for (const root of roots) {
		const fingerprint = fingerprintRoot(root.dir);
		fingerprints.set(root.dir, fingerprint.fingerprint);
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
			if (loadedSkillRealPaths.has(skillRealPath)) continue;
			loadedSkillRealPaths.add(skillRealPath);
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

function shortenDescription(description: string): string {
	const collapsed = description.replace(/\s+/g, " ").trim();
	return collapsed.length > MAX_DESCRIPTION_CHARS
		? `${collapsed.slice(0, MAX_DESCRIPTION_CHARS - "...".length)}...`
		: collapsed;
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

function buildDetails(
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
		details: buildDetails(kind, [], []),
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
			const hasQueryTokens = queryTokens.length > 0;
			const errorKind: Kind = hasQueryTokens ? "ranked" : names.length > 0 ? "exact" : "list";

			if (query.length > MAX_QUERY_CHARS) {
				return errorResult(
					errorKind,
					`query is too long: ${query.length} chars (max ${MAX_QUERY_CHARS}). Shorten the query and try again.`,
				);
			}
			if (names.length > MAX_EXACT_NAMES) {
				return errorResult(
					errorKind,
					`names has ${names.length} entries (max ${MAX_EXACT_NAMES}). Reduce the list and try again.`,
				);
			}

			const trusted =
				typeof ctx.isProjectTrusted === "function" ? ctx.isProjectTrusted() : true;
			const { entry: scanEntry, cacheHit } = await getScan(ctx.cwd, params.refresh === true);
			const { byName, searched, missing, warnings } = applyTrustFilter(scanEntry, trusted);

			if (!hasQueryTokens && names.length === 0) {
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
					lines.push(`${skill.name} (${scope}) — ${shortenDescription(skill.description)}`);
				}
				if (results.length === 0) {
					lines.push(
						`No skills found. Add one at ${join(ctx.cwd, ".agents", "skills", "<name>", "SKILL.md")}, then call again with {refresh: true}.`,
					);
				}
				lines.push(...trailingLines(searched, missing, warnings));
				return {
					content: [{ type: "text" as const, text: lines.join("\n") }],
					details: buildDetails("list", results, searched, warnings, cacheHit),
				};
			}

			const results: DiscoveredSkill[] = [];
			const lines: string[] = [];

			for (const name of names) {
				const result = exactResult(name, byName.get(name));
				results.push(result);
				lines.push(exactTextLine(result, result.found ? [] : nearMisses(name, byName)));
			}

			if (hasQueryTokens) {
				const limit = Math.min(MAX_RANKED_RESULTS, Math.max(1, params.limit ?? 5));
				const exactNames = new Set(names);
				const ranked: DiscoveredSkill[] = [];
				for (const { skill, scope } of byName.values()) {
					if (skill.disableModelInvocation || exactNames.has(skill.name)) continue;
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
						`${index + 1}. ${hit.name} (${hit.scope}, score ${hit.score}) — ${shortenDescription(hit.description ?? "")} [matched: ${(hit.why ?? []).join(", ")}] -> ${hit.path}`,
					);
				}
			}

			const kind: Kind = hasQueryTokens ? (results.length === 0 ? "miss" : "ranked") : "exact";
			if (kind === "miss") {
				lines.push(
					`No skills matched "${query}". Try fewer or different terms, or call with {} to browse the catalog.`,
				);
			}
			let callWarnings = warnings;
			if (params.include === "full") {
				const firstFound = results.find((result) => result.found && result.path);
				if (firstFound?.path) {
					try {
						const body = readFileSync(firstFound.path);
						lines.push(
							body.length > MAX_INLINE_SKILL_BYTES
								? `${body.subarray(0, MAX_INLINE_SKILL_BYTES).toString("utf-8")}\n…[truncated, read ${firstFound.path} for rest]`
								: body.toString("utf-8"),
						);
					} catch (error) {
						const message =
							error instanceof Error ? error.message : "failed to read skill file";
						callWarnings = sortWarnings([
							...warnings,
							{ type: "warning", message, path: firstFound.path },
						]);
					}
				}
			}
			lines.push(...trailingLines(searched, missing, callWarnings));

			return {
				content: [{ type: "text", text: lines.join("\n") }],
				details: buildDetails(kind, results, searched, callWarnings, cacheHit),
			};
		},
	});
}
