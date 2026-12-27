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
  assert.equal(await streamText({ model: withFallback([overloaded(), backup]), prompt: "hi" }).text, "from backup");
  assert.equal(backup.doStreamCalls.length, 1);
});

test("the backup isn't used when the main model works", async () => {
  const backup = says("from backup");
  assert.equal(await streamText({ model: withFallback([says("from main"), backup]), prompt: "hi" }).text, "from main");
  assert.equal(backup.doStreamCalls.length, 0);
});

test("pressing Stop doesn't call the backup", async () => {
  const backup = says("from backup");
  const abortSignal = AbortSignal.abort();
  await assert.rejects(async () => withFallback([overloaded(), backup]).doStream({ prompt: [], abortSignal }));
  assert.equal(backup.doStreamCalls.length, 0);
});

test("goes down the list, skips a model that hangs, and stays with the one that works", async () => {
  const hangs = new MockLanguageModelV4({
    doStream: ({ abortSignal }) =>
      new Promise((_, reject) => abortSignal!.addEventListener("abort", () => reject(abortSignal!.reason))),
  });
  const first = overloaded();
  const last = says("from the third");
  const model = withFallback([first, hangs, last], 20);
  assert.equal(await streamText({ model, prompt: "hi" }).text, "from the third");
  assert.equal(await streamText({ model, prompt: "and then?" }).text, "from the third");
  assert.deepEqual([first, hangs, last].map((m) => m.doStreamCalls.length), [1, 1, 2]);
});

test("a slow reply isn't cut off once it has started", async () => {
  const slow = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => {
      const { stream } = await says("slow but fine").doStream({ prompt: [] });
      await new Promise((resolve) => setTimeout(resolve, 5));
      setTimeout(() => assert.equal(abortSignal!.aborted, false), 40);
      return { stream };
    },
  });
  assert.equal(await streamText({ model: withFallback([slow, overloaded()], 20), prompt: "hi" }).text, "slow but fine");
  await new Promise((resolve) => setTimeout(resolve, 60));
});

test("starts the list again after every model has failed", async () => {
  let calls = 0;
  const busyOnce = new MockLanguageModelV4({
    doStream: async () => {
      if (++calls === 1) throw new Error("rate limited");
      return says("back again").doStream({ prompt: [] });
    },
  });
  const model = withFallback([busyOnce, overloaded()]);
  await assert.rejects(async () => model.doStream({ prompt: [] }));
  assert.equal(await streamText({ model, prompt: "hi" }).text, "back again");
});
