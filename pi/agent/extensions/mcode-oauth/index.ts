// /login mcode: device-code login against the MiniMax account service.
// /mcode-status: region, token expiry, mirror location.
// pi owns the canonical credential and calls refreshToken() near expiry.
// Every login and refresh mirrors into the mcode CLI store, 0600, so the
// mcode CLI and ~/.pi/agent/mcode-token.mjs keep working.
import type { ExtensionAPI, ProviderConfig } from "@earendil-works/pi-coding-agent";
import type { OAuthCredentials, OAuthLoginCallbacks } from "@earendil-works/pi-ai";
import { anthropicMessagesApi } from "@earendil-works/pi-ai/compat";
import {
	apiBaseUrlFor,
	DEFAULT_REGION,
	MCODE_PROVIDER_ID,
	MCODE_PROVIDER_NAME,
	REGION_CONFIG,
	regionConfig,
	regionFromEnv,
	type McodeRegion,
} from "./constants.ts";
import {
	LOGIN_CANCELLED_MESSAGE,
	pollDeviceToken,
	refreshAccessToken,
	startDeviceAuthorization,
	type McodeGrant,
} from "./oauth.ts";
import { cliNamespace, readCliCredential, saveToCliStore } from "./store.ts";
import { createRetryFetch } from "./transport.ts";
import { MCODE_MODELS } from "./models.ts";

function mirroringEnabled(): boolean {
	return process.env.MCODE_MIRROR_CLI?.trim() !== "0";
}

// Region the provider is currently registered for.
let registeredRegion: McodeRegion | undefined;
let extensionApi: ExtensionAPI | undefined;

// Freshest grant this process knows. A 401 retry mints a token pi does not
// know yet. getApiKey() hands it to pi so the next request skips the round trip.
let latestGrant: McodeGrant | undefined;

async function detectRegion(): Promise<McodeRegion> {
	const fromEnv = regionFromEnv();
	if (fromEnv) return fromEnv;
	let newestRegion: McodeRegion | undefined;
	let newestExpiryMs = 0;
	for (const region of ["en", "cn"] as McodeRegion[]) {
		const credential = await readCliCredential(region).catch(() => undefined);
		if (credential && credential.expiresAtMs > newestExpiryMs) {
			newestRegion = region;
			newestExpiryMs = credential.expiresAtMs;
		}
	}
	return newestRegion ?? DEFAULT_REGION;
}

const anthropic = anthropicMessagesApi();

// Mirror store first. It holds the freshest rotated refresh token. The
// in-memory grant is the fallback when mirroring is disabled.
let refreshInFlight: Promise<string | undefined> | undefined;

async function forceRefreshToken(): Promise<string | undefined> {
	if (refreshInFlight) return refreshInFlight;
	refreshInFlight = (async () => {
		const region = registeredRegion ?? DEFAULT_REGION;
		const config = regionConfig(region);
		const stored = await readCliCredential(region).catch(() => undefined);
		const candidates = [stored?.refreshToken, latestGrant?.refreshToken].filter(
			(value): value is string => Boolean(value),
		);
		for (const refreshToken of new Set(candidates)) {
			try {
				const grant = await refreshAccessToken(
					config,
					refreshToken,
					undefined,
					stored?.scopes ?? latestGrant?.scopes,
				);
				latestGrant = grant;
				await mirror(grant, region);
				return grant.accessToken;
			} catch {
				// Try the next candidate refresh token.
			}
		}
		return undefined;
	})();
	try {
		return await refreshInFlight;
	} finally {
		refreshInFlight = undefined;
	}
}

// pi only refreshes inside the 5-minute expiry window. A 401 means the token
// was rotated or revoked. Replay the request with a fresh token.
function providerFetch(base: typeof globalThis.fetch) {
	return createRetryFetch(base, forceRefreshToken);
}

function isNewerGrant(grant: McodeGrant, credentials: OAuthCredentials): boolean {
	return typeof credentials.expires === "number" && credentials.expires > grant.expiresAtMs;
}

function providerConfig(region: McodeRegion): ProviderConfig {
	return {
		name: MCODE_PROVIDER_NAME,
		baseUrl: apiBaseUrlFor(region),
		api: "anthropic-messages",
		authHeader: true,
		models: MCODE_MODELS,
		streamSimple: (model, context, options) =>
			anthropic.streamSimple(model, context, {
				...options,
				fetch: providerFetch(options?.fetch ?? globalThis.fetch),
			}),
		oauth: {
			name: MCODE_PROVIDER_NAME,
			isSubscription: true,
			login: loginMcode,
			refreshToken: refreshMcodeToken,
			getApiKey: (credentials: OAuthCredentials) => {
				const grant = latestGrant;
				if (!grant) return credentials.access;
				return isNewerGrant(grant, credentials) ? credentials.access : grant.accessToken;
			},
		},
	};
}

async function applyRegion(region: McodeRegion): Promise<void> {
	if (!extensionApi || registeredRegion === region) return;
	registeredRegion = region;
	extensionApi.registerProvider(MCODE_PROVIDER_ID, providerConfig(region));
}

function toCredentials(grant: McodeGrant, region: McodeRegion): OAuthCredentials {
	const credentials: OAuthCredentials = {
		access: grant.accessToken,
		refresh: grant.refreshToken,
		expires: grant.expiresAtMs,
		region,
		scopes: grant.scopes,
		audience: grant.audience,
		expiresAtMs: grant.expiresAtMs,
	};
	if (grant.subject) credentials.subject = grant.subject;
	if (grant.accountId) credentials.accountId = grant.accountId;
	return credentials;
}

async function mirror(grant: McodeGrant, region: McodeRegion): Promise<void> {
	if (!mirroringEnabled()) return;
	try {
		await saveToCliStore(grant, region);
	} catch (error) {
		console.warn(
			`mcode: could not mirror the token to the CLI store: ${
				error instanceof Error ? error.message : String(error)
			}`,
		);
	}
}

async function adoptGrant(grant: McodeGrant, region: McodeRegion): Promise<OAuthCredentials> {
	await mirror(grant, region);
	await applyRegion(region);
	latestGrant = grant;
	return toCredentials(grant, region);
}

// onSelect is optional at runtime. Older pi versions omit it.
async function pickOption(
	callbacks: OAuthLoginCallbacks,
	message: string,
	options: { id: string; label: string }[],
): Promise<string | undefined> {
	const onSelect = (callbacks as { onSelect?: OAuthLoginCallbacks["onSelect"] }).onSelect;
	if (typeof onSelect !== "function") return undefined;
	try {
		return await onSelect({ message, options });
	} catch {
		return undefined;
	}
}

async function pickRegion(callbacks: OAuthLoginCallbacks): Promise<McodeRegion> {
	const fromEnv = regionFromEnv();
	if (fromEnv) return fromEnv;
	const choice = await pickOption(callbacks, "mcode region", [
		{ id: "en", label: REGION_CONFIG.en.label },
		{ id: "cn", label: REGION_CONFIG.cn.label },
	]);
	return choice === "cn" ? "cn" : "en";
}

function reuseGrant(existing: { accessToken: string; refreshToken: string; expiresAtMs: number; scopes: string[] }): McodeGrant {
	return {
		accessToken: existing.accessToken,
		refreshToken: existing.refreshToken,
		tokenType: "Bearer",
		scopes: existing.scopes.length > 0 ? existing.scopes : ["agent.default"],
		audience: "agent-backend",
		expiresInSec: Math.max(1, Math.floor((existing.expiresAtMs - Date.now()) / 1000)),
		expiresAtMs: existing.expiresAtMs,
	};
}

async function loginMcode(callbacks: OAuthLoginCallbacks): Promise<OAuthCredentials> {
	const signal = callbacks.signal;
	try {
		callbacks.onProgress?.("Resolving mcode region…");
		const region = await pickRegion(callbacks);
		const config = regionConfig(region);

		const existing = await readCliCredential(region).catch(() => undefined);
		if (existing && existing.expiresAtMs > Date.now() + 60_000) {
			const choice = await pickOption(callbacks, "mcode login method", [
				{ id: "reuse", label: "Reuse existing mcode session" },
				{ id: "device", label: "Sign in with a MiniMax account" },
			]);
			if (choice === "reuse") {
				callbacks.onProgress?.("Reusing the existing mcode session…");
				return adoptGrant(reuseGrant(existing), region);
			}
		}

		callbacks.onProgress?.("Starting mcode device authorization…");
		const authorization = await startDeviceAuthorization(config, signal);
		callbacks.onDeviceCode({
			userCode: authorization.userCode,
			verificationUri: authorization.verificationUri,
			intervalSeconds: Math.max(1, Math.round(authorization.intervalSec)),
			expiresInSeconds: authorization.expiresInSec,
		});
		callbacks.onProgress?.("Waiting for mcode login approval…");
		const grant = await pollDeviceToken(config, authorization, signal);
		return adoptGrant(grant, region);
	} catch (error) {
		if (signal?.aborted) throw new Error(LOGIN_CANCELLED_MESSAGE, { cause: error });
		throw error;
	}
}

async function refreshAndAdopt(
	config: ReturnType<typeof regionConfig>,
	region: McodeRegion,
	refreshToken: string,
	signal: AbortSignal,
	previousScopes: string[] | undefined,
): Promise<OAuthCredentials> {
	const grant = await refreshAccessToken(config, refreshToken, signal, previousScopes);
	return adoptGrant(grant, region);
}

async function refreshMcodeToken(
	credentials: OAuthCredentials,
	signal: AbortSignal,
): Promise<OAuthCredentials> {
	const region = (credentials.region as McodeRegion | undefined) ?? DEFAULT_REGION;
	const config = regionConfig(region);
	const currentRefreshToken = typeof credentials.refresh === "string" ? credentials.refresh : "";
	const previousScopes = Array.isArray(credentials.scopes)
		? (credentials.scopes as string[])
		: undefined;
	try {
		return await refreshAndAdopt(config, region, currentRefreshToken, signal, previousScopes);
	} catch (error) {
		if (signal?.aborted) throw error;
		// The mcode CLI may have rotated the refresh token. Adopt its newer copy.
		const cli = await readCliCredential(region).catch(() => undefined);
		if (cli?.refreshToken && cli.refreshToken !== currentRefreshToken) {
			try {
				return await refreshAndAdopt(config, region, cli.refreshToken, signal, previousScopes);
			} catch (recoveryError) {
				throw new Error(
					`mcode refresh failed. Run /login mcode again (${
						recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
					})`,
				);
			}
		}
		throw new Error(
			`mcode refresh failed. Run /login mcode again (${
				error instanceof Error ? error.message : String(error)
			})`,
		);
	}
}

export default function mcodeOAuthProvider(pi: ExtensionAPI): void {
	extensionApi = pi;

	// Register before the session starts. Resolve from env now. Refine in
	// the background from the CLI store.
	const region = regionFromEnv() ?? DEFAULT_REGION;
	registeredRegion = region;
	pi.registerProvider(MCODE_PROVIDER_ID, providerConfig(region));

	void detectRegion().then(async (detected) => {
		if (detected !== registeredRegion) await applyRegion(detected);
	});

	pi.registerCommand("mcode-status", {
		description: "Show the mcode (MiniMax Code) login status",
		handler: async (_args, ctx) => {
			const region = registeredRegion ?? DEFAULT_REGION;
			const credential = await readCliCredential(region).catch(() => undefined);
			const namespace = cliNamespace(region);
			const lines = [
				`region        : ${region} (${regionConfig(region).accountOrigin})`,
				`api base url  : ${apiBaseUrlFor(region)}`,
				`cli store     : ${namespace.credentialPath}`,
				`mirroring     : ${mirroringEnabled() ? "on" : "off (MCODE_MIRROR_CLI=0)"}`,
			];
			if (credential) {
				const expires = credential.expiresAtMs
					? new Date(credential.expiresAtMs).toISOString()
					: "unknown";
				lines.push(
					`access token  : present${
						credential.expiresAtMs && credential.expiresAtMs < Date.now()
							? " (expired. /login mcode)"
							: ""
					}`,
					`expires at    : ${expires}`,
				);
			} else {
				lines.push("access token  : none. Run /login mcode");
			}
			ctx.ui.notify(lines.join("\n"), "info");
		},
	});
}
