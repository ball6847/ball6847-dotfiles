import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// The config file lives in the agent dir, not in this repo. The endpoint and
// key cannot be committed. pi composes extension?.x ?? modelsJson?.x, so the
// extension wins. When nothing resolves, streamSimple throws before a socket
// opens, instead of opening the 127.0.0.1:0 placeholder.
const CONFIG_NAME = "vastai-base-url";
const CONFIG_FILE = `${CONFIG_NAME}.json`;
const PROVIDER_ID = "vastai";
// pi requires this api value before it uses streamSimple.
const API = "openai-completions";
const SENTINEL_BASE_URL = "http://127.0.0.1:0/v1";

type Resolved = { ok: true; baseUrl: string; apiKey?: string } | { ok: false; message: string };

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function resolveBaseUrl(fileValue: unknown): string | undefined {
  return nonEmptyString(fileValue) ?? nonEmptyString(process.env.VASTAI_INSTANCE_API_URL);
}

async function resolveConfig(): Promise<Resolved> {
  const path = join(getAgentDir(), CONFIG_FILE);

  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      return { ok: false, message: `cannot read ${path}: ${(err as Error).message}` };
    }
    const fromEnv = resolveBaseUrl(undefined);
    if (fromEnv) return { ok: true, baseUrl: fromEnv };
    return {
      ok: false,
      message:
        `Vast.ai is not configured. Create ${path} containing ` +
        `{ "baseUrl": "http://HOST:PORT/v1", "apiKey": "sk-..." } ` +
        `(template: pi/agent/extensions/vastai-base-url.example.json in the dotfiles repo), ` +
        `or export VASTAI_INSTANCE_API_URL to supply just a baseUrl.`,
    };
  }

  let parsed: { baseUrl?: unknown; apiKey?: unknown };
  try {
    parsed = JSON.parse(raw) as { baseUrl?: unknown; apiKey?: unknown };
  } catch (err) {
    return { ok: false, message: `${path} is not valid JSON: ${(err as Error).message}` };
  }

  const baseUrl = resolveBaseUrl(parsed.baseUrl);
  if (!baseUrl) {
    return {
      ok: false,
      message: `${path} has no non-empty "baseUrl" string (and VASTAI_INSTANCE_API_URL is not set).`,
    };
  }

  // No apiKey in the file is not fatal. models.json "$LLAMA_API_KEY" still applies.
  const apiKey = nonEmptyString(parsed.apiKey);
  return apiKey ? { ok: true, baseUrl, apiKey } : { ok: true, baseUrl };
}

export default async function (pi: ExtensionAPI) {
  const resolved = await resolveConfig();

  if (!resolved.ok) {
    const message = `[${CONFIG_NAME}] ${resolved.message}`;
    console.warn(message);
    pi.registerProvider(PROVIDER_ID, {
      // Shown in the model picker. A misconfigured provider is visible
      // before the user sends a request.
      name: "Vast.ai (not configured)",
      api: API,
      baseUrl: SENTINEL_BASE_URL,
      streamSimple: () => {
        throw new Error(message);
      },
    });
    return;
  }

  pi.registerProvider(PROVIDER_ID, {
    name: "Vast.ai",
    baseUrl: resolved.baseUrl,
    ...(resolved.apiKey ? { apiKey: resolved.apiKey } : {}),
  });
}
