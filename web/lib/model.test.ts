import assert from "node:assert/strict";
import { test } from "node:test";
import { streamText } from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { withFallback } from "./model";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const says = (text: string) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "1" },
          { type: "text-delta", id: "1", delta: text },
          { type: "text-end", id: "1" },
          { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
        ],
      }),
    }),
  });
const overloaded = () =>
  new MockLanguageModelV4({
    doStream: async () => {
      throw new Error("high demand");
    },
  });

test("the backup answers when the main model is overloaded", async () => {
  const backup = says("from backup");
  assert.equal(await streamText({ model: withFallback(overloaded(), backup), prompt: "hi" }).text, "from backup");
  assert.equal(backup.doStreamCalls.length, 1);
});

test("the backup isn't used when the main model works", async () => {
  const backup = says("from backup");
  assert.equal(await streamText({ model: withFallback(says("from main"), backup), prompt: "hi" }).text, "from main");
  assert.equal(backup.doStreamCalls.length, 0);
});

test("pressing Stop doesn't call the backup", async () => {
  const backup = says("from backup");
  const abortSignal = AbortSignal.abort();
  await assert.rejects(async () => withFallback(overloaded(), backup).doStream({ prompt: [], abortSignal }));
  assert.equal(backup.doStreamCalls.length, 0);
});
