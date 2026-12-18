type ProviderFetch = typeof globalThis.fetch;

const GEMINI_HOST = "generativelanguage.googleapis.com";

/**
 * Google rejects OpenAI extension fields on its /v1beta/openai endpoint.
 * `thinking`/`enable_thinking`/`reasoning` are added by the model option maps,
 * which is why this sanitizer must wrap the map layer, not the raw fetch.
 */
const UNSUPPORTED_FIELDS = [
  "store",
  "thinking",
  "enable_thinking",
  "reasoning",
  "reasoning_effort",
] as const;

function requestUrl(input: RequestInfo | URL): string | undefined {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  if (typeof Request !== "undefined" && input instanceof Request) return input.url;
  return undefined;
}

export function isGeminiEndpoint(value: string | undefined): boolean {
  if (!value) return false;
  try {
    return new URL(value).hostname === GEMINI_HOST;
  } catch {
    return false;
  }
}

function stripUnsupportedFields(body: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
  const record = parsed as Record<string, unknown>;
  let changed = false;
  for (const field of UNSUPPORTED_FIELDS) {
    if (Object.hasOwn(record, field)) {
      delete record[field];
      changed = true;
    }
  }
  // AI SDK's openai-compatible provider does not send stream_options by itself;
  // Google only returns streaming usage (and therefore the context meter) when
  // stream_options.include_usage is set.
  if (record.stream === true) {
    const existing = record.stream_options;
    const options =
      existing && typeof existing === "object" && !Array.isArray(existing)
        ? (existing as Record<string, unknown>)
        : undefined;
    if (options?.include_usage !== true) {
      record.stream_options = { ...(options ?? {}), include_usage: true };
      changed = true;
    }
  }
  return changed ? JSON.stringify(record) : undefined;
}

/** Entfernt OpenAI-Erweiterungen aus JSON-Requests an Googles OpenAI-Endpoint. */
export function createGeminiRequestCompatFetch(baseFetch: ProviderFetch): ProviderFetch {
  return async (input, init) => {
    if (!isGeminiEndpoint(requestUrl(input))) {
      return baseFetch(input, init);
    }

    if (typeof init?.body === "string") {
      const next = stripUnsupportedFields(init.body) ?? init.body;
      const headers = new Headers(init.headers);
      headers.delete("content-length");
      return baseFetch(input, { ...init, body: next, headers });
    }

    if (typeof Request !== "undefined" && input instanceof Request) {
      const original = await input.clone().text();
      const next = stripUnsupportedFields(original) ?? original;
      const headers = new Headers(input.headers);
      headers.delete("content-length");
      return baseFetch(
        new Request(input.url, {
          method: input.method,
          headers,
          body: next,
          signal: input.signal,
        }),
      );
    }

    return baseFetch(input, init);
  };
}
