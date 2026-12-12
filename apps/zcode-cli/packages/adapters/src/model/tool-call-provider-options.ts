/**
 * Google's OpenAI-compatible endpoint returns a thought signature on each
 * function call. It must be replayed on the tool-call part of the next request;
 * the OpenAI-compatible SDK reads it from `providerOptions.google.thoughtSignature`.
 */
export function providerOptionsFromProviderMetadata(
  metadata: unknown,
): Record<string, unknown> | undefined {
  const signature = findThoughtSignature(metadata, 0);
  return signature ? { google: { thoughtSignature: signature } } : undefined;
}

function findThoughtSignature(value: unknown, depth: number): string | undefined {
  if (depth > 4 || value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findThoughtSignature(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["thoughtSignature", "thought_signature"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.length > 0) return candidate;
  }
  for (const nested of Object.values(record)) {
    const found = findThoughtSignature(nested, depth + 1);
    if (found) return found;
  }
  return undefined;
}
