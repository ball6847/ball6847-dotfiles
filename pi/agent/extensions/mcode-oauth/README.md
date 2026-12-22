# mcode OAuth provider (pi extension)

Registers the `mcode` provider (MiniMax Code plan) with pi built-in OAuth support. `/login mcode` authorizes through the browser. pi refreshes the token on its own.

## Layout

| File | Purpose |
| --- | --- |
| `index.ts` | Provider registration, `/login` and refresh wiring, `/mcode-status` |
| `oauth.ts` | Device-code flow and refresh-token grant against the MiniMax account service |
| `store.ts` | Mirror into the mcode CLI credential store (`~/.minimax/auth/...`, 0600) |
| `transport.ts` | HTTP transport. Replay a request the account service answered with 401 |
| `models.ts` | The model catalog (`MiniMax-M3.1-Flash`, `MiniMax-M3`) |
| `constants.ts` | Client id, scopes, regions, endpoints |

## Token storage

Canonical store: pi credential store (`~/.pi/agent/auth.json`, mode 0600). pi calls `refreshToken()` when the access token is within 5 minutes of expiry. pi writes the rotated token back under the store lock.

Mirror store: every login and refresh also writes the mcode CLI record shape into `~/.minimax/auth/prod/<region>/mcode-public/auth.json` (atomic, 0600). The `mcode` CLI and `~/.pi/agent/mcode-token.mjs` keep working. Disable with `MCODE_MIRROR_CLI=0`.

If the CLI rotates the refresh token first, `refreshToken()` picks the newer copy from the CLI store.

## Token lifetimes

The account service sets both lifetimes. The extension reads the server values.

| Token | Lifetime |
| --- | --- |
| Access token | `expires_in` = 3600 s (1 h). Measured from the token endpoint and from the mirror store. Opaque (`mmoat_...`), not a JWT |
| Refresh token | No expiry field in the response. The server enforces it and signals the end with `invalid_grant`. Rotated on every refresh (`mmort_...`) |
| Device code | `expires_in` from `/oauth2/device/code`, seconds |

pi refreshes when the access token has less than 5 minutes left (`DEFAULT_OAUTH_MINIMUM_VALIDITY_MS` in pi-ai).

## 401 recovery

The account service invalidates the previous access token when a new one is issued. A refresh from the `mcode` CLI, the MiniMax app, or another pi session invalidates the token pi holds. The token has not expired. pi refreshes only inside the 5-minute expiry window. The request failed with `401 {"error":"invalid access token"}` and the turn ended.

`transport.ts` handles this case. The provider runs pi Anthropic adapter behind a fetch wrapper. On a 401, the wrapper mints a new access token (refresh-token grant, freshest rotated token from the mirror store first) and replays the request once. `getApiKey()` then hands that token to pi. The next request skips the round trip.

## Environment overrides

| Variable | Meaning |
| --- | --- |
| `MCODE_REGION` | `en` (global) or `cn`. Skips the region prompt |
| `MCODE_API_BASE_URL` | Override the Anthropic-compatible endpoint. Needs the opt-in below |
| `MCODE_ACCOUNT_BASE_URL` | Override the MiniMax account origin. Needs the opt-in below |
| `MCODE_ALLOW_ENDPOINT_OVERRIDE` | `1` enables the two endpoint overrides |
| `MCODE_MIRROR_CLI` | `0` disables the CLI-store mirror |

The endpoint overrides are opt-in. The account token endpoint receives the refresh token and the PKCE verifier. The API endpoint carries the access token in every request. Without `MCODE_ALLOW_ENDPOINT_OVERRIDE=1`, both overrides are ignored. An override must use `https`. Plain `http` is allowed for loopback only.

## Provider configuration

The extension owns the whole provider: `baseUrl`, `api`, `authHeader`, the model catalog, and the OAuth flow. `models.json` needs no `mcode` entry. The provider is self-contained, like `pi-meta-oauth` and the built-in OAuth providers (zenmux, minimax).

The catalog lives in code. pi-web rewrites `~/.pi/agent/models.json` from its own runtime. A provider whose models lived only there lost the definition on the first panel save. The provider stayed. The models did not. Every model switch then failed with "Model not found".

If an `mcode` entry exists in `models.json`, the extension wins for models, baseUrl, and api. Do not add an `apiKey` there. The provider is OAuth-only. An `apiKey` turns `/login mcode` into an auth-type menu.

## Commands

- `/login mcode`: pick a region, then reuse an existing mcode CLI session or sign in with a device code.
- `/mcode-status`: region, endpoint, token expiry, mirror path.
