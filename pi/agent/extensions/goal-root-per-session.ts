// goal-x reads PI_GOAL_ROOT lazily and pins it per session.
// Register before goal-x session_start. First in settings.json packages.
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const BASE = join(homedir(), ".pi", "agent", "goal-pools");

function applySessionGoalRoot(ctx: ExtensionContext): void {
	try {
		const sessionId = ctx.sessionManager.getSessionId();
		if (!sessionId) return;
		process.env.PI_GOAL_ROOT = join(BASE, sessionId);
	} catch {
		// goal-x may not be loaded. Do not break the run.
	}
}

export default function (pi: ExtensionAPI): void {
	pi.on("session_start", (_event, ctx) => applySessionGoalRoot(ctx));
	pi.on("before_agent_start", (_event, ctx) => applySessionGoalRoot(ctx));
}
