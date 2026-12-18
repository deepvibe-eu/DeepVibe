import assert from "node:assert/strict";
import test from "node:test";
import { providerOptionsFromProviderMetadata } from "../src/model/tool-call-provider-options.js";
import { toModelStreamEvent } from "../src/model/runner-normalization.js";
import { StreamingToolCallAssembler } from "../src/model/streaming-tool-call-assembler.js";

test("extracts a Google thought signature from provider metadata", () => {
  assert.deepEqual(
    providerOptionsFromProviderMetadata({
      openaiCompatible: { thoughtSignature: "sig-123" },
    }),
    { google: { thoughtSignature: "sig-123" } },
  );
  assert.deepEqual(
    providerOptionsFromProviderMetadata({ google: { thought_signature: "sig-456" } }),
    { google: { thoughtSignature: "sig-456" } },
  );
  assert.equal(providerOptionsFromProviderMetadata({ openaiCompatible: {} }), undefined);
  assert.equal(providerOptionsFromProviderMetadata(undefined), undefined);
});

test("stream normalization keeps provider metadata on tool-call chunks", () => {
  const event = toModelStreamEvent({
    type: "tool-call",
    toolCallId: "call_stream",
    toolName: "Bash",
    input: { command: "true" },
    providerMetadata: { gemini: { thoughtSignature: "sig-chunk" } },
  } as unknown as Parameters<typeof toModelStreamEvent>[0]);
  assert.ok(event && event.type === "tool_call");
  assert.deepEqual(event.toolCall.providerOptions, {
    google: { thoughtSignature: "sig-chunk" },
  });
});

test("stream assembler keeps provider options on the tool call", () => {
  const assembler = new StreamingToolCallAssembler();
  const events = assembler.handle({
    type: "tool_call",
    toolCall: {
      id: "call_1",
      name: "Bash",
      input: { command: "true" },
      providerOptions: { google: { thoughtSignature: "sig-stream" } },
    },
  });
  const event = events.find((entry) => entry.type === "tool_call");
  assert.ok(event && event.type === "tool_call");
  assert.deepEqual(event.toolCall.providerOptions, {
    google: { thoughtSignature: "sig-stream" },
  });
});
