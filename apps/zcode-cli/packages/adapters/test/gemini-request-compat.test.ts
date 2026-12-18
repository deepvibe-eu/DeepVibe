import assert from "node:assert/strict";
import test from "node:test";
import {
  createGeminiRequestCompatFetch,
  isGeminiEndpoint,
} from "../src/model/gemini-request-compat.js";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

function recorder(): { bodies: string[]; fetchImpl: typeof fetch } {
  const bodies: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof Request !== "undefined" && input instanceof Request) {
      bodies.push(await input.clone().text());
    } else {
      bodies.push(typeof init?.body === "string" ? init.body : "");
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  return { bodies, fetchImpl };
}

test("detects the Gemini endpoint", () => {
  assert.equal(isGeminiEndpoint(GEMINI_URL), true);
  assert.equal(isGeminiEndpoint("https://api.moonshot.ai/v1"), false);
  assert.equal(isGeminiEndpoint(undefined), false);
});

test("strips unsupported fields for Gemini but keeps stream_options", async () => {
  const { bodies, fetchImpl } = recorder();
  const wrapped = createGeminiRequestCompatFetch(fetchImpl);
  const body = JSON.stringify({
    model: "gemini-3.8-flash",
    store: false,
    stream_options: { include_usage: true },
    thinking: { type: "enabled" },
    enable_thinking: true,
    reasoning: { effort: "high" },
    reasoning_effort: "high",
    messages: [{ role: "user", content: "Hallo" }],
  });
  await wrapped(GEMINI_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(body.length) },
    body,
  });
  assert.deepEqual(JSON.parse(bodies[0]!), {
    model: "gemini-3.8-flash",
    stream_options: { include_usage: true },
    messages: [{ role: "user", content: "Hallo" }],
  });
});

test("injects include_usage for Gemini streaming requests", async () => {
  const { bodies, fetchImpl } = recorder();
  const wrapped = createGeminiRequestCompatFetch(fetchImpl);
  const body = JSON.stringify({
    model: "gemini-3.5-flash-lite",
    stream: true,
    messages: [{ role: "user", content: "Hallo" }],
  });
  await wrapped(GEMINI_URL, { method: "POST", body });
  assert.deepEqual(JSON.parse(bodies[0]!), {
    model: "gemini-3.5-flash-lite",
    stream: true,
    stream_options: { include_usage: true },
    messages: [{ role: "user", content: "Hallo" }],
  });
});

test("keeps fields for other providers", async () => {
  const { bodies, fetchImpl } = recorder();
  const wrapped = createGeminiRequestCompatFetch(fetchImpl);
  const body = JSON.stringify({ store: false, stream_options: { include_usage: true } });
  await wrapped("https://api.moonshot.ai/v1/chat/completions", { method: "POST", body });
  assert.deepEqual(JSON.parse(bodies[0]!), {
    store: false,
    stream_options: { include_usage: true },
  });
});

test("handles Request objects", async () => {
  const { bodies, fetchImpl } = recorder();
  const wrapped = createGeminiRequestCompatFetch(fetchImpl);
  const request = new Request(GEMINI_URL, {
    method: "POST",
    body: JSON.stringify({ store: false, stream_options: {}, messages: [] }),
  });
  await wrapped(request);
  assert.deepEqual(JSON.parse(bodies[0]!), { stream_options: {}, messages: [] });
});
