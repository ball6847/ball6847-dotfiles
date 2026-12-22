import type { FetchFunction } from "@earendil-works/pi-ai";

// pi refreshes only inside the 5-minute expiry window. A 401 from a rotated
// or revoked token needs a fresh token and one replay.
export type TokenProvider = () => Promise<string | undefined>;

function isRequest(input: unknown): input is Request {
	return typeof Request !== "undefined" && input instanceof Request;
}

export function createRetryFetch(base: FetchFunction, nextToken: TokenProvider): FetchFunction {
	return async (input, init) => {
		const response = await base(input, init);
		if (response.status !== 401) return response;

		// A streamed body cannot be replayed.
		if (init?.body && typeof init.body !== "string") return response;

		const token = await nextToken();
		// No new token. Leave the response for the caller error body.
		if (!token) return response;
		await response.body?.cancel().catch(() => undefined);

		const headers = new Headers((init?.headers ?? (isRequest(input) ? input.headers : undefined)) as HeadersInit | undefined);
		headers.set("Authorization", `Bearer ${token}`);
		// The Anthropic adapter also sends the token as x-api-key.
		if (headers.has("x-api-key")) headers.set("x-api-key", token);

		if (isRequest(input)) {
			return base(new Request(input, { headers }), init);
		}
		return base(input, { ...init, headers });
	};
}
