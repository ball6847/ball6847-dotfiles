// pi-web rewrites models.json from its own runtime. A catalog there was lost
// on the first panel save. The catalog in code stays present before login.
import type { ProviderModelConfig } from "@earendil-works/pi-coding-agent";

// Verified against api.minimax.io/anthropic on 2026-11-03: eager tool
// streaming and session affinity on. Strict tools and cache control off.
const MCODE_COMPAT = {
	sendSessionAffinityHeaders: true,
	supportsEagerToolInputStreaming: true,
	supportsStrictTools: false,
	supportsLongCacheRetention: false,
	supportsCacheControlOnTools: false,
} as const;

const MCODE_COST = {
	input: 0.3,
	output: 1.2,
	cacheRead: 0.06,
	cacheWrite: 0,
};

export const MCODE_MODELS: ProviderModelConfig[] = [
	{
		id: "MiniMax-M3.1-Flash",
		name: "MiniMax M3.1 Flash (mcode plan)",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 512000,
		maxTokens: 128000,
		cost: MCODE_COST,
		compat: { ...MCODE_COMPAT },
	},
	{
		id: "MiniMax-M3",
		name: "MiniMax M3 (mcode plan)",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1000000,
		maxTokens: 128000,
		cost: MCODE_COST,
		compat: { ...MCODE_COMPAT },
	},
];
