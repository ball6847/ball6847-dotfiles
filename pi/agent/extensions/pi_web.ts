import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const PI_WEB_PROMPT_PATH = join(homedir(), ".pi", "agent", "PI_WEB.md");

function readPiWebPrompt(): string | undefined {
	try {
		const prompt = readFileSync(PI_WEB_PROMPT_PATH, "utf8").trim();
		if (prompt === "") return undefined;
		return prompt;
	} catch {
		return undefined;
	}
}

export default function (pi: ExtensionAPI): void {
	pi.on("before_agent_start", (event) => {
		if (process.env.PI_WEB_ACTIVE !== "1") return undefined;
		const piWebPrompt = readPiWebPrompt();
		if (piWebPrompt === undefined) return undefined;
		return { systemPrompt: `${event.systemPrompt ?? ""}\n\n${piWebPrompt}` };
	});
}
